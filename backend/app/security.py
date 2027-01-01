"""Defences in front of every request: host and origin checks, size and rate limits, browser security headers,
a record of suspicious events and daily database backups.

Counters live in memory, which suits one server process. Run several and move them to a shared store.
"""
import base64
import hashlib
import logging
import re
import sqlite3
import threading
import time

from fastapi import Request
from fastapi.responses import JSONResponse

from . import accounts, config

log = logging.getLogger("saathi.security")
LOCAL = ("127.0.0.1", "::1", "localhost")
KEEP_BACKUPS = 7
MAX_RECORDING = 2_500_000  # about a minute of speech, even as plain sound

TOO_MANY = "Too many requests. Wait a few minutes and try again."
BLOCKED = "That request was blocked."
TOO_BIG = "Saved data is too large."


# ---------- rate limits ----------
_hits: dict[str, list[float]] = {}
_guard = threading.Lock()


def limited(key: str, most: int, seconds: int, count: bool = True) -> bool:
    """True when `key` already has `most` hits in the last `seconds`. Otherwise records one more (if `count`)."""
    now = time.time()
    with _guard:
        if len(_hits) > 20_000:  # an attacker rotating keys must not fill the memory
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > 3600]:
                del _hits[k]
        seen = [t for t in _hits.get(key, []) if now - t < seconds]
        full = len(seen) >= most
        if count and not full:
            seen.append(now)
        _hits[key] = seen
        return full


def forget(key: str) -> None:
    _hits.pop(key, None)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else ""


def is_local(request: Request) -> bool:
    """On this computer: both the connection and the address typed into the browser."""
    return client_ip(request) in LOCAL and (request.url.hostname or "") in LOCAL


# Every call here can spend money on the Claude API.
AI_PATHS = re.compile(r"^/api/(ask|action|plan|pressure-test|roadmap|mentor-brief|translate|matches/why|application/coach|"
                      r"application/submit|interview|interview/review|admin/help/\d+/draft)$")


def _over_limit(request: Request) -> bool:
    path, ip = request.url.path, client_ip(request)
    if not path.startswith("/api/"):
        return False
    if limited(f"all|{ip}", 600, 60):
        return True
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return False
    if limited(f"write|{ip}", 120, 60):
        return True
    if path in ("/api/auth/signup", "/api/auth/voice-signup") and limited(f"signup|{ip}", config.SIGNUPS_PER_HOUR, 3600):
        return True
    if path == "/api/hear":  # spends ElevenLabs credit
        return limited(f"hear|{ip}", 60, 600) or limited("hear|everyone", config.VOICE_PER_DAY, 86400)
    if AI_PATHS.match(path):
        return limited(f"ai|{ip}", 30, 600) or limited("ai|everyone", config.AI_PER_DAY, 86400)
    return False


def voice_spent(request: Request) -> bool:
    """A new read-aloud clip spends ElevenLabs credit. The voice version speaks often, so a person gets 80 in 10 minutes."""
    return limited(f"voice|{client_ip(request)}", 80, 600) or limited("voice|everyone", config.VOICE_PER_DAY, 86400)


