"""Isolated transcription route regression checks with synthetic audio only."""
from contextlib import ExitStack, redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from io import BytesIO, StringIO
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from child_safety import SafetyVerdict

spec = spec_from_file_location("nova_test_voice_walkthrough", Path(__file__).parents[1] / "server.py")
api = module_from_spec(spec)
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    spec.loader.exec_module(api)


class VoiceWalkthrough(unittest.TestCase):
    def setUp(self):
        scope = self.enterContext(ExitStack())
        self.client = api.app.test_client()
        self.permit = scope.enter_context(patch.object(api.ask_privacy, "permitted_account", return_value=("account", None)))
        self.provider = scope.enter_context(patch.object(api, "openai_client"))
        self.create = self.provider.with_options.return_value.audio.transcriptions.create
        self.create.return_value = SimpleNamespace(text="  Where is the moon?  ", duration=1)
        self.screen = scope.enter_context(patch.object(api, "screen_question", return_value=SafetyVerdict(False, False, False)))
        self.clock = scope.enter_context(patch.object(api, "RequestClock"))
        self.clock.return_value.remaining.return_value = 25.0
        self.reserve = scope.enter_context(patch.object(api, "reserve_ai_question"))

    def tearDown(self):
        self.reserve.assert_not_called()

    def post(self, contents=b"\x00\x00\x00\x18ftypM4A " + b"0" * 80):
        return self.client.post("/api/ask/transcribe", data={"audio": (BytesIO(contents), "question.m4a")})

    def test_two_transient_failures_then_explicit_retry_succeeds(self):
        self.create.side_effect = [TimeoutError("private detail"), RuntimeError("private detail"), self.create.return_value]
        output = StringIO()
        with redirect_stdout(output):
            for code in ["VOICE_TRANSCRIPT_TIMEOUT", "VOICE_TRANSCRIPT_FAILED"]:
                result = self.post()
                self.assertEqual(result.status_code, 503)
                self.assertEqual(result.json["code"], code)
                self.assertNotIn("private detail", result.text)
        self.assertNotIn("private detail", output.getvalue())
        self.screen.assert_not_called()
        self.assertEqual(self.post().json, {"ok": True, "transcript": "Where is the moon?"})
        self.assertEqual(self.create.call_count, 3)
        self.provider.with_options.assert_called_with(max_retries=0)
        self.assertEqual(self.create.call_args.kwargs["timeout"], 12.0)
        self.assertEqual(self.create.call_args.kwargs["file"][0], "question.m4a")
        self.screen.assert_called_once()

    def test_only_fixed_diagnostics_are_logged_even_if_provider_echoes_input(self):
        for prefix in ("Transcription rejected the upload", "Expected entry at `file`", "Unknown failure"):
            secret = "student words file:///recording.m4a UNIQUE_AUDIO_MARKER"
            self.create.side_effect = RuntimeError(prefix + " " + secret)
            output = StringIO()
            with redirect_stdout(output):
                result = self.post()
            self.assertEqual(result.status_code, 503)
            self.assertIn("[redacted]", output.getvalue())
            self.assertNotIn("Unknown failure", output.getvalue())
            for word in secret.split():
                self.assertNotIn(word, result.text)
                self.assertNotIn(word, output.getvalue())

    def test_privacy_unavailable_before_or_after_reading_upload(self):
        failure = (None, ({"ok": False, "code": "AI_PRIVACY_UNAVAILABLE"}, 503))
        for responses in [[failure], [("account", None), failure]]:
            self.permit.side_effect = responses
            result = self.post()
            self.assertEqual(result.status_code, 503)
            self.assertEqual(result.json["code"], "AI_PRIVACY_UNAVAILABLE")
        self.permit.side_effect = [("account", None), ("other", None)]
        self.assertEqual(self.post().status_code, 403)
        self.create.assert_not_called()

    def test_invalid_audio_or_expired_budget_never_calls_provider(self):
        self.assertEqual(self.post(b"").status_code, 400)
        self.assertEqual(self.post(b"x" * 80).status_code, 415)
        self.clock.return_value.remaining.return_value = 5.0
        self.assertEqual(self.post().json["code"], "VOICE_TRANSCRIPT_TIMEOUT")
        self.create.assert_not_called()

    def test_provider_rejection_or_throttling(self):
        for status, outward, code in [(413, 413, "VOICE_RECORDING_INVALID"), (415, 415, "VOICE_RECORDING_INVALID"),
                                      (429, 503, "VOICE_TRANSCRIPT_BUSY")]:
            e = RuntimeError()
            e.status_code = status
            self.create.side_effect = e
            result = self.post()
            self.assertEqual(result.status_code, outward)
            self.assertEqual(result.json["code"], code)

    def test_empty_and_unscreened_transcripts(self):
        self.create.return_value.text = " "
        self.assertEqual(self.post().status_code, 400)
        self.create.return_value.text = "hidden content"
        self.screen.return_value = SafetyVerdict(False, False, True)
        result = self.post()
        self.assertEqual(result.status_code, 200)
        self.assertNotIn("hidden content", result.text)
        self.assertEqual(result.json["transcript"], api.MASKED_TRANSCRIPT)
        self.assertEqual(result.json["safety_answer"], api.UNCHECKED_FALLBACK)
