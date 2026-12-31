"""Saathi API. Run from backend/:  uvicorn app.main:app --reload
Serves the frontend at http://localhost:8000 and the API under /api.
"""
import logging

from fastapi import Cookie, FastAPI, HTTPException, Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles

from . import accounts, actions, community, config, generators, program, security, voice
from .domain import economics, match_schemes, rank_investors, rank_people
from .knowledge import kb
from .llm import LLMUnavailable
from .models import AskRequest, BriefRequest, FounderContext, MatchRequest, PlanRequest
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
    return {"ok": True, "model": config.MODEL, "offline": config.OFFLINE,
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
def api_speak(req: voice.SpeakRequest):
    """Read-aloud audio for any of the app's languages."""
    try:
        return Response(voice.speak(req), media_type="audio/mpeg")
    except voice.VoiceUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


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