# ---------- cross-site requests ----------
def _cross_site(request: Request) -> bool:
    """A page on another website must not be able to act with a visitor's cookie."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return False
    if request.headers.get("sec-fetch-site") == "cross-site":
        return True
    origin = request.headers.get("origin")
    return bool(origin) and origin.split("://", 1)[-1] != request.headers.get("host")


# ---------- headers ----------
_csp_cache: tuple[float, str] = (0.0, "")


def _csp() -> str:
    """Only our own scripts may run. The few inline ones in index.html are allowed by their fingerprint."""
    global _csp_cache
    page = config.FRONTEND_DIR / "index.html"
    changed = page.stat().st_mtime if page.exists() else 0.0
    if changed != _csp_cache[0] or not _csp_cache[1]:
        html = page.read_text(encoding="utf-8").replace("\r\n", "\n") if changed else ""
        own = " ".join(f"'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'"
                       for s in re.findall(r"<script>(.*?)</script>", html, re.S))
        _csp_cache = (changed, "; ".join([
            "default-src 'self'", f"script-src 'self' {own}".strip(),
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
            "img-src 'self' data:", "connect-src 'self'", "media-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
            "frame-ancestors 'none'"]))
    return _csp_cache[1]


def _headers(request: Request, response) -> None:
    h = response.headers
    h["X-Content-Type-Options"] = "nosniff"
    h["X-Frame-Options"] = "DENY"
    h["Referrer-Policy"] = "strict-origin-when-cross-origin"
    h["Permissions-Policy"] = "camera=(), geolocation=(), payment=(), usb=(), microphone=(self)"
    h["Cross-Origin-Opener-Policy"] = "same-origin"
    if not request.url.path.startswith(("/docs", "/redoc")):
        h["Content-Security-Policy"] = _csp()
    if request.url.scheme == "https":
        h["Strict-Transport-Security"] = "max-age=31536000"
    if request.url.path.startswith("/api"):
        h["Cache-Control"] = "no-store"  # personal data stays out of shared caches
    else:
        h["Cache-Control"] = "no-cache"  # re-check the page on every load, so edits show up


# ---------- records and backups ----------
def init() -> None:
    with accounts.db() as con:
        con.execute("PRAGMA journal_mode=WAL")  # a crash mid-write cannot corrupt the file
        con.execute("CREATE TABLE IF NOT EXISTS security_log(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ip TEXT NOT NULL, "
                    "detail TEXT NOT NULL, created REAL NOT NULL)")
        con.execute("DELETE FROM security_log WHERE created < ?", (time.time() - 30 * 86400,))
    backup()


def record(kind: str, ip: str, detail: str = "") -> None:
    log.warning("%s from %s %s", kind, ip, detail)
    if limited(f"log|{ip}", 30, 600):  # a flood must not fill the disk
        return
    with accounts.db() as con:
        con.execute("INSERT INTO security_log(kind,ip,detail,created) VALUES(?,?,?,?)", (kind, ip, detail[:200], time.time()))


_backed_up = ""


def backup() -> None:
    """One copy of the database a day, the last seven kept."""
    global _backed_up
    day = time.strftime("%Y%m%d")
    if day == _backed_up:
        return
    _backed_up = day
    folder = accounts.DB_PATH.parent / "backups"
    target = folder / f"{accounts.DB_PATH.stem}-{day}.db"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            with accounts.db() as con:
                copy = sqlite3.connect(target)
                try:
                    con.backup(copy)
                finally:
                    copy.close()
        for old in sorted(folder.glob(f"{accounts.DB_PATH.stem}-*.db"))[:-KEEP_BACKUPS]:
            old.unlink()
    except (OSError, sqlite3.Error):
        log.exception("Database backup failed")


# ---------- wiring ----------
class BodyLimit:
    """Refuse oversized requests, including ones that do not say how big they are."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD", "OPTIONS"):
            return await self.app(scope, receive, send)
        most = {"/api/state": accounts.MAX_STATE_BYTES + 1024, "/api/hear": MAX_RECORDING}.get(scope["path"], 128_000)
        body, more = bytearray(), True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body += message.get("body", b"")
            more = message.get("more_body", False)
            if len(body) > most:
                return await JSONResponse({"detail": TOO_BIG}, 413)(scope, receive, send)
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


async def guard(request: Request, call_next):
    ip = client_ip(request)
    if _cross_site(request):
        record("cross-site request", ip, request.url.path)
        response = JSONResponse({"detail": BLOCKED}, 403)
    elif _over_limit(request):
        record("rate limit", ip, request.url.path)
        response = JSONResponse({"detail": TOO_MANY}, 429, headers={"Retry-After": "300"})
    else:
        backup()
        response = await call_next(request)
    _headers(request, response)
    return response
