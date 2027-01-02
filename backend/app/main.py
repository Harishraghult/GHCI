"""Saathi API. Run from backend/:  uvicorn app.main:app --reload
Serves the frontend at http://localhost:8000 and the API under /api.
"""
import logging

from fastapi import Cookie, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles

from . import accounts, actions, community, config, generators, interview, program, security, voice
from .domain import economics, match_schemes, rank_investors, rank_people
from .knowledge import kb
from .llm import LLMUnavailable, llm
from .models import AskRequest, BriefRequest, FounderContext, Lang, MatchRequest, PlanRequest
from .orchestrator import ask

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

app = FastAPI(title="Saathi API", version="1.0",
              description="GenAI co-founder for first-time founders: agents, RAG, schemes and matching.",
              docs_url="/docs" if config.DOCS else None, redoc_url=None,
              openapi_url="/openapi.json" if config.DOCS else None)
accounts.init()
security.init()
community.init()
program.init()
app.include_router(accounts.router)
app.include_router(community.router)
app.include_router(program.router)


# No CORS: the page and the API share one address, so no other website needs access.
# The last one added runs first: host check, then headers and limits, then body size.
app.add_middleware(security.BodyLimit)
app.middleware("http")(security.guard)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=config.HOSTS)


def _llm_call(fn, *args):
    try:
        return fn(*args)
    except LLMUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


@app.get("/api/health")
def health():
    return {"ok": True, "model": config.MODEL, "offline": not llm.ready(),
            "demo": config.DEMO, "voice": bool(config.ELEVEN_KEY),
            "kb_chunks": len(kb.chunks), "embeddings": kb.embeddings_on}


@app.post("/api/ask")
def api_ask(req: AskRequest):
    """Orchestrated, grounded answer from the right specialist agent."""
    return ask(req)


@app.post("/api/plan")
def api_plan(req: PlanRequest):
    return _llm_call(generators.business_plan, req)


@app.post("/api/speak")
def api_speak(req: voice.SpeakRequest, request: Request):
    """Read-aloud audio for any of the app's languages."""
    if config.ELEVEN_KEY and not voice.saved(req) and security.voice_spent(request):
        raise HTTPException(429, security.TOO_MANY)  # clips already paid for are always served
    try:
        return Response(voice.speak(req), media_type="audio/mpeg")
    except voice.VoiceUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


@app.post("/api/hear")
async def api_hear(request: Request, lang: Lang = "en"):
    """What was said in a recording, for browsers that cannot turn speech into text. The recording is not kept."""
    try:
        text = await run_in_threadpool(voice.hear, await request.body(), request.headers.get("content-type", ""), lang)
    except voice.VoiceUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    return {"text": text}


@app.post("/api/interview")
def api_interview(req: interview.InterviewRequest):
    """The next question from the mock interviewer. Saves nothing."""
    return _llm_call(interview.next_question, req)


@app.post("/api/interview/review")
def api_interview_review(req: interview.InterviewRequest):
    if not req.turns:
        raise HTTPException(422, "Answer at least one question first.")
    return _llm_call(interview.review, req)


@app.post("/api/action")
def api_action(req: actions.ActionRequest):
    """A request made in chat, turned into fields to preview. Saves nothing."""
    return _llm_call(actions.read_action, req)


@app.post("/api/pressure-test")
def api_pressure(req: FounderContext):
    return _llm_call(generators.pressure_review, req)


@app.post("/api/roadmap")
def api_roadmap(req: FounderContext):
    return _llm_call(generators.roadmap, req)


@app.post("/api/mentor-brief")
def api_brief(req: BriefRequest):
    return _llm_call(generators.mentor_brief, req)


@app.post("/api/economics")
def api_economics(req: FounderContext):
    return economics(req.numbers)


@app.post("/api/schemes")
def api_schemes(req: FounderContext):
    return match_schemes(req.profile, req.done)


@app.post("/api/match")
def api_match(req: MatchRequest):
    return rank_investors(req.profile) if req.kind == "investor" else rank_people(req.profile, req.kind)


@app.post("/api/admin/reload-kb")
def api_reload(saathi_session: str | None = Cookie(None)):
    """Re-read kb.json and kb_extra.jsonl after running the ingest script. Admins only."""
    community.admin(saathi_session)
    kb.reload()
    return {"kb_chunks": len(kb.chunks)}


# Frontend last, so /api routes win.
if config.FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")
