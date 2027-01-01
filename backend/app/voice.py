"""Read-aloud and listening in every app language, through ElevenLabs. The key stays on the server.

Each clip is saved, so the same sentence is paid for once. Without a key the browser's own voice is used.
Recordings sent to be written down are passed on and never saved or logged here.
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
HEAR_URL = "https://api.elevenlabs.io/v1/speech-to-text"
HEAR_TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav"}
KEEP = 2000  # most clips kept on disk


class VoiceUnavailable(RuntimeError):
    pass


class SpeakRequest(BaseModel):
    model_config = SAFE
    text: str = Field(min_length=1, max_length=1500)
    lang: Lang = "en"


def _clip(req: SpeakRequest):
    name = hashlib.sha256(f"{config.ELEVEN_MODEL}|{config.ELEVEN_VOICE}|{req.lang}|{req.text}".encode()).hexdigest()
    return CACHE / f"{name}.mp3"


def saved(req: SpeakRequest) -> bool:
    return _clip(req).exists()


def speak(req: SpeakRequest) -> bytes:
    """MP3 audio of the text."""
    if not config.ELEVEN_KEY:
        raise VoiceUnavailable("No voice service is set up.")
    clip = _clip(req)
    if clip.exists():
        return clip.read_bytes()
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
    clip.write_bytes(r.content)
    for old in sorted(CACHE.glob("*.mp3"), key=lambda p: p.stat().st_mtime)[:-KEEP]:
        old.unlink(missing_ok=True)
    return r.content


def hear(audio: bytes, kind: str, lang: str) -> str:
    """The words spoken in a short recording."""
    if not config.ELEVEN_KEY:
        raise VoiceUnavailable("No voice service is set up.")
    kind = kind.split(";")[0].strip().lower()
    if kind not in HEAR_TYPES:
        raise VoiceUnavailable("That recording cannot be read.")
    if len(audio) < 1000:  # a tap with no speech
        return ""
    try:
        r = httpx.post(HEAR_URL, headers={"xi-api-key": config.ELEVEN_KEY}, files={"file": (f"speech.{HEAR_TYPES[kind]}", audio, kind)},
                       data={"model_id": config.ELEVEN_HEAR_MODEL, "language_code": lang, "tag_audio_events": "false"}, timeout=60)
    except httpx.HTTPError as e:
        log.warning("ElevenLabs unreachable: %s", type(e).__name__)
        raise VoiceUnavailable("Cannot reach the voice service.") from e
    if r.status_code != 200:
        log.warning("ElevenLabs error %s: %s", r.status_code, r.text[:300])
        raise VoiceUnavailable(f"Voice service error ({r.status_code}).")
    return str(r.json().get("text") or "").strip()[:2000]
