"""Deterministic business logic: numbers, scheme eligibility and compatibility scores.

The LLM never computes these. It receives them as facts, so a margin or an eligibility
verdict is always the same for the same inputs.
"""
import json
import math
import re

from . import config
from .knowledge import kb, tokens
from .models import Numbers, Profile

SECTORS = {
    "food": "Food & home kitchens", "crafts": "Handicrafts & textiles", "retail": "Retail & kirana",
    "services": "Services", "agri": "Agri & dairy", "beauty": "Beauty & wellness", "tech": "Tech & apps",
}
RELATED = {"food": ["agri", "retail"], "agri": ["food"], "retail": ["food", "crafts"], "crafts": ["retail"],
           "services": ["beauty"], "beauty": ["services"], "tech": ["services"]}
STAGES = ["idea", "early", "revenue", "growth"]


def inr(n: float) -> str:
    """Indian digit grouping: 1234567 -> ₹12,34,567."""
    sign = "-" if n < 0 else ""
    s = str(int(round(abs(n))))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        s = f"{head},{tail}"
    return f"{sign}₹{s}"


# ---------- unit economics ----------
def economics(n: Numbers) -> dict:
    unit = n.price - n.cost
    margin = unit / n.price if n.price else 0
    profit = unit * n.units - n.fixed
    breakeven = math.ceil(n.fixed / unit) if unit > 0 else None
    yearly_units = n.reach * n.rate / 100 * n.freq
    return {
        "contribution_per_unit": round(unit, 2),
        "gross_margin_pct": round(margin * 100, 1),
        "monthly_profit": round(profit),
        "breakeven_units_per_month": breakeven,
        "planned_units_per_month": n.units,
        "capacity_units_per_month": n.cap,
        "reachable_market_units_per_month": round(yearly_units / 12),
        "reachable_market_value_per_year": round(yearly_units * n.price),
    }


def economics_text(n: Numbers) -> str:
    e = economics(n)
    be = e["breakeven_units_per_month"]
    return (
        f"Price {inr(n.price)}, cost {inr(n.cost)} per unit, gross margin {e['gross_margin_pct']}%. "
        f"Plans {n.units:.0f} units/month (can make {n.cap:.0f}); fixed costs {inr(n.fixed)}/month; "
        f"monthly profit {inr(e['monthly_profit'])}; break-even {be if be is not None else 'never (price ≤ cost)'} units/month; "
        f"reachable market about {e['reachable_market_units_per_month']} units/month."
    )


def profile_text(p: Profile) -> str:
    return (
        f"{p.name}, founder of {p.bizName} ({SECTORS.get(p.sector, p.sector)}) in {p.city}, {p.state}"
        f"{' (' + p.area + ')' if p.area else ''}. MSME size class: {classify(p.invest, p.turnover)}. "
        f"Track: {'new founder' if p.track == 'new' else 'existing business'}; stage: {p.stage}. "
        f"Idea: {p.idea} Vision: {p.vision} "
        f"Biggest problem: {p.problem or 'not told'}. Own money available: {inr(p.savings) if p.savings else 'not told'}. "
        f"Sales in one month: {inr(p.monthlySales) if p.monthlySales else 'not told'}. "
        f"Needs {inr(p.loan)}; expected yearly sales {inr(p.turnover)}; "
        f"sells outside state/online: {'yes' if p.outside else 'no'}; works from premises outside home: {'yes' if p.premises else 'no'}. "
        f"Skills: {', '.join(p.skills) or 'none listed'}. Gaps: {', '.join(p.needs) or 'none listed'}. "
        f"Languages: {', '.join(p.langs)}."
    )


# ---------- enterprise size ----------
# MSME limits in force since 1 April 2025 (gross plant & machinery investment, annual turnover). Both must be within
# the limit; crossing either one moves the business up a class.
CRORE = 10_000_000
SIZE_LIMITS = [("micro", 2.5 * CRORE, 10 * CRORE), ("small", 25 * CRORE, 100 * CRORE), ("medium", 125 * CRORE, 500 * CRORE)]


def classify(invest: float, turnover: float) -> str:
    for name, inv, turn in SIZE_LIMITS:
        if (invest or 0) <= inv and (turnover or 0) <= turn:
            return name
    return "large"


def is_special(p: Profile) -> bool:
    return p.gender == "female" or p.category in ("SC", "ST", "OBC", "Minority")


def pmegp_rate(p: Profile) -> tuple[int, int]:
    """(subsidy %, own contribution %) for a new PMEGP unit."""
    rural = p.area == "rural"
    return (35 if rural else 25, 5) if is_special(p) else (25 if rural else 15, 10)


