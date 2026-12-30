"""The 12-week program: weekly check-ins, a small founder group, Demo Day, and each founder's online shop.

It copies what makes a top accelerator work: one number to grow every week, other founders who notice when you go
quiet, and a date on which you show your work. Advice codes are rules, so the same week always gets the same advice;
the page turns each code into words in the founder's language.

The shop takes orders, never payments. Buyers pay the founder directly.
"""
import json
import re
import time
from typing import Literal

from fastapi import APIRouter, Cookie, HTTPException, Request
from pydantic import BaseModel, Field

from .accounts import current_user, db
from .community import _maybe_user, display, event, profile, verified

router = APIRouter(prefix="/api")
WEEK = 7 * 86400
WEEKS = 12
GROUP = 6
GOOD_GROWTH = 7  # percent a week, the figure Y Combinator tells founders to aim for
BLOCKERS = ("customers", "price", "money", "papers", "making", "time", "none")

TABLES = """
CREATE TABLE IF NOT EXISTS programs(user_id INTEGER PRIMARY KEY, started REAL NOT NULL);
CREATE TABLE IF NOT EXISTS checkins(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, week INTEGER NOT NULL, sales INTEGER NOT NULL,
    buyers INTEGER NOT NULL, talked INTEGER NOT NULL, goal INTEGER NOT NULL, blocker TEXT NOT NULL, learned TEXT NOT NULL,
    created REAL NOT NULL, UNIQUE(user_id, week));
CREATE TABLE IF NOT EXISTS demos(user_id INTEGER PRIMARY KEY, line TEXT NOT NULL, problem TEXT NOT NULL, proof TEXT NOT NULL,
    ask TEXT NOT NULL, live INTEGER NOT NULL, updated REAL NOT NULL);
CREATE TABLE IF NOT EXISTS shops(user_id INTEGER PRIMARY KEY, open INTEGER NOT NULL, items TEXT NOT NULL, updated REAL NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
    place TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new', created REAL NOT NULL);
CREATE INDEX IF NOT EXISTS ix_orders_shop ON orders(shop_id, status);
"""


def init() -> None:
    from . import config, seed
    with db() as con:
        con.executescript(TABLES)
        if config.DEMO:
            seed.run_program(con)


def _founder(token):
    u = current_user(token)
    if u["role"] != "entrepreneur":
        raise HTTPException(403, "The program is for entrepreneurs.")
    return u


