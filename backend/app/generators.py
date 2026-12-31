"""Single-call generators: business plan / pitch / grant, pressure-test review, roadmap, mentor brief."""
from .domain import economics, economics_text, inr, match_schemes, profile_text
from .knowledge import kb
from .llm import llm
from .models import BriefRequest, FounderContext, PlanRequest
from .orchestrator import LANG_NAME, VIEWS

STYLE = ("Write for a first-time founder with low digital literacy: short sentences, everyday words, no jargon, "
         "no markdown. Use ₹ with Indian digit grouping. Use only the numbers given; never invent statistics, "
         "sales figures, awards, customer quotes, competitor names or sources. Never promise approval.")


def _sources(query: str, collections: tuple[str, ...], profile, k: int = 4) -> str:
    hits = kb.search(query, profile=profile, boost_collections=collections, k=k)
    return "\n".join(f'<source id="{h.chunk.id}" title="{h.chunk.title}">{h.chunk.text_en}</source>' for h in hits)


def _context(req: FounderContext) -> str:
    return (f"<founder>\n{profile_text(req.profile)}\nRoadmap steps done: {', '.join(req.done) or 'none'}.\n</founder>\n"
            f"<computed_numbers>\n{economics_text(req.numbers)}\n</computed_numbers>")


# ---------- business plan / pitch / grant ----------
PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "sections": {"type": "array", "items": {
            "type": "object",
            "properties": {"heading": {"type": "string"}, "body": {"type": "string"}},
            "required": ["heading", "body"], "additionalProperties": False}},
    },
    "required": ["title", "sections"],
    "additionalProperties": False,
}
KIND = {
    "plan": "a one-page business plan with six sections: problem, product, customers, proof so far, numbers, the ask",
    "pitch": "a 6-slide pitch outline (one section per slide: problem, solution, customers, traction, numbers, the ask)",
    "grant": "a grant / scheme application narrative: about the founder, the enterprise, project cost and use of funds, "
             "expected employment and income, why this scheme fits",
}


def business_plan(req: PlanRequest) -> dict:
    eligible = [s["name"] for s in match_schemes(req.profile, req.done) if s["eligible"]]
    shortlisted = [s["name"] for s in match_schemes(req.profile, req.done) if s["id"] in req.shortlist]
    user = (f"{_context(req)}\nSales recorded in the ledger so far: {inr(req.sales_recorded)}.\n"
            f"Eligible schemes: {', '.join(eligible) or 'none'}. Shortlisted: {', '.join(shortlisted) or 'none'}.\n"
            f"<sources>\n{_sources('business plan pitch loan file project report', ('template',), req.profile)}\n</sources>\n\n"
            f"Write {KIND[req.kind]} for this founder, in {LANG_NAME[req.lang]}.")
    if req.scheme or req.facts:
        wanted = next((s["name"] for s in match_schemes(req.profile, req.done) if s["id"] == req.scheme), "not chosen")
        user += (f"\nScheme applied for: {wanted}.\nUse only these facts given by the founder, and do not add others. "
                 f"Where a fact is missing, write [missing: what is needed].\n<facts>\n{req.facts}\n</facts>")
    return llm.json(system="You are Saathi's co-founder agent, writing documents founders submit to banks, "
                           "investors and scheme officers. " + STYLE,
                    messages=[{"role": "user", "content": user}], schema=PLAN_SCHEMA, effort="medium")


# ---------- pressure-test review ----------
REVIEW_SCHEMA = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": ["fix_before_spending", "proceed_with_care", "looks_viable"]},
        "headline": {"type": "string"},
        "flaws": {"type": "array", "items": {
            "type": "object",
            "properties": {"severity": {"type": "string", "enum": ["fatal", "warning", "ok"]},
                           "issue": {"type": "string"}, "fix": {"type": "string"}},
            "required": ["severity", "issue", "fix"], "additionalProperties": False}},
        "experiments": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["verdict", "headline", "flaws", "experiments"],
    "additionalProperties": False,
}


