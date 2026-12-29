"""Accelerator application: required fields, blind review view, a published rubric, and written feedback.

The rubric is deterministic and public, so every founder can see exactly how they were scored. Identity fields
(name, contact, college, gender, co-founder names) are removed before scoring and before any reviewer or model
sees the application.
"""
import re

from .llm import LLMUnavailable, llm
from .orchestrator import LANG_NAME

REQUIRED = {"name": "your name", "email": "email", "city": "city or town", "state": "state",
            "company": "business name", "oneliner": "what you do, in one line", "problem": "the problem",
            "customer": "who your customer is", "sector": "sector", "stage": "stage", "hustle": "something you built",
            "why": "why you", "challenge": "your biggest challenge", "hours": "hours a week"}
IDENTITY = ("name", "email", "phone", "college", "gender", "cofounders")
NUM_RE = re.compile(r"\d")


def _s(d: dict, k: str) -> str:
    return str(d.get(k) or "").strip()


def _n(d: dict, k: str) -> float:
    try:
        return float(d.get(k) or 0)
    except (TypeError, ValueError):
        return 0.0


def missing_fields(d: dict) -> list[str]:
    return [label for k, label in REQUIRED.items() if not _s(d, k)]


def blind_view(d: dict) -> dict:
    out = {k: v for k, v in d.items() if k not in IDENTITY}
    out["team"] = "Solo founder" if d.get("team") != "cofounders" else "Has co-founders"
    return out


def _len_score(text: str, good: int) -> float:
    return min(1.0, len(text) / good)


def rubric(d: dict) -> dict:
    b = blind_view(d)
    one, prob, cust = _s(b, "oneliner"), _s(b, "problem"), _s(b, "customer")
    customers, revenue, hours = _n(b, "customers"), _n(b, "revenue"), _n(b, "hours")
    clarity = 15 * (0.5 * (1.0 if 25 <= len(one) <= 180 else 0.4 if one else 0) + 0.5 * _len_score(prob, 120))
    customer = 15 * (0.6 * _len_score(cust, 80) + 0.4 * (1.0 if NUM_RE.search(cust) else 0.3 if cust else 0))
    traction = (0 if customers <= 0 else 8 if customers < 10 else 15 if customers < 50 else 20) + (5 if revenue > 0 else 0)
    fit = 12 * _len_score(_s(b, "why"), 200) + 8 * _len_score(_s(b, "hustle"), 150)
    commit = 10 if hours >= 30 else 6 if hours >= 15 else 3 if hours > 0 else 0
    aware = 8 * _len_score(_s(b, "challenge"), 80) + 7 * _len_score(_s(b, "working"), 80)
    parts = [
        ("clarity", "Clear idea", clarity, 15, "A one-line description and a concrete problem"),
        ("customer", "Knows the customer", customer, 15, "A specific buyer, ideally with numbers"),
        ("traction", "Proof people buy", traction, 25, "Customers so far and any revenue"),
        ("fit", "Founder fit", fit, 20, "Why you, and something you have built or fixed"),
        ("commit", "Commitment", commit, 10, "Hours a week you can give"),
        ("aware", "Self-awareness", aware, 15, "What is working and what is hard"),
    ]
    rows = [{"k": k, "label": lab, "v": round(v, 1), "max": mx, "what": what} for k, lab, v, mx, what in parts]
    total = round(sum(r["v"] for r in rows))
    return {"total": total, "parts": rows,
            "strengths": [r["label"] for r in rows if r["v"] >= 0.75 * r["max"]],
            "gaps": [r["label"] for r in rows if r["v"] < 0.5 * r["max"]]}


# ---------- written feedback ----------
FEEDBACK_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "improve": {"type": "array", "items": {
            "type": "object", "properties": {"issue": {"type": "string"}, "fix": {"type": "string"}},
            "required": ["issue", "fix"], "additionalProperties": False}},
        "next_steps": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "strengths", "improve", "next_steps"],
    "additionalProperties": False,
}

FIX = {
    "clarity": "Rewrite your one-liner as: we sell [product] to [customer] for [price]. Then describe one real moment "
               "when a customer had the problem.",
    "customer": "Name one specific buyer group (for example: working mothers in Madurai housing societies) and how many "
                "of them you can reach.",
    "traction": "Sell 20 units to people outside your family this month and record who bought again.",
    "fit": "Tell us about something you started, fixed or sold on your own. It does not need to be a company.",
    "commit": "If you can only give a few hours, say which hours and who covers the rest.",
    "aware": "List the one thing that is working and the one thing that is stuck. Reviewers trust founders who know both.",
}


