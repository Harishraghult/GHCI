"""Accounts, sessions, saved founder state and accelerator applications.

Storage is a local SQLite file (backend/data/saathi.db). Passwords are hashed with scrypt; the browser only
ever holds an opaque session token in an httpOnly cookie, and the database stores a hash of that token.
"""
import hashlib
import hmac
import json
import logging
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager

from fastapi import APIRouter, Cookie, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import config
from .application import blind_view, coach, feedback, rubric, missing_fields

DB_PATH = config.DATA_DIR / "saathi.db"
COOKIE = "saathi_session"
SESSION_DAYS = 30
MAX_STATE_BYTES = 512_000
DEMO_EMAIL, DEMO_PASSWORD = "demo@saathi.in", "saathi-demo"
# One demo login per role. Created only while SAATHI_DEMO=1 (the default, for local use).
DEMO_USERS = {DEMO_EMAIL: ("Kamla Devi", "entrepreneur"), "supporter@saathi.in": ("Nandini Rao", "supporter"),
              "admin@saathi.in": ("Saathi reviewer", "admin")}
ROLES = ("entrepreneur", "supporter", "admin")
PROFILE_KEYS = ("name", "bizName", "track", "idea", "vision", "sector", "state", "city", "area", "gender", "category", "income",
                "pwd", "firstgen", "boost", "age", "loan", "turnover", "invest", "skills", "needs", "hours", "langs", "stage",
                "org", "about", "offers", "sectors", "stages", "min", "max", "supType",
                "problem", "savings", "monthlySales")
# People who use the voice version have a phone number and four pictures instead of an email and a password. Their row
# keeps an address nobody can own (".invalid" is reserved), so one table and one session system serve both.
PHONE_END = "@phone.invalid"
PHONE_RE = re.compile(r"^[6-9]\d{9}$")
PICTURES = 12
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_SESSIONS = 10
VISIT_GAP = 30 * 60  # seconds away before coming back counts as another visit
COMMON_PASSWORDS = {"password", "password1", "password123", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop",
                    "11111111", "iloveyou", "welcome1", "admin123", "abc12345", "india123", "saathi123", "saathi-demo"}

_lock = threading.Lock()


@contextmanager
def db():
    with _lock:
        con = sqlite3.connect(DB_PATH, timeout=10)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA secure_delete=ON")  # deleted rows are overwritten, not left in the file
        try:
            yield con
            con.commit()
        finally:
            con.close()


