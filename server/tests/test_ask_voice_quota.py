"""Voice Ask uses the same quota reservation as typed Ask, before transcription."""
import importlib.util
import io
import os
import struct
import sys
import unittest
from contextlib import ExitStack, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from ask_privacy import DISCLOSURE
from safety_mocks import install_chat, tutor_calls
from ask_voice import ask_turn_cost_usd, transcription_cost_usd

spec = importlib.util.spec_from_file_location("nova_tutoring_api_voice", Path(__file__).parents[1] / "server.py")
api = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    spec.loader.exec_module(api)


def wav_bytes() -> bytes:
    pcm = b"\x00\x01" * 400
    return b"".join((
        b"RIFF",
        struct.pack("<I", 36 + len(pcm)),
        b"WAVE",
        b"fmt ",
        struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16),
        b"data",
        struct.pack("<I", len(pcm)),
        pcm,
    ))


class VoiceQuotaTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.client = api.app.test_client()
        self.account = {"id": "owner-a", "app_metadata": {"nova_ai_eligible": True}}
        self.verify = stack.enter_context(patch.object(api.ask_privacy, "verify_user", return_value=self.account))
        self.db = stack.enter_context(patch("ask_privacy.requests"))
        self.db.RequestException = OSError
        stack.enter_context(patch("requests.sessions.Session.request", side_effect=AssertionError("external I/O")))
        self.rows = {"owner-a": DISCLOSURE}
        self.revision = "fixture-revision"

        def read(url, headers, params, timeout):
            owner = params["user_id"].removeprefix("eq.")
            rows = [{"disclosure_version": self.rows[owner], "memory_revision": self.revision}] if owner in self.rows else []
            return Mock(**{"json.return_value": rows, "raise_for_status.return_value": None})

        self.db.get.side_effect = read
        self.db.post.side_effect = lambda *args, **kwargs: Mock()
        self.db.delete.side_effect = lambda *args, **kwargs: Mock()
        self.provider = stack.enter_context(patch.object(api, "openai_client"))
        completion = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="Fixture answer."))],
            usage=None,
        )
        install_chat(self.provider, completion)
        self.provider.moderations.create.return_value = SimpleNamespace(
            results=[SimpleNamespace(flagged=False, categories={})]
        )
        stack.enter_context(patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "1"}))
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(
            text="What is photosynthesis?",
            usage=SimpleNamespace(input_tokens=80, output_tokens=20),
        )
        self.plan = stack.enter_context(patch.object(
            api, "resolve_ai_entitlement",
            return_value={"plan_id": "free", "question_limit": 5, "period_end": "2026-12-31T00:00:00+00:00"},
        ))
        stack.enter_context(patch.multiple(api, SUPABASE_URL="https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY="fixture"))
        stack.enter_context(patch.object(api.requests, "get", return_value=Mock(status_code=200, **{"json.return_value": []})))
        stack.enter_context(patch.object(api.requests, "post", return_value=Mock(status_code=200, **{"json.return_value": True})))
        stack.enter_context(patch.object(api, "fetch_profile_ask_settings", return_value=(0, "free", api.ASK_PERSONALITY_FREE)))
        self.reserve = stack.enter_context(patch.object(
            api, "reserve_ai_question",
            return_value={"allowed": True, "request_id": "fixture", "questions_used": 0, "questions_reserved": 1},
        ))
        self.finalize = stack.enter_context(patch.object(
            api, "finalize_ai_question",
            return_value={"finalized": True, "questions_used": 1, "questions_reserved": 0},
        ))
        self.release = stack.enter_context(patch.object(api, "release_ai_question"))
        self.auth = {"Authorization": "Bearer fixture", "X-Nova-AI-Disclosure": DISCLOSURE}
        self.text_body = {"question": "Synthetic study question", "history": [], "archive_client_managed": True}

    def post_voice(self, headers=None, payload=None):
        return self.client.post(
            "/api/ask/voice",
            headers=self.auth if headers is None else headers,
            data={
                "audio": (io.BytesIO(payload if payload is not None else wav_bytes()), "question.wav"),
                "personality": "encouraging",
                "archive_client_managed": "true",
            },
        )

    def test_transcription_cost_uses_token_price_then_duration_then_a_conservative_estimate(self):
        self.assertEqual(
            transcription_cost_usd(SimpleNamespace(usage=SimpleNamespace(input_tokens=1_000_000, output_tokens=0)), 100),
            1.25,
        )
        self.assertEqual(
            transcription_cost_usd(SimpleNamespace(usage=SimpleNamespace(seconds=30)), 100),
            0.0015,
        )
        # 4_000 bytes at the 2_000 bytes/sec floor is 2 seconds, billed at $0.003/min.
        self.assertEqual(transcription_cost_usd(SimpleNamespace(usage=None), 4_000), round(2 / 60 * 0.003, 8))
        self.assertEqual(ask_turn_cost_usd(0.25, 0.0015), 0.2515)

    def test_monthly_limit_rejects_voice_before_transcription_with_the_typed_payload(self):
        self.reserve.return_value = {"allowed": False, "questions_used": 5, "questions_reserved": 0}
        typed = self.client.post("/api/ask", headers=self.auth, json=self.text_body)
        voice = self.post_voice()
        self.assertEqual(typed.status_code, 429, typed.json)
        self.assertEqual(voice.status_code, 429, voice.json)
        for field in (
            "code", "error", "ai_plan_id", "ai_question_limit",
            "ai_questions_used", "ai_questions_reserved", "ai_questions_remaining",
        ):
            self.assertEqual(voice.json[field], typed.json[field], field)
        self.assertEqual(voice.json["code"], "AI_MONTHLY_LIMIT_REACHED")
        self.assertEqual(voice.json["ai_questions_remaining"], 0)
        self.provider.audio.transcriptions.create.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()

    def test_missing_consent_and_ineligible_accounts_never_reach_speech_or_quota(self):
        self.rows.clear()
        self.assertEqual(self.post_voice().status_code, 403)
        self.assertEqual(self.post_voice(headers={"Authorization": "Bearer fixture"}).status_code, 403)
        self.account["app_metadata"] = {}
        self.rows["owner-a"] = DISCLOSURE
        denied = self.post_voice()
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.json["code"], "AI_INELIGIBLE")
        self.reserve.assert_not_called()
        self.provider.audio.transcriptions.create.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()

    def test_consent_withdrawn_during_reserve_releases_without_transcription(self):
        def reserved(**kwargs):
            self.rows.clear()
            return {"allowed": True, "request_id": "fixture"}
        self.reserve.side_effect = reserved
        response = self.post_voice()
        self.assertEqual(response.status_code, 403, response.json)
        self.assertEqual(response.json["code"], "AI_CONSENT_REQUIRED")
        self.release.assert_called_once()
        self.provider.audio.transcriptions.create.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()

    def test_successful_voice_question_reserves_once_and_adds_transcription_cost(self):
        response = self.post_voice()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], "Fixture answer.")
        self.assertEqual(response.json["transcript"], "What is photosynthesis?")
        self.assertEqual(response.json["input_channel"], "voice")
        self.assertEqual(response.json["ai_questions_used"], 1)
        self.reserve.assert_called_once()
        self.provider.audio.transcriptions.create.assert_called_once()
        messages = tutor_calls(self.provider)[-1].kwargs["messages"]
        self.assertEqual(messages[-1], {"role": "user", "content": "What is photosynthesis?"})
        # 80 input tokens at $1.25/1M plus 20 output tokens at $5/1M. Chat usage is empty.
        self.assertEqual(self.finalize.call_args.kwargs["cost_usd_snapshot"], round((80 * 1.25 + 20 * 5) / 1_000_000, 8))
        self.release.assert_not_called()

    def test_empty_transcript_releases_the_same_reservation(self):
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(text="  ", usage=None)
        response = self.post_voice()
        self.assertEqual(response.status_code, 400, response.json)
        self.release.assert_called_once()
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()

    def test_transcription_failure_logs_the_message_without_audio_or_secrets(self):
        secret = "sk-fixture-redacted-key"
        marker = b"UNIQUE_AUDIO_MARKER_should_not_be_logged"
        self.provider.audio.transcriptions.create.side_effect = RuntimeError(
            "Expected entry at `file` to be bytes, an io.IOBase instance, PathLike or a tuple "
            f"but received <class '_NamedBytes'> instead. Incorrect API key provided: {secret}"
        )
        with redirect_stdout(io.StringIO()) as output:
            response = self.post_voice(payload=wav_bytes() + marker)
        logged = output.getvalue()
        self.assertEqual(response.status_code, 503, response.json)
        self.assertEqual(response.json["code"], "AI_SERVICE_UNAVAILABLE")
        self.assertNotIn("Expected entry", response.get_data(as_text=True))
        self.assertNotIn(secret, response.get_data(as_text=True))
        self.assertIn("Expected entry at `file`", logged)
        self.assertIn("[redacted]", logged)
        self.assertNotIn(secret, logged)
        self.assertNotIn(marker.decode(), logged)
        self.assertNotIn("Bearer", logged)
        self.release.assert_called_once()
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()

    def test_provider_message_redacts_jwts_and_short_underscore_keys(self):
        jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJmaXh0dXJlIn0.signature"
        tokens = [
            jwt,
            "sk_live_short",
            "sk_test_short",
            "rk_live_short",
            "whsec_short",
            "sb_secret_short",
            "sb_publishable_short",
            "re_" + "a" * 8,
            "AIza" + "b" * 8,
            "sk-proj-fixtureKey0123456789abcdef",
        ]
        ordinary = "task-abcdefghijklmnop stayed in the log"
        kept = "re_try module.re_compile RE_ENTER aiza AIzaShort"
        redacted = api._provider_error_message(
            RuntimeError(ordinary + " " + kept + " " + " ".join(tokens))
        )
        self.assertIn(ordinary, redacted)
        self.assertIn("re_try", redacted)
        self.assertIn("module.re_compile", redacted)
        self.assertIn("RE_ENTER", redacted)
        self.assertIn("aiza", redacted)
        self.assertIn("AIzaShort", redacted)
        self.assertIn("[redacted]", redacted)
        for token in tokens:
            self.assertNotIn(token, redacted)
        self.assertNotIn("eyJhbGci", redacted)

    def post_transcribe(self, payload=None):
        return self.client.post(
            "/api/ask/transcribe",
            headers=self.auth,
            data={
                "audio": (io.BytesIO(payload if payload is not None else wav_bytes()), "question.wav"),
            },
        )

    def test_transcribe_returns_words_without_charging_a_question(self):
        response = self.post_transcribe()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["transcript"], "What is photosynthesis?")
        self.assertNotIn("answer", response.json)
        self.provider.audio.transcriptions.create.assert_called_once()
        for call in self.provider.chat.completions.create.call_args_list:
            self.assertIn("ALLOW or BLOCK", call.kwargs["messages"][0]["content"])
        self.reserve.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_not_called()

    def test_failed_transcription_charges_nothing(self):
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(text="  ", usage=None)
        empty = self.post_transcribe()
        self.assertEqual(empty.status_code, 400, empty.json)
        self.assertEqual(empty.json["code"], "VOICE_TRANSCRIPT_FAILED")
        self.provider.audio.transcriptions.create.side_effect = RuntimeError("provider down")
        failed = self.post_transcribe()
        self.assertEqual(failed.status_code, 503, failed.json)
        self.assertEqual(failed.json["code"], "VOICE_TRANSCRIPT_FAILED")
        self.reserve.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()

    def test_transcribe_failure_logs_redacted_provider_message(self):
        project_key = "sk-proj-fixtureKey0123456789abcdef"
        classic_key = "sk-fixture-classic-key-0123456789"
        bearer = "fixture.header.payload+plus/slash="
        long_key = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789+/AbCdEfGh=="
        marker = b"UNIQUE_AUDIO_MARKER_should_not_be_logged"
        self.provider.audio.transcriptions.create.side_effect = RuntimeError(
            "Transcription rejected the upload before a network call. "
            f"Incorrect API key provided: {project_key} and {classic_key}. "
            f"Authorization: Bearer {bearer}. "
            f"upstream key {long_key}"
        )
        with redirect_stdout(io.StringIO()) as output:
            response = self.post_transcribe(payload=wav_bytes() + marker)
        logged = output.getvalue()
        body = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 503, response.json)
        self.assertEqual(response.json["code"], "VOICE_TRANSCRIPT_FAILED")
        self.assertNotIn("Transcription rejected", body)
        for secret in (project_key, classic_key, bearer, long_key):
            self.assertNotIn(secret, body)
            self.assertNotIn(secret, logged)
        self.assertIn("transcription failed", logged)
        self.assertIn("RuntimeError", logged)
        self.assertIn("Transcription rejected the upload", logged)
        self.assertIn("[redacted]", logged)
        self.assertNotIn("Bearer " + bearer, logged)
        self.assertNotIn(marker.decode(), logged)
        self.reserve.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_not_called()
        self.provider.chat.completions.create.assert_not_called()

    def test_unsupported_or_oversized_audio_does_not_reserve(self):
        rejected = self.post_voice(payload=b"not-audio-content-padding-xxxxxxxxxxxx-more-bytes")
        self.assertEqual(rejected.status_code, 415, rejected.json)
        huge = wav_bytes() + b"\x00" * (1_500_001)
        oversized = self.post_voice(payload=huge)
        self.assertEqual(oversized.status_code, 413, oversized.json)
        self.reserve.assert_not_called()
        self.provider.audio.transcriptions.create.assert_not_called()


if __name__ == "__main__":
    unittest.main()