def _fallback_feedback(score: dict) -> dict:
    weak = sorted(score["parts"], key=lambda r: r["v"] / r["max"])[:3]
    return {
        "source": "rubric",
        "summary": f"Your application scored {score['total']} out of 100 on the published rubric. "
                   "Every application gets this feedback, accepted or not.",
        "strengths": [f"{r['label']}: {r['what'].lower()}." for r in score["parts"] if r["v"] >= 0.75 * r["max"]]
                     or ["You finished and submitted the application, which most people never do."],
        "improve": [{"issue": r["label"], "fix": FIX[r["k"]]} for r in weak if r["v"] < r["max"]],
        "next_steps": ["Use the AI co-founder to pressure-test your numbers.",
                       "Book a free volunteer mentor session about your weakest area.",
                       "You can update and resubmit your application at any time."],
    }


def feedback(d: dict, score: dict, lang: str = "en") -> dict:
    b = blind_view(d)
    lines = "\n".join(f"{k}: {v}" for k, v in b.items() if v not in ("", None, []))
    rub = "\n".join(f"- {r['label']}: {r['v']}/{r['max']}" for r in score["parts"])
    user = (f"<application>\n{lines}\n</application>\n<rubric total=\"{score['total']}\">\n{rub}\n</rubric>\n\n"
            f"Write feedback for this founder. Summary: 2 sentences. 2-3 strengths quoting what they actually wrote. "
            f"2-4 improvements, weakest rubric areas first, each with a fix they can do in a week. 2-3 next steps. "
            f"Never invent facts about the business. Write in {LANG_NAME.get(lang, 'English')}.")
    try:
        out = llm.json(system="You review applications to Saathi, an accelerator for first-time, small-town and women "
                              "founders in India. You are honest and specific, never generic. Plain words, no markdown.",
                       messages=[{"role": "user", "content": user}], schema=FEEDBACK_SCHEMA, effort="medium")
        out["source"] = "claude"
        return out
    except LLMUnavailable:
        return _fallback_feedback(score)


# ---------- per-answer coach ----------
COACH_SCHEMA = {
    "type": "object",
    "properties": {"ok": {"type": "boolean"}, "tip": {"type": "string"}, "example": {"type": "string"}},
    "required": ["ok", "tip", "example"],
    "additionalProperties": False,
}
GOOD_LEN = {"oneliner": 30, "problem": 120, "customer": 80, "hustle": 150, "why": 200, "working": 80,
            "challenge": 80, "use": 60, "success": 80}
NEEDS_NUMBER = {"customer", "working", "use", "success"}
JARGON = ("synergy", "disrupt", "leverage", "paradigm", "revolutionary", "world-class", "cutting-edge")


def _fallback_coach(field: str, answer: str) -> dict:
    a = answer.strip()
    good = GOOD_LEN.get(field, 60)
    if not a:
        return {"ok": False, "tip": "Start with one plain sentence. You can type, or tap the mic and speak.", "example": "",
                "source": "rules"}
    if field == "oneliner" and len(a) > 180:
        return {"ok": False, "tip": "Shorten this to one sentence: what you sell, to whom, and for how much.",
                "example": "We sell [product] to [customer] for [price].", "source": "rules"}
    if len(a) < good * 0.6:
        return {"ok": False, "tip": "Add one more detail: a real example, a name of a place, or a number.",
                "example": "", "source": "rules"}
    if field in NEEDS_NUMBER and not NUM_RE.search(a):
        return {"ok": False, "tip": "Add a number. Reviewers trust 'we sold 40 jars to 18 families' more than 'many people'.",
                "example": "", "source": "rules"}
    if any(j in a.lower() for j in JARGON):
        return {"ok": False, "tip": "Swap buzzwords for plain words. Say exactly what happens.", "example": "", "source": "rules"}
    return {"ok": True, "tip": "Clear and specific. This answer is ready.", "example": "", "source": "rules"}


def coach(field: str, question: str, answer: str, lang: str = "en") -> dict:
    if not answer.strip():
        return _fallback_coach(field, answer)
    user = (f"Application question: {question}\nFounder's answer: {answer}\n\n"
            f"Is this answer clear, specific and honest enough for a reviewer? Give one tip (max 30 words) to make it "
            f"stronger. If useful, give an example rewrite that keeps ONLY facts the founder wrote; put [brackets] where "
            f"they must add their own fact. Never invent numbers or achievements. Reply in "
            f"{LANG_NAME.get(lang, 'English')}.")
    try:
        out = llm.json(system="You coach first-time founders in India to write accelerator applications in plain words. "
                              "Kind, direct, no markdown.",
                       messages=[{"role": "user", "content": user}], schema=COACH_SCHEMA, effort="low", max_tokens=2000)
        out["source"] = "claude"
        return out
    except LLMUnavailable:
        return _fallback_coach(field, answer)
