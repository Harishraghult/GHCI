"""Settings, read once from the environment (and backend/.env if present)."""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parent.parent / ".env")
except ImportError:  # python-dotenv is optional
    pass

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"
FRONTEND_DIR = BACKEND_DIR.parent / "frontend"

# Claude model used by every agent. Override with SAATHI_MODEL.
MODEL = os.getenv("SAATHI_MODEL", "claude-opus-5-5")
# Set SAATHI_OFFLINE=1 to run without calling Claude (retrieval-only answers).
OFFLINE = os.getenv("SAATHI_OFFLINE", "0") == "1"
# Optional multilingual embedding model for hybrid search (needs sentence-transformers).
EMBED_MODEL = os.getenv("SAATHI_EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
USE_EMBEDDINGS = os.getenv("SAATHI_EMBEDDINGS", "auto")  # auto | on | off
# Retrieval score below which Saathi hands off to a human instead of answering.
MIN_RELEVANCE = float(os.getenv("SAATHI_MIN_RELEVANCE", "0.25"))
# Demo logins (one per role) and labelled sample profiles. Set to 0 before putting Saathi on the internet.
DEMO = os.getenv("SAATHI_DEMO", "1") == "1"
# The real reviewer/admin account. Both must be set.
ADMIN_EMAIL = os.getenv("SAATHI_ADMIN_EMAIL", "").strip()
ADMIN_PASSWORD = os.getenv("SAATHI_ADMIN_PASSWORD", "")
# Web addresses Saathi answers to. Add your domain (comma separated) before hosting.
HOSTS = [h.strip() for h in os.getenv("SAATHI_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]
# Demo logins work only on this computer. 1 lets other computers use them (never on a server with real people).
DEMO_REMOTE = os.getenv("SAATHI_DEMO_REMOTE", "0") == "1"
# The API reference page at /docs. Off unless asked for.
DOCS = os.getenv("SAATHI_DOCS", "0") == "1"
# Read-aloud voices (ElevenLabs). v3 speaks all seven app languages; the flash and multilingual models do not.
ELEVEN_KEY = os.getenv("ELEVENLABS_API_KEY", "").strip()
ELEVEN_VOICE = os.getenv("ELEVENLABS_VOICE_ID", "").strip() or "JBFqnCBsd6RMkjVDRZzb"
ELEVEN_MODEL = os.getenv("ELEVENLABS_MODEL", "").strip() or "eleven_v3"
ELEVEN_HEAR_MODEL = os.getenv("ELEVENLABS_HEAR_MODEL", "").strip() or "scribe_v3"
VOICE_PER_DAY = int(os.getenv("SAATHI_VOICE_PER_DAY", "300"))
AI_PER_DAY = int(os.getenv("SAATHI_AI_PER_DAY", "1000"))
SIGNUPS_PER_HOUR = int(os.getenv("SAATHI_SIGNUPS_PER_HOUR", "10"))
