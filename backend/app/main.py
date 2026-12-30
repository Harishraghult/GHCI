"""Saathi API. Run from backend/:  uvicorn app.main:app --reload
Serves the frontend at http://localhost:8000 and the API under /api.
"""
import logging

from fastapi import Cookie, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import accounts, community, config, generators, program
from .domain import economics, match_schemes, rank_investors, rank_people
from .knowledge import kb
from .llm import LLMUnavailable
from .models import AskRequest, BriefRequest, FounderContext, MatchRequest, PlanRequest
from .orchestrator import ask

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

app = FastAPI(title="Saathi API", version="1.0",
              description="GenAI co-founder for first-time founders: agents, RAG, schemes and matching.")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:8000", "http://127.0.0.1:8000"],
                   allow_methods=["*"], allow_headers=["*"])
accounts.init()
community.init()
program.init()
app.include_router(accounts.router)
app.include_router(community.router)
app.include_router(program.router)


@app.middleware("http")
async def revalidate_frontend(request, call_next):
    """Make browsers re-check the page, styles and scripts on every load, so edits show up without a hard refresh."""
    response = await call_next(request)
    if not request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-cache"
    return response


def _llm_call(fn, *args):
    try:
        return fn(*args)
    except LLMUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


@app.get("/api/health")
def health():
    return {"ok": True, "model": config.MODEL, "offline": config.OFFLINE,
            "demo": config.DEMO,
            "kb_chunks": len(kb.chunks), "embeddings": kb.embeddings_on}


@app.post("/api/ask")
def api_ask(req: AskRequest):
    """Orchestrated, grounded answer from the right specialist agent."""
    return ask(req)


@app.post("/api/plan")
def api_plan(req: PlanRequest):
    return _llm_call(generators.business_plan, req)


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
