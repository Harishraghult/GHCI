"""The 'Ask Saathi' orchestrator, built as a LangGraph state graph.

    route ──► retrieve ──┬─► answer (specialist agent) ──► guard ──► END
                         └─► handoff (nothing reliable found) ───────► END

route     Claude (low effort) picks the specialist agent, the reply language, and rewrites
          the question as English search keywords so Hindi/Tamil questions match English docs.
          Falls back to a keyword router if Claude is unavailable.
retrieve  Hybrid search over the agent's collections, filtered by the founder's sector/state.
answer    The specialist agent answers ONLY from the retrieved sources, personalised with the
          founder's profile and computed numbers, as schema-checked JSON.
guard     Drops citations to sources that weren't retrieved; an ungrounded answer becomes a
          human-mentor handoff.
"""
import logging
import re
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from . import config
from .domain import economics_text, profile_text
from .knowledge import Hit, expand, kb
from .llm import LLMUnavailable, llm
from .models import AskRequest

log = logging.getLogger("saathi.orchestrator")

AGENTS = {
    "cofounder": {
        "name": "Co-founder agent",
        "collections": ("playbook",),
        "role": "an experienced Indian small-business co-founder. You pressure-test ideas, pricing, sales channels and growth, "
                "and you are blunt about fatal flaws before money is spent.",
    },
    "secretary": {
        "name": "Secretary / Treasurer agent",
        "collections": ("regulation",),
        "role": "a careful company secretary and treasurer for Indian micro-enterprises: registrations (Udyam, FSSAI, GST, "
                "Shops & Establishments), labelling, invoices, bookkeeping and the order to do them in.",
    },
    "schemes": {
        "name": "Roadmap & schemes agent",
        "collections": ("scheme", "template"),
        "role": "an adviser on Indian central and state government schemes, bank loans and grants. You match the founder to "
                "schemes they are eligible for and explain the exact next step to apply.",
    },
    "matchmaker": {
        "name": "Matchmaker",
        "collections": ("playbook",),
        "role": "a network builder who helps the founder find and work with co-founders, mentors and investors safely.",
    },
    "plan": {
        "name": "Co-founder agent · templates",
        "collections": ("template", "playbook"),
        "role": "a co-founder who turns a rough idea into a business plan, pitch or grant application.",
    },
}
LANG_NAME = {"en": "English", "hi": "Hindi (Devanagari script)", "ta": "Tamil (Tamil script)", "te": "Telugu (Telugu script)",
             "kn": "Kannada (Kannada script)", "mr": "Marathi (Devanagari script)", "gu": "Gujarati (Gujarati script)"}
VIEWS = ["home", "ask", "capital", "paperwork", "network", "mentors", "grow", "setup"]

KEYWORD_ROUTES = [
    ("secretary", r"gst|fssai|licen|regist|udyam|invoice|tax|label|bill|account|paper|form|पंजीकरण|लाइसेंस|जीएसटी|कागज|काग़ज|लेबल|बिल|टैक्स|उद्यम|பதிவு|உரிமம்"),
    ("schemes", r"loan|scheme|subsid|mudra|fund|capital|pmegp|pmfme|stand.?up|grant|money|लोन|योजना|सब्सिडी|पैसा|पूँजी|मुद्रा|கடன்|திட்ட"),
    ("matchmaker", r"mentor|co-?founder|partner|network|investor|पार्टनर|मेंटर|निवेश|கூட்டாளி"),
    ("plan", r"\bplan\b|pitch|deck|application|प्लान|पिच|आवेदन"),
]

ROUTE_SCHEMA = {
    "type": "object",
    "properties": {
        "agent": {"type": "string", "enum": list(AGENTS)},
        "reply_language": {"type": "string", "enum": list(LANG_NAME)},
        "search_query": {"type": "string"},
    },
    "required": ["agent", "reply_language", "search_query"],
    "additionalProperties": False,
}