# ---------- schemes ----------
SCHEMES = [
    ("pmfme", "PMFME (micro food processing)", "35% credit-linked subsidy, up to ₹10 lakh", "https://pmfme.mofpi.gov.in",
     lambda p, d: [(p.sector == "food", "Food processing unit", False), (True, "Individual or self-help-group member", False)]),
    ("mudra", "PM Mudra Yojana", "Collateral-free loan up to ₹10 lakh (₹20 lakh Tarun Plus)", "https://www.mudra.org.in",
     lambda p, d: [(p.loan <= 2_000_000, "Loan need within Mudra limit", False), (p.sector != "agri", "Non-farm income activity", False)]),
    ("pmegp", "PMEGP", "15–35% subsidy on a new project", "https://www.kviconline.gov.in",
     lambda p, d: [(p.age >= 18, "Age 18 or above", False), (p.track == "new", "New project, not an existing unit", False),
                   (p.gender == "female" or p.category in ("SC", "ST", "OBC", "Minority"), "Special category: higher subsidy, 5% own share", True)]),
    ("standup", "Stand-Up India", "Bank loan ₹10 lakh – ₹1 crore", "https://www.standupmitra.in",
     lambda p, d: [(p.gender == "female" or p.category in ("SC", "ST"), "Woman or SC/ST founder", False),
                   (p.track == "new", "Greenfield (new) enterprise", False), (p.loan >= 1_000_000, "Loan need of ₹10 lakh or more", False)]),
    ("cgtmse", "CGTMSE credit guarantee", "Bank loan without collateral, guaranteed by the scheme", "https://www.cgtmse.in",
     lambda p, d: [("udyam" in d, "Udyam-registered micro or small enterprise", False), (True, "Loan from a member bank or NBFC", False)]),
    ("cmyuva", "CM-YUVA (Uttar Pradesh)", "Interest-free loan up to ₹5 lakh for young first-time founders", "https://msme.up.gov.in",
     lambda p, d: [(p.state == "Uttar Pradesh", "Resident of Uttar Pradesh", False), (21 <= p.age <= 40, "Age 21–40", False),
                   (p.loan <= 500_000, "Loan need up to ₹5 lakh", False)]),
    ("needs", "NEEDS (Tamil Nadu)", "Capital subsidy for first-generation entrepreneurs", "https://www.msmeonline.tn.gov.in/needs",
     lambda p, d: [(p.state == "Tamil Nadu", "Resident of Tamil Nadu", False), (21 <= p.age <= 45, "Age 21–45", False)]),
    ("vishwakarma", "PM Vishwakarma", "Collateral-free loans up to ₹3 lakh at 5% for traditional artisans, plus a toolkit",
     "https://pmvishwakarma.gov.in",
     lambda p, d: [(p.sector in ("crafts", "services"), "Works by hand in one of the listed traditional trades", False),
                   (p.age >= 18, "Age 18 or above", False)]),
    ("nmdfc", "NMDFC term loan", "Loans up to ₹20–30 lakh at 6–8% for minority communities", "https://nmdfc.org",
     lambda p, d: [(p.category == "Minority", "From a notified minority community", False),
                   (True, "To confirm: family income within the limit (₹3 lakh, or ₹8 lakh for credit line 2)", True)]),
    ("svep", "SVEP (Start-up Village Entrepreneurship)", "Training, hand-holding and a community enterprise loan in villages",
     "https://aajeevika.gov.in",
     lambda p, d: [(p.area == "rural", "Business in a rural area", False), (p.sector != "agri", "Non-farm business", False),
                   (True, "To confirm: self-help-group member or family, in a covered block", True)]),
    ("seed", "Startup India Seed Fund", "Grant or debt for innovative startups", "https://seedfund.startupindia.gov.in",
     lambda p, d: [(p.dpiit, "DPIIT-recognised startup", False), (p.sector == "tech", "Technology-led innovation", False)]),
]


def match_schemes(p: Profile, done: list[str]) -> list[dict]:
    out = []
    for sid, name, kind, url, rule in SCHEMES:
        checks = [{"ok": ok, "rule": text, "soft": soft} for ok, text, soft in rule(p, set(done))]
        eligible = all(c["ok"] for c in checks if not c["soft"])
        out.append({"id": sid, "name": name, "benefit": kind, "url": url, "eligible": eligible,
                    "fit": round(sum(c["ok"] for c in checks) / len(checks), 2), "checks": checks})
    out.sort(key=lambda s: (s["eligible"], s["fit"]), reverse=True)
    return out


# ---------- compatibility score ----------
WEIGHTS = {
    "cofounder": {"skill": 25, "goal": 20, "domain": 15, "stage": 10, "lang": 10, "commit": 10, "trust": 10},
    "mentor": {"skill": 30, "goal": 10, "domain": 25, "stage": 5, "lang": 15, "commit": 5, "trust": 10},
}
LABELS = {"skill": "Skill complementarity", "goal": "Goal alignment", "domain": "Domain fit", "stage": "Stage fit",
          "lang": "Language / location", "commit": "Commitment match", "trust": "Trust score"}