def init() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db() as con:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
            pw TEXT NOT NULL, lang TEXT DEFAULT 'en', created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS state(user_id INTEGER PRIMARY KEY, json TEXT NOT NULL, updated REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS applications(user_id INTEGER PRIMARY KEY, data TEXT NOT NULL, status TEXT NOT NULL,
            submitted REAL, score TEXT, feedback TEXT, updated REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS profiles(user_id INTEGER PRIMARY KEY, json TEXT NOT NULL, updated REAL NOT NULL);
        """)
        have = {r["name"] for r in con.execute("PRAGMA table_info(users)")}
        for col, ddl in (("role", "TEXT NOT NULL DEFAULT 'entrepreneur'"), ("sample", "INTEGER NOT NULL DEFAULT 0"),
                         ("seen", "REAL NOT NULL DEFAULT 0"),
                         # New or returning: onboarded is when the first setup was finished or skipped (0 = still new).
                         ("onboarded", "REAL NOT NULL DEFAULT 0"), ("visits", "INTEGER NOT NULL DEFAULT 0"),
                         ("last_visit", "REAL NOT NULL DEFAULT 0"), ("prev_visit", "REAL NOT NULL DEFAULT 0")):
            if col not in have:
                con.execute(f"ALTER TABLE users ADD COLUMN {col} {ddl}")
                if col == "onboarded":  # everyone who joined before this was recorded already knows the app
                    con.execute("UPDATE users SET onboarded=created")
                elif col == "visits":
                    con.execute("UPDATE users SET visits=1")
        con.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
        if config.DEMO:
            for email, (name, role) in DEMO_USERS.items():
                if not con.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
                    now = time.time()
                    con.execute("INSERT INTO users(email,name,pw,role,created,onboarded,visits) VALUES(?,?,?,?,?,?,1)",
                                (email, name, hash_pw(DEMO_PASSWORD), role, now, now))
        if config.ADMIN_PASSWORD and len(config.ADMIN_PASSWORD) < 12:
            logging.getLogger("saathi.security").error("SAATHI_ADMIN_PASSWORD needs 12 or more characters. Reviewer account not set.")
        elif config.ADMIN_EMAIL and config.ADMIN_PASSWORD:
            # The real reviewer account comes from the environment; its password follows SAATHI_ADMIN_PASSWORD.
            con.execute("INSERT INTO users(email,name,pw,role,created) VALUES(?,?,?,'admin',?) ON CONFLICT(email) DO "
                        "UPDATE SET role='admin', pw=excluded.pw",
                        (config.ADMIN_EMAIL.lower(), "Saathi admin", hash_pw(config.ADMIN_PASSWORD), time.time()))


# ---------- passwords and sessions ----------
def hash_pw(pw: str) -> str:
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${salt.hex()}${h.hex()}"


def check_pw(pw: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, h = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(got.hex(), h)
    except ValueError:
        return False


def _tok_hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _start_session(request: Request, resp: Response, user_id: int) -> None:
    raw = secrets.token_urlsafe(32)
    with db() as con:
        con.execute("INSERT INTO sessions VALUES(?,?,?)", (_tok_hash(raw), user_id, time.time() + SESSION_DAYS * 86400))
        con.execute("DELETE FROM sessions WHERE expires<? OR (user_id=? AND token NOT IN "
                    "(SELECT token FROM sessions WHERE user_id=? ORDER BY expires DESC LIMIT ?))",
                    (time.time(), user_id, user_id, MAX_SESSIONS))
    resp.set_cookie(COOKIE, raw, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax", path="/",
                    secure=request.url.scheme == "https")


def current_user(token: str | None) -> sqlite3.Row:
    if not token:
        raise HTTPException(401, "Please log in")
    with db() as con:
        row = con.execute("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
                          (_tok_hash(token), time.time())).fetchone()
    if not row or (row["email"] in DEMO_USERS and not config.DEMO):
        raise HTTPException(401, "Your session has ended. Please log in again.")
    return row


def _public(u: sqlite3.Row) -> dict:
    return {"name": u["name"], "email": u["email"], "lang": u["lang"], "demo": u["email"] in DEMO_USERS,
            "role": u["role"], "id": u["id"], "status": "new" if not u["onboarded"] and u["role"] != "admin" else "returning",
            "visits": u["visits"], "prevVisit": u["prev_visit"], "phone": phone_of(u["email"])}


def phone_of(email: str) -> str:
    return email[:-len(PHONE_END)] if email.endswith(PHONE_END) else ""


def contact_of(con, uid: int) -> str:
    """How to reach someone once both sides agreed: an email address, or a phone number for voice accounts."""
    email = con.execute("SELECT email FROM users WHERE id=?", (uid,)).fetchone()["email"]
    return f"+91{phone_of(email)}" if phone_of(email) else email


def note_visit(uid: int, login: bool = False) -> sqlite3.Row:
    """Record that this person is here. Logging in, or coming back after VISIT_GAP, counts as another visit."""
    now = time.time()
    with db() as con:
        con.execute("UPDATE users SET visits=visits+1, prev_visit=last_visit, last_visit=? WHERE id=? AND (? OR last_visit<?)",
                    (now, uid, login, now - VISIT_GAP))
        con.execute("UPDATE users SET last_visit=? WHERE id=? AND last_visit<?", (now, uid, now - 60))
        return con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()


def clean_profile(p) -> dict:
    """The part of a saved profile that matching, stats and reviews may read. Bounded in size."""
    out = {}
    for k in PROFILE_KEYS:
        v = p.get(k) if isinstance(p, dict) else None
        if isinstance(v, str):
            out[k] = v[:600]
        elif isinstance(v, (bool, int, float)):
            out[k] = v
        elif isinstance(v, list):
            out[k] = [str(x)[:60] for x in v[:30]]
    return out


def save_profile(con, uid: int, p) -> None:
    con.execute("INSERT INTO profiles VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json, "
                "updated=excluded.updated", (uid, json.dumps(clean_profile(p)), time.time()))


# Login throttling in 15 minutes: 5 failures for one account from one address, 20 from one address over all accounts.
_NO_USER_HASH = ""


def _too_easy(password: str, email: str, name: str) -> bool:
    p = password.lower()
    return p in COMMON_PASSWORDS or len(set(p)) < 4 or p in (email, email.split("@")[0], name.strip().lower())


# ---------- routes ----------
from . import security  # noqa: E402  (security reads DB_PATH and db() above)

router = APIRouter(prefix="/api")


class SignupBody(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=200)
    lang: str = "en"
    role: str = "entrepreneur"


class LoginBody(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


@router.post("/auth/signup")
def signup(body: SignupBody, request: Request, resp: Response):
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email) or email.endswith(".invalid"):
        raise HTTPException(422, "Enter a valid email address.")
    if _too_easy(body.password, email, body.name):
        raise HTTPException(422, "That password is too easy to guess. Choose another.")
    with db() as con:
        if con.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
            raise HTTPException(409, "An account with this email already exists. Log in instead.")
        # Nobody can sign up as an admin; reviewers are set in the environment.
        cur = con.execute("INSERT INTO users(email,name,pw,lang,role,created) VALUES(?,?,?,?,?,?)",
                          (email, body.name.strip(), hash_pw(body.password),
                           body.lang if re.fullmatch(r"[a-z]{2}", body.lang) else "en",
                           "supporter" if body.role == "supporter" else "entrepreneur", time.time()))
        uid = cur.lastrowid
    _start_session(request, resp, uid)
    return {"user": _public(note_visit(uid, login=True))}


@router.post("/auth/login")
def login(body: LoginBody, request: Request, resp: Response):
    email = body.email.strip().lower()
    global _NO_USER_HASH
    ip = security.client_ip(request)
    key, everyone = f"login|{email}|{ip}", f"login|{ip}"
    if security.limited(key, 5, 900, count=False) or security.limited(everyone, 20, 900, count=False):
        security.record("login locked", ip, email)
        raise HTTPException(429, "Too many attempts. Wait 15 minutes and try again.")
    with db() as con:
        row = con.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if phone_of(email):
        row = None  # picture accounts have their own door, with stricter limits
    if email in DEMO_USERS and not (config.DEMO and (config.DEMO_REMOTE or security.is_local(request))):
        row = None  # the demo passwords are public, so they only open the door on this computer
    _NO_USER_HASH = _NO_USER_HASH or hash_pw(secrets.token_hex(16))
    # hash even for unknown emails, so timing does not show which accounts exist
    if not check_pw(body.password, row["pw"] if row else _NO_USER_HASH) or not row:
        security.limited(key, 5, 900)
        security.limited(everyone, 20, 900)
        security.record("login failed", ip, email)
        raise HTTPException(401, "That email and password don't match.")
    security.forget(key)
    _start_session(request, resp, row["id"])
    return {"user": _public(note_visit(row["id"], login=True))}


class VoiceSignup(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(max_length=20)
    pictures: list[int] = Field(min_length=4, max_length=4)
    lang: str = "en"
    role: str = "entrepreneur"


class VoiceLogin(BaseModel):
    phone: str = Field(max_length=20)
    pictures: list[int] = Field(min_length=4, max_length=4)


def _phone(raw: str) -> str:
    """Ten digits, with or without +91 or a leading 0."""
    d = re.sub(r"\D", "", raw)
    d = d[2:] if len(d) == 12 and d.startswith("91") else d[1:] if len(d) == 11 and d.startswith("0") else d
    if not PHONE_RE.match(d):
        raise HTTPException(422, "That is not a 10-digit mobile number.")
    return d


def _secret(pictures: list[int]) -> str:
    if any(not 0 <= p < PICTURES for p in pictures):
        raise HTTPException(422, "Choose four pictures.")
    return "pictures:" + "-".join(map(str, pictures))


@router.post("/auth/voice-signup")
def voice_signup(body: VoiceSignup, request: Request, resp: Response):
    """An account for someone who does not read or write: an entrepreneur or an investor.
    Never a reviewer: four pictures are too easy to guess for an account that decides on other people."""
    phone, secret = _phone(body.phone), _secret(body.pictures)
    if len(set(body.pictures)) < 3:
        raise HTTPException(422, "Those pictures are too easy to guess. Choose different pictures.")
    with db() as con:
        if con.execute("SELECT 1 FROM users WHERE email=?", (phone + PHONE_END,)).fetchone():
            raise HTTPException(409, "This phone number already has an account. Log in instead.")
        uid = con.execute("INSERT INTO users(email,name,pw,lang,role,created) VALUES(?,?,?,?,?,?)",
                          (phone + PHONE_END, body.name.strip() or "Friend", hash_pw(secret),
                           body.lang if re.fullmatch(r"[a-z]{2}", body.lang) else "en",
                           "supporter" if body.role == "supporter" else "entrepreneur", time.time())).lastrowid
    _start_session(request, resp, uid)
    return {"user": _public(note_visit(uid, login=True))}


@router.post("/auth/voice-login")
def voice_login(body: VoiceLogin, request: Request, resp: Response):
    """Four pictures are far easier to guess than a password, so wrong tries are also counted for the whole account,
    whichever address they come from: 15 a day, out of 20,736 combinations."""
    global _NO_USER_HASH
    phone, secret, ip = _phone(body.phone), _secret(body.pictures), security.client_ip(request)
    checks = ((f"login|{phone}|{ip}", 5, 900), (f"login|{ip}", 20, 900), (f"login|{phone}", 15, 86400))
    if any(security.limited(*c, count=False) for c in checks):
        security.record("login locked", ip, "phone ending " + phone[-3:])
        today = security.limited(*checks[2], count=False)
        raise HTTPException(429, "Too many wrong tries today. Try again tomorrow." if today else
                            "Too many attempts. Wait 15 minutes and try again.")
    with db() as con:
        row = con.execute("SELECT * FROM users WHERE email=?", (phone + PHONE_END,)).fetchone()
    _NO_USER_HASH = _NO_USER_HASH or hash_pw(secrets.token_hex(16))
    if not check_pw(secret, row["pw"] if row else _NO_USER_HASH) or not row:
        for c in checks:
            security.limited(*c)
        security.record("login failed", ip, "phone ending " + phone[-3:])
        raise HTTPException(401, "That phone number and those pictures don't match.")
    security.forget(checks[0][0])
    _start_session(request, resp, row["id"])
    return {"user": _public(note_visit(row["id"], login=True))}


@router.post("/auth/logout")
def logout(resp: Response, saathi_session: str | None = Cookie(None)):
    if saathi_session:
        with db() as con:
            con.execute("DELETE FROM sessions WHERE token=?", (_tok_hash(saathi_session),))
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/me")
def me(saathi_session: str | None = Cookie(None)):
    return {"user": _public(note_visit(current_user(saathi_session)["id"]))}


@router.post("/auth/onboarded")
def onboarded(saathi_session: str | None = Cookie(None)):
    """The first setup is finished or skipped. Set once; the first time is kept."""
    u = current_user(saathi_session)
    with db() as con:
        con.execute("UPDATE users SET onboarded=? WHERE id=? AND onboarded=0", (time.time(), u["id"]))
        return {"user": _public(con.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone())}


@router.get("/state")
def get_state(saathi_session: str | None = Cookie(None)):
    u = current_user(saathi_session)
    with db() as con:
        row = con.execute("SELECT json FROM state WHERE user_id=?", (u["id"],)).fetchone()
        prof = con.execute("SELECT json FROM profiles WHERE user_id=?", (u["id"],)).fetchone()
    return {"state": json.loads(row["json"]) if row else None, "profile": json.loads(prof["json"]) if prof else None}


@router.put("/state")
async def put_state(request: Request, saathi_session: str | None = Cookie(None)):
    u = current_user(saathi_session)
    raw = await request.body()
    if len(raw) > MAX_STATE_BYTES:
        raise HTTPException(413, "Saved data is too large.")
    try:
        state = json.loads(raw)["state"]
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(422, "Expected {\"state\": {...}}") from e
    with db() as con:
        con.execute("INSERT INTO state VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json, "
                    "updated=excluded.updated", (u["id"], json.dumps(state), time.time()))
        if isinstance(state, dict) and isinstance(state.get("p"), dict):
            save_profile(con, u["id"], state["p"])
    return {"ok": True}


# ---------- application ----------
class AppBody(BaseModel):
    data: dict
    lang: str = "en"


class CoachBody(BaseModel):
    field: str = Field(max_length=40)
    question: str = Field(max_length=400)
    answer: str = Field(max_length=4000)
    lang: str = "en"


def _app_row(uid: int) -> dict:
    with db() as con:
        r = con.execute("SELECT * FROM applications WHERE user_id=?", (uid,)).fetchone()
    if not r:
        return {"data": {}, "status": "draft", "submitted": None, "score": None, "feedback": None}
    return {"data": json.loads(r["data"]), "status": r["status"], "submitted": r["submitted"],
            "score": json.loads(r["score"]) if r["score"] else None,
            "feedback": json.loads(r["feedback"]) if r["feedback"] else None}


def _save_app(uid: int, a: dict) -> None:
    with db() as con:
        con.execute("INSERT INTO applications VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET "
                    "data=excluded.data, status=excluded.status, submitted=excluded.submitted, score=excluded.score, "
                    "feedback=excluded.feedback, updated=excluded.updated",
                    (uid, json.dumps(a["data"]), a["status"], a["submitted"],
                     json.dumps(a["score"]) if a["score"] else None,
                     json.dumps(a["feedback"]) if a["feedback"] else None, time.time()))


@router.get("/application")
def get_app(saathi_session: str | None = Cookie(None)):
    return _app_row(current_user(saathi_session)["id"])


@router.put("/application")
def put_app(body: AppBody, saathi_session: str | None = Cookie(None)):
    u = current_user(saathi_session)
    a = _app_row(u["id"])
    if a["status"] not in ("draft", "changes"):
        raise HTTPException(409, "This application is already submitted. Withdraw it to edit.")
    a["data"] = body.data
    _save_app(u["id"], a)
    return {"ok": True}


@router.post("/application/submit")
def submit_app(body: AppBody, saathi_session: str | None = Cookie(None)):
    u = current_user(saathi_session)
    if u["role"] != "entrepreneur":
        raise HTTPException(403, "The program is for entrepreneurs.")
    miss = missing_fields(body.data)
    if miss:
        raise HTTPException(422, "Please answer: " + ", ".join(miss))
    score = rubric(body.data)
    a = {"data": body.data, "status": "in_review", "submitted": time.time(), "score": score,
         "feedback": feedback(body.data, score, body.lang)}
    _save_app(u["id"], a)
    return a


@router.post("/application/withdraw")
def withdraw_app(saathi_session: str | None = Cookie(None)):
    u = current_user(saathi_session)
    a = _app_row(u["id"])
    a.update(status="draft", submitted=None, score=None, feedback=None)
    _save_app(u["id"], a)
    return a


@router.post("/application/coach")
def coach_app(body: CoachBody):
    """Feedback on one answer while the founder writes. Works without an account."""
    return coach(body.field, body.question, body.answer, body.lang)


@router.post("/application/blind")
def blind_preview(body: AppBody):
    """Exactly what first-round reviewers see: identity fields removed."""
    return blind_view(body.data)