def pressure_review(req: FounderContext) -> dict:
    user = (f"{_context(req)}\n<sources>\n"
            f"{_sources('validate demand pricing margin break even unit economics channels', ('playbook',), req.profile)}\n"
            f"</sources>\n\nPressure-test this business before the founder spends money. Look at margin, break-even "
            f"against capacity and reachable market, sales channels, compliance for their sector, and anything in the "
            f"idea itself that could sink it. Give 2-5 flaws (most serious first), each with a fix they can do this week, "
            f"and 2-3 cheap experiments to prove demand. Headline: one sentence. Write in {LANG_NAME[req.lang]}.")
    out = llm.json(system="You are a blunt, kind co-founder who has run small Indian businesses. " + STYLE,
                   messages=[{"role": "user", "content": user}], schema=REVIEW_SCHEMA, effort="high")
    out["numbers"] = economics(req.numbers)
    return out


# ---------- personalised roadmap ----------
KNOWN_TASKS = ("oneline, rivals, test, sell20, reorder, udyam, fssai, bank, gst, shops, labels, catalog, shop1, "
               "ledger, repeat10, mentor1, shortlist, plan, apply, products, pricecalc, storefront, broadcast, "
               "cofounder, newchannel")
ROADMAP_SCHEMA = {
    "type": "object",
    "properties": {"milestones": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "en": {"type": "string"}, "hi": {"type": "string"}, "ta": {"type": "string"}, "local": {"type": "string"},
            "tasks": {"type": "array", "items": {
                "type": "object",
                "properties": {"id": {"type": "string"}, "en": {"type": "string"}, "hi": {"type": "string"},
                               "local": {"type": "string"}, "v": {"type": "string", "enum": VIEWS}},
                "required": ["id", "en", "hi", "local", "v"], "additionalProperties": False}},
        },
        "required": ["en", "hi", "ta", "local", "tasks"], "additionalProperties": False}}},
    "required": ["milestones"],
    "additionalProperties": False,
}


def roadmap(req: FounderContext) -> dict:
    user = (f"{_context(req)}\n<sources>\n"
            f"{_sources('registration fssai udyam gst loan scheme validate sell', ('regulation', 'scheme', 'playbook'), req.profile, k=8)}\n"
            f"</sources>\n\nBuild this founder's personal roadmap: 5-6 milestones from where they are now to their first "
            f"loan or funding (new founders) or to steady growth (existing businesses). Each milestone has 2-3 small tasks "
            f"that take under a day each. Milestone names: 1-3 words, in English (en), Hindi (hi) and Tamil (ta). "
            f"Task text in English (en) and Hindi (hi), under 15 words each. Only include registrations their sector "
            f"and state need. local is the same text again in {LANG_NAME[req.lang]}. Reuse these task ids when a task matches, so finished work stays ticked: {KNOWN_TASKS}. "
            f"Otherwise make a short lowercase id. v is the app page where the task is done.")
    return llm.json(system="You are Saathi's roadmap agent. Like an agri-advisory app that tells a first-time farmer "
                           "what to do each day, you break a business into small, ordered steps. " + STYLE,
                    messages=[{"role": "user", "content": user}], schema=ROADMAP_SCHEMA, effort="medium")


# ---------- mentor brief ----------
BRIEF_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "numbers": {"type": "string"},
        "progress": {"type": "string"},
        "open_questions": {"type": "array", "items": {"type": "string"}},
        "suggested_agenda": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "numbers", "progress", "open_questions", "suggested_agenda"],
    "additionalProperties": False,
}


def mentor_brief(req: BriefRequest) -> dict:
    qs = "\n".join(f"- {q}" for q in req.questions[-8:]) or "- (none asked yet)"
    user = (f"{_context(req)}\nMentor: {req.mentor}. Session: {req.slot}.\n"
            f"Questions the founder recently asked Saathi:\n{qs}\n\n"
            f"Write the pre-session brief this mentor reads before a 30-minute call, so no paid time goes on basics. "
            f"Pick the 3 open questions that matter most for the founder's next step and a 3-item agenda. In English.")
    return llm.json(system="You prepare concise briefs for business mentors in India. Facts only from what you are given.",
                    messages=[{"role": "user", "content": user}], schema=BRIEF_SCHEMA, effort="low")