def _people() -> dict:
    return json.loads((config.DATA_DIR / "people.json").read_text(encoding="utf-8"))


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def _bow_cosine(a: str, b: str) -> float:
    va, vb = {}, {}
    for t in tokens(a):
        va[t] = va.get(t, 0) + 1
    for t in tokens(b):
        vb[t] = vb.get(t, 0) + 1
    dot = sum(v * vb.get(k, 0) for k, v in va.items())
    na = math.sqrt(sum(v * v for v in va.values()))
    nb = math.sqrt(sum(v * v for v in vb.values()))
    return dot / (na * nb) if na and nb else 0.0


def goal_alignment(mine: str, theirs: list[str]) -> list[float]:
    """Embedding cosine when an embedding model is installed, else bag-of-words cosine."""
    vecs = kb.embed([mine, *theirs])
    if vecs is not None:
        return [_clamp((float(vecs[0] @ v) - 0.2) / 0.6) for v in vecs[1:]]
    return [_clamp(_bow_cosine(mine, t) * 1.6) for t in theirs]


def rank_people(p: Profile, kind: str) -> list[dict]:
    cands = [c for c in _people()["people"] if c["kind"] == kind]
    goals = goal_alignment(p.vision, [c["vision"] for c in cands])
    w = WEIGHTS[kind]
    out = []
    for c, goal in zip(cands, goals):
        cov = [s for s in c["skills"] if s in p.needs]
        over = [s for s in c["skills"] if s in p.skills]
        si, ci = STAGES.index(p.stage), STAGES.index(c["stage"])
        parts = {
            "skill": _clamp(len(cov) / max(1, min(3, len(p.needs))) - 0.5 * len(over) / max(1, len(c["skills"]))),
            "goal": goal,
            "domain": 1.0 if c["sector"] == p.sector else 0.6 if c["sector"] in RELATED.get(p.sector, []) else 0.2,
            "stage": (1.0 if ci > si else 0.4) if kind == "mentor" else 1 - abs(ci - si) / 3,
            "lang": _clamp((0.6 if any(l in p.langs or l == "en" for l in c["langs"]) else 0)
                           + (0.4 if c["city"] == p.city else 0.3 if c["state"] == p.state else 0)),
            "commit": 1.0 if kind == "mentor" else _clamp(1 - abs(c["hours"] - p.hours) / 40),
            "trust": (0.4 if c["verified"] else 0) + c["resp"] * 0.3 + c["rating"] / 5 * 0.3,
        }
        breakdown = [{"key": k, "label": LABELS[k], "points": round(parts[k] * w[k], 1), "max": w[k]} for k in w]
        first = c["name"].split()[0]
        reason = (f"You bring {' and '.join(p.skills) or 'your idea'}; {first} brings {', '.join(cov)} — {c['past']}."
                  if cov else f"{first} has {c['past']}, but adds few of the skills you listed as gaps.")
        out.append({"id": c["id"], "name": c["name"], "city": c["city"], "tier": c.get("tier"), "fee": c.get("fee"),
                    "score": round(sum(b["points"] for b in breakdown)), "breakdown": breakdown, "reason": reason})
    out.sort(key=lambda x: x["score"], reverse=True)
    return out


def rank_investors(p: Profile) -> list[dict]:
    out = []
    for i in _people()["investors"]:
        nxt = STAGES[min(STAGES.index(p.stage) + 1, 3)]
        parts = [
            ("Sector fit", 35, 1.0 if p.sector in i["sectors"] else 0.4 if any(s in i["sectors"] for s in RELATED.get(p.sector, [])) else 0.0),
            ("Ticket size", 25, 1.0 if i["min"] <= p.loan <= i["max"] else _clamp(p.loan / i["min"]) if p.loan < i["min"] else _clamp(i["max"] / max(1, p.loan))),
            ("Stage fit", 20, 1.0 if p.stage in i["stages"] else 0.5 if nxt in i["stages"] else 0.0),
            ("Location", 5, 1.0 if not i["states"] or p.state in i["states"] else 0.0),
            ("Trust score", 15, (0.6 if i["verified"] else 0) + i["resp"] * 0.4),
        ]
        breakdown = [{"key": k, "label": k, "points": round(v * m, 1), "max": m} for k, m, v in parts]
        out.append({"id": i["id"], "name": i["name"], "type": i["type"], "thesis": i["thesis"],
                    "score": round(sum(b["points"] for b in breakdown)), "breakdown": breakdown})
    out.sort(key=lambda x: x["score"], reverse=True)
    return out
