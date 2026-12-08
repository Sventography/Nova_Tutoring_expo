"""Voice questions for Ask Nova.

A spoken question is still one Ask question. Transcription is an extra
OpenAI charge on that same usage event. Reading the answer aloud uses the
device speech synthesizer, which has no provider cost.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any

MAX_VOICE_BYTES = 1_500_000
# About 16 kbps. Used only when the provider omits duration and token usage,
# so a missing meter cannot record a zero transcription cost.
_CONSERVATIVE_BYTES_PER_SECOND = 2_000

# Published OpenAI rates for gpt-4o-mini-transcribe. Override with env vars
# when pricing changes. See OPENAI_TRANSCRIBE_* in the pull request notes.
_DEFAULT_TRANSCRIBE_MODEL = "gpt-4o-mini-transcribe"
_DEFAULT_INPUT_COST_PER_1M = 1.25
_DEFAULT_OUTPUT_COST_PER_1M = 5.0
_DEFAULT_COST_PER_MINUTE = 0.003

_AUDIO_SIGNATURES = (
    ("audio/wav", lambda payload: payload.startswith(b"RIFF") and payload[8:12] == b"WAVE"),
    ("audio/m4a", lambda payload: len(payload) >= 12 and payload[4:8] == b"ftyp"),
    ("audio/webm", lambda payload: payload.startswith(b"\x1aE\xdf\xa3")),
    ("audio/ogg", lambda payload: payload.startswith(b"OggS")),
    ("audio/x-caf", lambda payload: payload.startswith(b"caff")),
    (
        "audio/mpeg",
        lambda payload: payload.startswith(b"ID3")
        or (len(payload) > 2 and payload[0] == 0xFF and (payload[1] & 0xE0) == 0xE0),
    ),
)

_EXTENSIONS = {
    "audio/wav": "wav",
    "audio/m4a": "m4a",
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/x-caf": "caf",
    "audio/mpeg": "mp3",
}


@dataclass(frozen=True)
class VoiceUpload:
    payload: bytes
    content_type: str
    filename: str
    personality: str | None
    archive_client_managed: bool


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not str(raw).strip():
        return default
    try:
        return max(0.0, float(raw))
    except (TypeError, ValueError):
        return default


def transcribe_model() -> str:
    return (os.getenv("OPENAI_TRANSCRIBE_MODEL") or _DEFAULT_TRANSCRIBE_MODEL).strip() or _DEFAULT_TRANSCRIBE_MODEL


def detect_audio_type(payload: bytes) -> str | None:
    for content_type, matches in _AUDIO_SIGNATURES:
        if matches(payload):
            return content_type
    return None


def parse_voice_upload(req: Any) -> tuple[VoiceUpload | None, tuple[dict[str, Any], int] | None]:
    """Validate a multipart recording before any provider call or quota reserve."""
    if req.content_length is not None and req.content_length > MAX_VOICE_BYTES + 64_000:
        return None, ({"ok": False, "error": "Voice recording is too long."}, 413)

    audio = req.files.get("audio") if req.files else None
    if audio is None:
        return None, ({"ok": False, "error": "Missing voice recording."}, 400)

    payload = audio.read(MAX_VOICE_BYTES + 1)
    if not isinstance(payload, (bytes, bytearray)):
        return None, ({"ok": False, "error": "Missing voice recording."}, 400)
    payload = bytes(payload)
    if len(payload) > MAX_VOICE_BYTES:
        return None, ({"ok": False, "error": "Voice recording is too long."}, 413)
    if len(payload) < 44:
        return None, ({"ok": False, "error": "Voice recording was empty."}, 400)

    content_type = detect_audio_type(payload)
    if content_type is None:
        return None, ({"ok": False, "error": "That recording format is not supported."}, 415)

    personality = req.form.get("personality") if req.form else None
    if personality is not None and (not isinstance(personality, str) or len(personality) > 80):
        return None, ({"ok": False, "error": "Invalid tutoring style."}, 400)

    archive_raw = req.form.get("archive_client_managed") if req.form else None
    archive_managed = str(archive_raw or "").strip().lower() in {"1", "true", "yes"}

    return VoiceUpload(
        payload=payload,
        content_type=content_type,
        filename=f"question.{_EXTENSIONS[content_type]}",
        personality=personality if personality else None,
        archive_client_managed=archive_managed,
    ), None


def _usage_number(usage: Any, *names: str) -> float | None:
    for name in names:
        value = usage.get(name) if isinstance(usage, dict) else getattr(usage, name, None)
        if value is None:
            continue
        try:
            return float(value)
        except (TypeError, ValueError):
            continue
    return None


def transcription_cost_usd(result: Any, audio_bytes: int) -> float:
    """Dollar cost of one transcription, using provider usage when it is present.

    Token prices win when the provider returns them, because that is how
    gpt-4o-mini-transcribe is billed. Duration is the published per-minute
    estimate. If neither is present, assume a low bitrate so the snapshot
    cannot drop the charge to zero.
    """
    usage = getattr(result, "usage", None)
    if usage is None and isinstance(result, dict):
        usage = result.get("usage")

    seconds = None
    if usage is not None:
        input_tokens = _usage_number(usage, "input_tokens", "prompt_tokens")
        output_tokens = _usage_number(usage, "output_tokens", "completion_tokens")
        if input_tokens is not None or output_tokens is not None:
            input_rate = _env_float("OPENAI_TRANSCRIBE_INPUT_COST_PER_1M", _DEFAULT_INPUT_COST_PER_1M)
            output_rate = _env_float("OPENAI_TRANSCRIBE_OUTPUT_COST_PER_1M", _DEFAULT_OUTPUT_COST_PER_1M)
            cost = ((input_tokens or 0.0) * input_rate + (output_tokens or 0.0) * output_rate) / 1_000_000
            return round(max(0.0, cost), 8)
        seconds = _usage_number(usage, "seconds", "duration")

    if seconds is None:
        seconds = _usage_number(result, "duration", "seconds")

    per_minute = _env_float("OPENAI_TRANSCRIBE_COST_PER_MINUTE", _DEFAULT_COST_PER_MINUTE)
    if seconds is None:
        seconds = max(1.0, int(audio_bytes) / _CONSERVATIVE_BYTES_PER_SECOND)
    return round(max(0.0, seconds) / 60.0 * per_minute, 8)


def spoken_reply_provider_cost_usd() -> float:
    """Reading an answer aloud is done on the device, so the provider cost is zero."""
    return 0.0


def ask_turn_cost_usd(chat_cost_usd: float, transcription_cost: float) -> float:
    total = max(0.0, float(chat_cost_usd)) + max(0.0, float(transcription_cost)) + spoken_reply_provider_cost_usd()
    return round(total, 8)


def transcript_text(result: Any) -> str:
    if isinstance(result, dict):
        text = result.get("text")
    else:
        text = getattr(result, "text", None)
    return str(text or "").strip()


def transcribe_question_audio(client: Any, upload: VoiceUpload) -> tuple[str, float]:
    buffer = _NamedBytes(upload.payload, upload.filename)
    result = client.audio.transcriptions.create(
        model=transcribe_model(),
        file=buffer,
    )
    return transcript_text(result), transcription_cost_usd(result, len(upload.payload))


class _NamedBytes:
    """OpenAI picks the audio format from the file name."""

    def __init__(self, payload: bytes, name: str):
        self._payload = payload
        self.name = name
        self._offset = 0

    def read(self, size: int = -1) -> bytes:
        if size is None or size < 0:
            size = len(self._payload) - self._offset
        chunk = self._payload[self._offset:self._offset + size]
        self._offset += len(chunk)
        return chunk