ANSWER_SCHEMA = {
    "type": "object",
    "properties": {
        "grounded": {"type": "boolean"},
        "answer": {"type": "string"},
        "for_you": {"type": "string"},
        "next_step": {
            "type": "object",
            "properties": {"label": {"type": "string"}, "view": {"type": "string", "enum": VIEWS}},
            "required": ["label", "view"],
            "additionalProperties": False,
        },
        "cited_ids": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["grounded", "answer", "for_you", "next_step", "cited_ids"],
    "additionalProperties": False,
}

ROUTER_SYSTEM = """You route questions from first-time Indian founders to one specialist agent:
- cofounder: validating the idea, pricing, costs, profit, selling, customers, growth, competition
- secretary: registrations and licences (Udyam, FSSAI, GST, Shops & Establishments), labels, invoices, books, tax
- schemes: government schemes, subsidies, bank loans, grants, raising money
- matchmaker: finding or working with a co-founder, partner, mentor or investor
- plan: writing a business plan, pitch or grant application
reply_language: the language the founder wrote in (en, hi, ta, te, kn, mr, gu, bn, ml, pa or or=Odia); if unclear, use the app language you are given.
search_query: 4-12 English keywords for searching an English/Hindi knowledge base, keeping scheme names and form numbers exact."""

ANSWER_RULES = """You are part of Saathi, an always-on co-founder for first-time, women and small-town founders in India.
Many have low digital literacy and read your answer on a phone, or hear it read aloud.

Rules:
- Facts about laws, registrations, fees, thresholds, schemes and loan limits must come ONLY from the <source> blocks.
  If the sources do not answer the question, set grounded=false, say plainly that you don't have a reliable source
  and that a human mentor can help. Never guess a number, a scheme or a rule.
- Use the founder's profile and computed numbers to make it specific to them. Use only the numbers given; do not
  recompute them.
- Never promise that a loan, subsidy, grant or licence will be approved.
- Never name a competitor or a source that is not in the <source> blocks or given by the founder.
- answer: at most 90 words, short sentences, everyday words, no jargon, no markdown, no bullet symbols.
- for_you: one or two sentences that apply the answer to THIS founder (their numbers, state, sector, stage), or "".
- next_step: one concrete action they can do tomorrow, as a short button label, plus the app page where they do it:
  home (roadmap), ask (chat, pressure-test, plan), capital (schemes, investors), paperwork (registrations, invoices,
  ledger), network (co-founders), mentors (book a mentor), grow (pricing, stock, storefront, customer messages),
  setup (profile).
- cited_ids: ids of the sources you actually used.
- Loans and schemes: never promise approval. Rules change, so tell them to confirm on the official portal before applying.
- Write answer, for_you and the next_step label in {language}."""


class AskState(TypedDict, total=False):
    req: AskRequest
    agent: str
    reply_language: str
    search_query: str
    router: str
    hits: list[Hit]
    result: dict


def keyword_route(q: str) -> str:
    q = expand(q)
    for agent, pattern in KEYWORD_ROUTES:
        if re.search(pattern, q, re.IGNORECASE):
            return agent
    return "cofounder"


# ---------- nodes ----------
def route(state: AskState) -> AskState:
    req = state["req"]
    try:
        out = llm.json(
            system=ROUTER_SYSTEM,
            messages=[{"role": "user", "content": f"App language: {req.lang}\nQuestion: {req.question}"}],
            schema=ROUTE_SCHEMA,
            effort="low",
            max_tokens=2000,
        )
        return {"agent": out["agent"], "reply_language": req.lang,  # the language chosen in the app
                "search_query": out["search_query"], "router": "claude"}
    except LLMUnavailable as e:
        log.warning("Router fell back to keywords: %s", e)
        return {"agent": keyword_route(req.question), "reply_language": req.lang,
                "search_query": "", "router": "keywords"}


def retrieve(state: AskState) -> AskState:
    req = state["req"]
    query = f"{expand(req.question)} {state.get('search_query', '')}"
    hits = kb.search(query, profile=req.profile, boost_collections=AGENTS[state["agent"]]["collections"], k=4)
    return {"hits": hits}


def has_evidence(state: AskState) -> str:
    hits = state["hits"]
    return "answer" if hits and hits[0].relevance >= config.MIN_RELEVANCE else "handoff"


def _history(req: AskRequest) -> list[dict]:
    """Last few turns, trimmed so roles alternate and the list starts with the user."""
    msgs: list[dict] = []
    for t in req.history[-6:]:
        if msgs and msgs[-1]["role"] == t.role:
            msgs[-1]["content"] += "\n" + t.content
        else:
            msgs.append({"role": t.role, "content": t.content})
    while msgs and msgs[0]["role"] != "user":
        msgs.pop(0)
    if msgs and msgs[-1]["role"] == "user":
        msgs.pop()
    return msgs


def answer(state: AskState) -> AskState:
    req, agent, hits = state["req"], AGENTS[state["agent"]], state["hits"]
    lang = state.get("reply_language", req.lang)
    sources = "\n".join(
        f'<source id="{h.chunk.id}" title="{h.chunk.title}" origin="{h.chunk.source}">\n{h.chunk.text_en}\n</source>'
        for h in hits
    )
    system = f"You are {agent['role']}\n\n" + ANSWER_RULES.format(language=LANG_NAME[lang])
    user = (
        f"<founder>\n{profile_text(req.profile)}\nRoadmap steps already done: {', '.join(req.done) or 'none'}.\n</founder>\n"
        f"<computed_numbers>\n{economics_text(req.numbers)}\n</computed_numbers>\n"
        f"<sources>\n{sources}\n</sources>\n\nQuestion: {req.question}"
    )
    try:
        out = llm.json(system=system, messages=_history(req) + [{"role": "user", "content": user}],
                       schema=ANSWER_SCHEMA, effort="medium")
    except LLMUnavailable as e:
        # Degrade gracefully: return the best source verbatim, clearly marked.
        top = hits[0].chunk
        out = {"grounded": True, "answer": top.text(lang), "for_you": "",
               "next_step": {"label": "", "view": "ask"}, "cited_ids": [top.id], "llm_error": str(e)}
    return {"result": out}


def handoff(state: AskState) -> AskState:
    lang = state.get("reply_language", state["req"].lang)
    # Languages other than these three are translated in the browser from the English text.
    en = "I don't have a reliable source for this, so I won't guess. A human mentor can help you with it."
    msg = {
        "en": en,
        "hi": "इसका भरोसेमंद स्रोत मेरे पास नहीं है, इसलिए मैं अनुमान नहीं लगाऊँगा। कोई मार्गदर्शक इसमें आपकी मदद कर सकता है।",
        "ta": "இதற்கு நம்பகமான ஆதாரம் என்னிடம் இல்லை, அதனால் ஊகிக்க மாட்டேன். ஒரு வழிகாட்டி உதவுவார்.",
    }.get(lang, en)
    label = {"en": "Talk to a human mentor", "hi": "मार्गदर्शक से बात करें", "ta": "வழிகாட்டியிடம் பேசுங்கள்"}.get(lang, "Talk to a human mentor")
    return {"result": {"grounded": False, "answer": msg, "for_you": "",
                       "next_step": {"label": label, "view": "mentors"}, "cited_ids": []}}


def guard(state: AskState) -> AskState:
    out = dict(state["result"])
    retrieved = {h.chunk.id for h in state["hits"]}
    out["cited_ids"] = [i for i in out.get("cited_ids", []) if i in retrieved]
    if not out["grounded"] or not out["cited_ids"]:
        out["grounded"] = False
        out["next_step"] = {"label": out["next_step"].get("label") or "Talk to a human mentor", "view": "mentors"}
    return {"result": out}


def _build():
    g = StateGraph(AskState)
    g.add_node("route", route)
    g.add_node("retrieve", retrieve)
    g.add_node("answer", answer)
    g.add_node("handoff", handoff)
    g.add_node("guard", guard)
    g.add_edge(START, "route")
    g.add_edge("route", "retrieve")
    g.add_conditional_edges("retrieve", has_evidence, {"answer": "answer", "handoff": "handoff"})
    g.add_edge("answer", "guard")
    g.add_edge("guard", END)
    g.add_edge("handoff", END)
    return g.compile()


graph = _build()


def ask(req: AskRequest) -> dict:
    state = graph.invoke({"req": req})
    res, hits = state["result"], state.get("hits", [])
    by_id = {h.chunk.id: h for h in hits}
    citations = [
        {"n": n, "id": cid, "title": by_id[cid].chunk.title, "source": by_id[cid].chunk.source, "url": by_id[cid].chunk.url}
        for n, cid in enumerate(res["cited_ids"], 1)
    ]
    top = hits[0].relevance if hits else 0.0
    confidence = round(100 * top * (1.0 if res["grounded"] else 0.3))
    return {
        "agent": state["agent"],
        "agent_name": AGENTS[state["agent"]]["name"],
        "router": state.get("router"),
        "reply_language": state.get("reply_language", req.lang),
        "answer": res["answer"],
        "for_you": res["for_you"],
        "next_step": res["next_step"],
        "citations": citations,
        "grounded": res["grounded"],
        "handoff": not res["grounded"],
        "confidence": confidence,
        # a hand-off decided without Claude must not look like a Claude answer
        "llm_error": res.get("llm_error") or ("Claude unavailable" if state.get("router") == "keywords" and not res["grounded"] else None),
        "retrieval": [{"id": h.chunk.id, "score": round(h.score, 3), **h.parts} for h in hits],
    }