def week_of(started: float, now: float | None = None) -> int:
    return min(WEEKS, int(((now or time.time()) - started) // WEEK) + 1)


def growth(prev: int, cur: int) -> int | None:
    return round(100 * (cur - prev) / prev) if prev > 0 else None


def advise(rows: list[dict]) -> list[str]:
    """What to do next week, most urgent first. At most three, because nobody does nine things."""
    if not rows:
        return []
    cur, prev = rows[-1], rows[-2] if len(rows) > 1 else None
    out = []
    if cur["talked"] < 5:
        out.append("talk")
    if cur["sales"] == 0:
        out.append("first_sale")
    elif prev and prev["sales"] > 0:
        g = growth(prev["sales"], cur["sales"])
        out.append("grow_good" if g >= GOOD_GROWTH else "grow_down" if g < 0 else "grow_slow")
    if prev and prev["goal"] > 0:
        out.append("goal_hit" if cur["sales"] >= prev["goal"] else "goal_miss")
    if len(rows) > 2 and rows[-1]["blocker"] == rows[-2]["blocker"] != "none":
        out.insert(0, "stuck")
    if cur["blocker"] != "none":
        out.append("b_" + cur["blocker"])
    return list(dict.fromkeys(out))[:4]


def next_goal(sales: int) -> int:
    """10% up, rounded to something a person can remember."""
    step = 100 if sales >= 2000 else 50
    return max(500, int(-(-sales * 1.1 // step) * step))


def _checkins(con, uid: int) -> list[dict]:
    return [dict(r) for r in con.execute("SELECT week,sales,buyers,talked,goal,blocker,learned,created FROM checkins "
                                         "WHERE user_id=? ORDER BY week", (uid,))]


def _peer(con, uid: int, started: float) -> dict:
    """What the group sees: growth and what is stuck. Never rupee amounts."""
    rows, wk = _checkins(con, uid), week_of(started)
    g = growth(rows[-2]["sales"], rows[-1]["sales"]) if len(rows) > 1 else None
    return {**display(con, uid), "week": wk, "growth": g, "blocker": rows[-1]["blocker"] if rows else None,
            "talked": rows[-1]["talked"] if rows else 0, "checked": bool(rows) and rows[-1]["week"] >= wk - 1, "count": len(rows)}


@router.get("/program")
def program(saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        r = con.execute("SELECT started FROM programs WHERE user_id=?", (u["id"],)).fetchone()
        if not r:
            return {"joined": False}
        rows = _checkins(con, u["id"])
        mine = profile(con, u["id"])
        others = con.execute("SELECT user_id, started FROM programs WHERE user_id<>?", (u["id"],)).fetchall()
        # same kind of business first, then people who started around the same time
        others = sorted(others, key=lambda o: (profile(con, o["user_id"]).get("sector") != mine.get("sector"),
                                               abs(o["started"] - r["started"])))[:GROUP - 1]
        demo = con.execute("SELECT line,problem,proof,ask,live FROM demos WHERE user_id=?", (u["id"],)).fetchone()
        wk = week_of(r["started"])
        done = {x["week"] for x in rows}
        streak = 0
        for w in range(wk if wk in done else wk - 1, 0, -1):
            if w not in done:
                break
            streak += 1
        return {"joined": True, "week": wk, "weeks": WEEKS, "started": r["started"], "checkins": rows, "due": wk not in done,
                "streak": streak, "advice": advise(rows), "suggest": next_goal(rows[-1]["sales"]) if rows else None,
                "group": [_peer(con, o["user_id"], o["started"]) for o in others], "demo": dict(demo) if demo else None}


@router.post("/program/join")
def join(saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        con.execute("INSERT OR IGNORE INTO programs VALUES(?,?)", (u["id"], time.time()))
    return {"ok": True}


class CheckinBody(BaseModel):
    sales: int = Field(ge=0, le=100_000_000)
    buyers: int = Field(ge=0, le=1_000_000)
    talked: int = Field(ge=0, le=10_000)
    goal: int = Field(ge=0, le=100_000_000)
    blocker: Literal["customers", "price", "money", "papers", "making", "time", "none"] = "none"
    learned: str = Field(default="", max_length=600)


@router.post("/program/checkin")
def checkin(b: CheckinBody, saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        r = con.execute("SELECT started FROM programs WHERE user_id=?", (u["id"],)).fetchone()
        if not r:
            raise HTTPException(409, "Join the program first.")
        con.execute("INSERT INTO checkins(user_id,week,sales,buyers,talked,goal,blocker,learned,created) VALUES(?,?,?,?,?,?,?,?,?) "
                    "ON CONFLICT(user_id,week) DO UPDATE SET sales=excluded.sales,buyers=excluded.buyers,talked=excluded.talked,"
                    "goal=excluded.goal,blocker=excluded.blocker,learned=excluded.learned,created=excluded.created",
                    (u["id"], week_of(r["started"]), b.sales, b.buyers, b.talked, b.goal, b.blocker, b.learned.strip(), time.time()))
        return {"advice": advise(_checkins(con, u["id"]))}


# ---------- Demo Day ----------
class DemoBody(BaseModel):
    line: str = Field(min_length=10, max_length=200)
    problem: str = Field(min_length=10, max_length=500)
    proof: str = Field(min_length=5, max_length=500)
    ask: str = Field(min_length=5, max_length=300)
    live: bool = False


@router.post("/program/demo")
def save_demo(b: DemoBody, saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        if b.live and not verified(con, u["id"]):
            raise HTTPException(403, "Verify your profile before your pitch goes on the Demo Day page.")
        was = con.execute("SELECT live FROM demos WHERE user_id=?", (u["id"],)).fetchone()
        con.execute("INSERT INTO demos VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET line=excluded.line,problem=excluded.problem,"
                    "proof=excluded.proof,ask=excluded.ask,live=excluded.live,updated=excluded.updated",
                    (u["id"], b.line.strip(), b.problem.strip(), b.proof.strip(), b.ask.strip(), b.live, time.time()))
        if b.live and not (was and was["live"]):
            event(con, None, "demo_live", biz=display(con, u["id"])["label"])
    return {"ok": True}


@router.get("/demoday")
def demoday(saathi_session: str | None = Cookie(None)):
    """Public. Order is weeks of steady check-ins, which anyone can earn, and never identity."""
    me = _maybe_user(saathi_session)
    with db() as con:
        out = []
        for d in con.execute("SELECT * FROM demos WHERE live=1").fetchall():
            rows, p = _checkins(con, d["user_id"]), profile(con, d["user_id"])
            first = next((x["sales"] for x in rows if x["sales"] > 0), 0)
            shop = con.execute("SELECT open FROM shops WHERE user_id=?", (d["user_id"],)).fetchone()
            intro = con.execute("SELECT status FROM intros WHERE ent_id=? AND sup_id=?", (d["user_id"], me["id"])).fetchone() if me else None
            out.append({"owner": display(con, d["user_id"]), "line": d["line"], "problem": d["problem"], "proof": d["proof"], "ask": d["ask"],
                        "sector": p.get("sector"), "state": p.get("state", ""), "weeks": len(rows), "shop": bool(shop and shop["open"]),
                        "growth": growth(first, rows[-1]["sales"]) if len(rows) > 2 else None, "talked": sum(x["talked"] for x in rows),
                        "intro": intro["status"] if intro else None, "mine": bool(me) and me["id"] == d["user_id"]})
        out.sort(key=lambda x: -x["weeks"])
        return {"items": out}


# ---------- the founder's online shop ----------
class ShopItem(BaseModel):
    n: str = Field(min_length=1, max_length=80)
    p: int = Field(ge=1, le=10_000_000)
    q: int = Field(ge=0, le=1_000_000)


class ShopBody(BaseModel):
    open: bool = True
    items: list[ShopItem] = Field(max_length=60)


class OrderLine(BaseModel):
    i: int = Field(ge=0, le=59)
    q: int = Field(ge=1, le=500)


class OrderBody(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    phone: str = Field(max_length=20)
    place: str = Field(min_length=3, max_length=200)
    items: list[OrderLine] = Field(min_length=1, max_length=60)


@router.get("/shop")
def my_shop(saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        s = con.execute("SELECT * FROM shops WHERE user_id=?", (u["id"],)).fetchone()
        rows = con.execute("SELECT * FROM orders WHERE shop_id=? ORDER BY (status='new') DESC, (status='accepted') DESC, created DESC LIMIT 100",
                           (u["id"],)).fetchall()
        return {"id": u["id"], "open": bool(s and s["open"]), "made": bool(s), "orders": [{**dict(o), "items": json.loads(o["items"])} for o in rows]}


@router.put("/shop")
def put_shop(b: ShopBody, saathi_session: str | None = Cookie(None)):
    u = _founder(saathi_session)
    with db() as con:
        con.execute("INSERT INTO shops VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET open=excluded.open,items=excluded.items,updated=excluded.updated",
                    (u["id"], b.open, json.dumps([i.model_dump() for i in b.items]), time.time()))
    return {"ok": True, "id": u["id"]}


@router.get("/shops/{sid}")
def shop(sid: int):
    """Public: anyone with the link can look and order. The founder's phone and email are not here."""
    with db() as con:
        s = con.execute("SELECT * FROM shops WHERE user_id=?", (sid,)).fetchone()
        if not s or not s["open"]:
            raise HTTPException(404, "This shop is closed right now.")
        p = profile(con, sid)
        return {"id": sid, "owner": display(con, sid), "about": p.get("idea", ""), "items": json.loads(s["items"])}


_order_times: dict[str, list[float]] = {}


@router.post("/shops/{sid}/order")
def order(sid: int, b: OrderBody, request: Request):
    phone = re.sub(r"[\s\-()]", "", b.phone)
    if not re.fullmatch(r"(\+?91|0)?[6-9]\d{9}", phone):
        raise HTTPException(422, "Enter a 10-digit mobile number so the seller can call you.")
    ip, now = request.client.host if request.client else "", time.time()
    _order_times[ip] = [t for t in _order_times.get(ip, []) if now - t < 600]
    if len(_order_times[ip]) >= 10:
        raise HTTPException(429, "Too many orders from here. Wait a few minutes and try again.")
    want: dict[int, int] = {}
    for line in b.items:
        want[line.i] = want.get(line.i, 0) + line.q
    with db() as con:
        s = con.execute("SELECT * FROM shops WHERE user_id=? AND open=1", (sid,)).fetchone()
        if not s:
            raise HTTPException(404, "This shop is closed right now.")
        items, lines = json.loads(s["items"]), []
        for i, q in want.items():
            if i >= len(items):
                raise HTTPException(409, "The shop has changed. Refresh the page and order again.")
            if items[i]["q"] < q:
                raise HTTPException(409, "There is not enough stock for this order. Please lower the quantity.")
            lines.append({"n": items[i]["n"], "p": items[i]["p"], "q": q})
        total = sum(x["p"] * x["q"] for x in lines)
        con.execute("INSERT INTO orders(shop_id,name,phone,place,items,total,created) VALUES(?,?,?,?,?,?,?)",
                    (sid, b.name.strip(), phone, b.place.strip(), json.dumps(lines), total, now))
        event(con, sid, "order", who=b.name.strip().split()[0], amount=total)
    _order_times[ip].append(now)
    return {"ok": True, "total": total}


class OrderStatus(BaseModel):
    status: Literal["accepted", "done", "cancelled"]


NEXT = {"new": ("accepted", "cancelled"), "accepted": ("done", "cancelled")}


@router.post("/orders/{oid}")
def set_order(oid: int, b: OrderStatus, saathi_session: str | None = Cookie(None)):
    """Accepting takes the items out of stock; cancelling an accepted order puts them back."""
    u = _founder(saathi_session)
    with db() as con:
        o = con.execute("SELECT * FROM orders WHERE id=? AND shop_id=?", (oid, u["id"])).fetchone()
        if not o:
            raise HTTPException(404, "Order not found.")
        if b.status not in NEXT.get(o["status"], ()):
            raise HTTPException(409, "This order was already updated.")
        move = -1 if b.status == "accepted" else 1 if o["status"] == "accepted" and b.status == "cancelled" else 0
        lines = json.loads(o["items"])
        if move:
            s = con.execute("SELECT items FROM shops WHERE user_id=?", (u["id"],)).fetchone()
            items = json.loads(s["items"]) if s else []
            for x in lines:
                it = next((i for i in items if i["n"] == x["n"]), None)
                if it:
                    it["q"] = max(0, it["q"] + move * x["q"])
            con.execute("UPDATE shops SET items=? WHERE user_id=?", (json.dumps(items), u["id"]))
        con.execute("UPDATE orders SET status=? WHERE id=?", (b.status, oid))
        return {"ok": True, "move": move, "items": lines, "total": o["total"], "name": o["name"]}
