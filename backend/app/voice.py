"""Read-aloud in every app language, through ElevenLabs. The key stays on the server.

Each clip is saved, so the same sentence is paid for once. Without a key the browser's own voice is used.
"""
import hashlib
import logging

import httpx
from pydantic import BaseModel, Field

from . import config
from .models import SAFE, Lang

log = logging.getLogger("saathi.voice")
URL = "https://api.elevenlabs.io/v1/text-to-speech/{}"
CACHE = config.DATA_DIR / "tts"
KEEP = 500  # most clips kept on disk


class VoiceUnavailable(RuntimeError):
    pass


class SpeakRequest(BaseModel):
    model_config = SAFE
    text: str = Field(min_length=1, max_length=1500)
    lang: Lang = "en"


def speak(req: SpeakRequest) -> bytes:
    """MP3 audio of the text."""
    if not config.ELEVEN_KEY:
        raise VoiceUnavailable("No voice service is set up.")
    name = hashlib.sha256(f"{config.ELEVEN_MODEL}|{config.ELEVEN_VOICE}|{req.lang}|{req.text}".encode()).hexdigest()
    saved = CACHE / f"{name}.mp3"
    if saved.exists():
        return saved.read_bytes()
    try:
        r = httpx.post(URL.format(config.ELEVEN_VOICE), params={"output_format": "mp3_44100_64"},
                       headers={"xi-api-key": config.ELEVEN_KEY},
                       json={"text": req.text, "model_id": config.ELEVEN_MODEL, "language_code": req.lang}, timeout=45)
    except httpx.HTTPError as e:
        log.warning("ElevenLabs unreachable: %s", type(e).__name__)
        raise VoiceUnavailable("Cannot reach the voice service.") from e
    if r.status_code != 200 or not r.content:
        # the reply explains a bad key, voice or quota; the request headers are never logged
        log.warning("ElevenLabs error %s: %s", r.status_code, r.text[:300])
        raise VoiceUnavailable(f"Voice service error ({r.status_code}).")
    CACHE.mkdir(parents=True, exist_ok=True)
    saved.write_bytes(r.content)
    for old in sorted(CACHE.glob("*.mp3"), key=lambda p: p.stat().st_mtime)[:-KEEP]:
        old.unlink(missing_ok=True)
    return r.content
