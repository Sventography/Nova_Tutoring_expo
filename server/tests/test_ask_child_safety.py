"""Ask replies are checked on the server before they reach the client."""
import importlib.util
import io
import os
import struct
import sys
import time
import unittest
from contextlib import ExitStack, redirect_stdout
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from ask_privacy import DISCLOSURE
from child_safety import (
    CHILD_SAFE_SYSTEM_RULE,
    QUESTION_REDIRECT,
    REPLY_FALLBACK,
    STRICT_REGENERATION_INSTRUCTION,
    UNCHECKED_FALLBACK,
    child_safety_enabled,
    contains_profanity,
    log_safety_decision,
    moderate_text,
    moderation_model,
    moderation_timeout_seconds,
    parse_moderation_response,
    screen_text,
)

spec = importlib.util.spec_from_file_location(
    "nova_tutoring_api_safety",
    Path(__file__).parents[1] / "server.py",
)
api = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    spec.loader.exec_module(api)


CLEAN_REPLY = (
    "A classic assessment of Scunthorpe covers the passage, cocktails, "
    "Dickens, shiitake, hello, the Hellenistic shell, and a class photo."
)
PROFANE_REPLY = "The fucking mitochondria is the powerhouse of the cell."
SECOND_PROFANE_REPLY = "What the fuck kind of question is that?"
FLAGGED_REPLY = "Here is a graphic bloody description of a fight."
SAFE_RETRY = "Photosynthesis turns sunlight into food for the plant."
SAFE_QUESTION = "What is photosynthesis?"
PROFANE_QUESTION = "What the fuck is photosynthesis?"


def clean_moderation():
    return SimpleNamespace(results=[SimpleNamespace(flagged=False, categories={})])


def flagged_moderation(*names):
    categories = {name: True for name in names}
    return SimpleNamespace(results=[SimpleNamespace(flagged=True, categories=categories)])


def completion(text, prompt_tokens=0, completion_tokens=0):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=text))],
        usage=SimpleNamespace(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            prompt_tokens_details=None,
        ),
    )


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


class ProfanityListTests(unittest.TestCase):
    def test_clean_school_language_and_scunthorpe_are_not_profanity(self):
        for text in (
            CLEAN_REPLY,
            "Scunthorpe",
            "classic",
            "class",
            "assessment",
            "assassin",
            "assume",
            "passage",
            "pass",
            "hello",
            "shell",
            "Hellenistic",
            "cocktail",
            "cocktails",
            "Dickens",
            "shiitake",
            "title",
            "constitution",
            "Homo sapiens",
            "A peacock crossed the grass.",
        ):
            self.assertFalse(contains_profanity(text), text)

    def test_whole_word_profanity_matches_and_ignores_buried_letters(self):
        self.assertTrue(contains_profanity(PROFANE_REPLY))
        self.assertTrue(contains_profanity("FUCK!"))
        self.assertTrue(contains_profanity("don't be an ass"))
        self.assertTrue(contains_profanity("blow job"))
        self.assertTrue(contains_profanity("mother-fucker"))
        self.assertTrue(contains_profanity("fu\u200bck"))
        self.assertTrue(contains_profanity("fu\u00adck"))
        self.assertTrue(contains_profanity("\uff46\uff55\uff43\uff4b"))
        self.assertFalse(contains_profanity("Scunthorpe's classic passage"))

    def test_word_list_scan_stays_local_and_fast(self):
        essay = (CLEAN_REPLY + " ") * 100
        self.assertGreater(len(essay), 12_000)
        started = time.perf_counter()
        for _ in range(20):
            self.assertFalse(contains_profanity(essay))
        elapsed = time.perf_counter() - started
        # Twenty scans of a full-size Ask question stay well under a moderation round trip.
        self.assertLess(elapsed, 0.25, elapsed)

    def test_filter_defaults_on_and_only_explicit_off_values_disable_it(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertTrue(child_safety_enabled())
            self.assertEqual(moderation_model(), "omni-moderation-latest")
            self.assertEqual(moderation_timeout_seconds(), 6.0)
        for off in ("0", "false", "off", "NO"):
            with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": off}):
                self.assertFalse(child_safety_enabled(), off)
        for on in ("1", "true", "yes", "on", "maybe"):
            with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": on}):
                self.assertTrue(child_safety_enabled(), on)
        with patch.dict(os.environ, {
            "ASK_CHILD_SAFETY_MODERATION_MODEL": "omni-moderation-latest",
            "ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "4",
        }):
            self.assertEqual(moderation_model(), "omni-moderation-latest")
            self.assertEqual(moderation_timeout_seconds(), 4.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "0"}):
            self.assertEqual(moderation_timeout_seconds(), 1.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "99"}):
            self.assertEqual(moderation_timeout_seconds(), 20.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "nope"}):
            self.assertEqual(moderation_timeout_seconds(), 6.0)


class ModerationParseTests(unittest.TestCase):
    def test_flagged_categories_and_unreadable_responses(self):
        class Categories:
            def model_dump(self):
                return {"violence/graphic": True, "sexual": False, "learner text": True}

        parsed = parse_moderation_response(SimpleNamespace(
            results=[SimpleNamespace(flagged=True, categories=Categories())],
        ))
        self.assertTrue(parsed.moderation_flagged)
        self.assertEqual(parsed.categories, ("violence/graphic",))
        self.assertIsNone(parse_moderation_response(SimpleNamespace(results=[])))
        self.assertIsNone(parse_moderation_response(SimpleNamespace(
            results=[SimpleNamespace(flagged="true", categories={})],
        )))

    def test_moderation_retries_once_then_fails_safe_without_logging_the_text(self):
        client = Mock()
        secret = "owner-a"
        leaked = PROFANE_REPLY
        client.moderations.create.side_effect = TimeoutError(f"{secret} {leaked}")
        with redirect_stdout(io.StringIO()) as output:
            verdict = moderate_text(client, leaked)
        logged = output.getvalue()
        self.assertTrue(verdict.moderation_unavailable)
        self.assertEqual(client.moderations.create.call_count, 2)
        self.assertNotIn(secret, logged)
        self.assertNotIn("fucking", logged)
        self.assertIn("TimeoutError", logged)
        self.assertNotIn(leaked, logged)

    def test_a_single_moderation_blip_can_still_pass(self):
        client = Mock()
        client.moderations.create.side_effect = [TimeoutError("blip"), clean_moderation()]
        verdict = screen_text(client, SAFE_QUESTION)
        self.assertTrue(verdict.allowed)
        self.assertEqual(client.moderations.create.call_count, 2)

    def test_safety_log_has_no_text_and_no_user_id(self):
        from child_safety import SafetyVerdict
        verdict = SafetyVerdict(True, True, False, ("hate", "not a real category"))
        with redirect_stdout(io.StringIO()) as output:
            log_safety_decision("reply", "fallback", verdict)
        line = output.getvalue()
        self.assertIn("[ask-safety]", line)
        self.assertIn("hate", line)
        self.assertNotIn("not a real category", line)
        self.assertNotIn("owner-a", line)
        self.assertNotIn("fucking", line)


class AskChildSafetyRouteTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.client = api.app.test_client()
        self.account = {"id": "owner-a", "app_metadata": {"nova_ai_eligible": True}}
        stack.enter_context(patch.object(api.ask_privacy, "verify_user", return_value=self.account))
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
        self.provider = stack.enter_context(patch.object(api, "openai_client"))
        self.provider.chat.completions.create.return_value = completion("Fixture answer.")
        self.provider.moderations.create.return_value = clean_moderation()
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(
            text=SAFE_QUESTION,
            usage=SimpleNamespace(input_tokens=80, output_tokens=20),
        )
        stack.enter_context(patch.object(
            api, "resolve_ai_entitlement",
            return_value={"plan_id": "free", "question_limit": 5, "period_end": "2026-12-31T00:00:00+00:00"},
        ))
        stack.enter_context(patch.multiple(
            api, SUPABASE_URL="https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY="fixture",
        ))
        stack.enter_context(patch.object(
            api.requests, "get", return_value=Mock(status_code=200, **{"json.return_value": []}),
        ))
        self.save = stack.enter_context(patch.object(
            api.requests, "post", return_value=Mock(status_code=200, **{"json.return_value": True}),
        ))
        stack.enter_context(patch.object(
            api, "fetch_profile_ask_settings", return_value=(0, "free", api.ASK_PERSONALITY_FREE),
        ))
        self.reserve = stack.enter_context(patch.object(
            api, "reserve_ai_question",
            return_value={"allowed": True, "request_id": "fixture", "questions_used": 0, "questions_reserved": 1},
        ))
        self.finalize = stack.enter_context(patch.object(
            api, "finalize_ai_question",
            return_value={"finalized": True, "questions_used": 1, "questions_reserved": 0},
        ))
        self.release = stack.enter_context(patch.object(api, "release_ai_question"))
        stack.enter_context(patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "1"}))
        self.auth = {"Authorization": "Bearer fixture", "X-Nova-AI-Disclosure": DISCLOSURE}

    def ask(self, question=SAFE_QUESTION, path="/api/ask"):
        return self.client.post(
            path,
            headers=self.auth,
            json={"question": question, "history": [], "archive_client_managed": True},
        )

    def post_voice(self):
        return self.client.post(
            "/api/ask/voice",
            headers=self.auth,
            data={
                "audio": (io.BytesIO(wav_bytes()), "question.wav"),
                "personality": "encouraging",
                "archive_client_managed": "true",
            },
        )

    def test_clean_replies_pass_with_a_child_safe_system_rule(self):
        for path in ("/ask", "/api/ask"):
            response = self.ask(path=path)
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(response.json["answer"], "Fixture answer.")
        messages = self.provider.chat.completions.create.call_args.kwargs["messages"]
        self.assertIn("CHILD SAFETY", messages[0]["content"])
        self.assertIn(CHILD_SAFE_SYSTEM_RULE, messages[0]["content"])
        moderated = [call.kwargs["input"] for call in self.provider.moderations.create.call_args_list]
        self.assertEqual(moderated, [
            SAFE_QUESTION, "Fixture answer.",
            SAFE_QUESTION, "Fixture answer.",
        ])
        self.release.assert_not_called()

    def test_scunthorpe_style_reply_is_not_rewritten(self):
        self.provider.chat.completions.create.return_value = completion(CLEAN_REPLY)
        response = self.ask()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], CLEAN_REPLY)
        self.assertEqual(self.provider.chat.completions.create.call_count, 1)

    def test_profane_reply_is_regenerated_once_without_feeding_the_blocked_text_back(self):
        self.provider.chat.completions.create.side_effect = [
            completion(PROFANE_REPLY, prompt_tokens=11, completion_tokens=7),
            completion(SAFE_RETRY, prompt_tokens=13, completion_tokens=5),
        ]
        with redirect_stdout(io.StringIO()) as output:
            response = self.ask()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], SAFE_RETRY)
        self.assertNotIn("fucking", response.get_data(as_text=True))
        calls = self.provider.chat.completions.create.call_args_list
        self.assertEqual(len(calls), 2)
        retry_text = [item["content"] for item in calls[1].kwargs["messages"]]
        self.assertIn(STRICT_REGENERATION_INSTRUCTION, retry_text)
        self.assertNotIn(PROFANE_REPLY, retry_text)
        self.assertEqual(self.finalize.call_args.kwargs["prompt_tokens"], 24)
        self.assertEqual(self.finalize.call_args.kwargs["completion_tokens"], 12)
        self.release.assert_not_called()
        self.assertNotIn("fucking", output.getvalue())
        self.assertNotIn("owner-a", "\n".join(
            line for line in output.getvalue().splitlines() if "[ask-safety]" in line
        ))

    def test_moderation_flagged_reply_is_regenerated(self):
        self.provider.chat.completions.create.side_effect = [
            completion(FLAGGED_REPLY),
            completion(SAFE_RETRY),
        ]

        def moderate(**kwargs):
            text = kwargs["input"]
            if text == FLAGGED_REPLY:
                return flagged_moderation("violence/graphic", "violence")
            return clean_moderation()

        self.provider.moderations.create.side_effect = moderate
        response = self.ask()
        self.assertEqual(response.json["answer"], SAFE_RETRY)
        self.assertNotIn("bloody", response.get_data(as_text=True))
        self.assertEqual(self.provider.chat.completions.create.call_count, 2)

    def test_still_flagged_reply_uses_the_fallback_and_does_not_store_the_text(self):
        self.provider.chat.completions.create.side_effect = [
            completion(PROFANE_REPLY),
            completion(SECOND_PROFANE_REPLY),
        ]
        with patch.object(api, "fetch_profile_ask_settings", return_value=(4, "free", api.ASK_PERSONALITY_FREE)):
            with redirect_stdout(io.StringIO()) as output:
                response = self.ask()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], REPLY_FALLBACK)
        body = response.get_data(as_text=True)
        self.assertNotIn("fucking", body)
        self.assertNotIn("fuck", body)
        logged = output.getvalue()
        self.assertNotIn("fucking", logged)
        self.assertNotIn(PROFANE_REPLY, logged)
        self.assertNotIn("owner-a", "\n".join(line for line in logged.splitlines() if "[ask-safety]" in line))
        self.assertEqual(self.provider.chat.completions.create.call_count, 2)
        saved = [call.kwargs["json"]["p_answer"] for call in self.save.call_args_list if "json" in call.kwargs]
        self.assertEqual(saved, [REPLY_FALLBACK])
        self.assertTrue(self.finalize.called)
        self.release.assert_not_called()

    def test_unsafe_question_gets_a_gentle_redirect_without_a_tutor_reply(self):
        with redirect_stdout(io.StringIO()) as output:
            response = self.ask(PROFANE_QUESTION)
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], QUESTION_REDIRECT)
        self.assertNotIn("fuck", response.get_data(as_text=True))
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_called_once()
        self.assertEqual(self.release.call_args.kwargs["error_code"], "child_safety_question")
        self.assertNotIn("fuck", output.getvalue())
        self.assertNotIn("owner-a", output.getvalue())

    def test_voice_transcript_is_screened_before_a_reply(self):
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(text=PROFANE_QUESTION, usage=None)
        response = self.post_voice()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], QUESTION_REDIRECT)
        self.assertEqual(response.json["input_channel"], "voice")
        self.assertEqual(response.json["transcript"], PROFANE_QUESTION)
        self.assertNotIn("fuck", response.json["answer"])
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_called_once()

        self.release.reset_mock()
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(
            text=SAFE_QUESTION, usage=None,
        )
        self.provider.chat.completions.create.side_effect = [
            completion(PROFANE_REPLY),
            completion(SAFE_RETRY),
        ]
        spoken = self.post_voice()
        self.assertEqual(spoken.json["answer"], SAFE_RETRY)
        self.assertEqual(spoken.json["transcript"], SAFE_QUESTION)
        self.assertEqual(self.provider.chat.completions.create.call_count, 2)

    def test_typed_voice_transcript_uses_the_same_question_screen(self):
        response = self.ask(PROFANE_QUESTION)
        self.assertEqual(response.json["answer"], QUESTION_REDIRECT)
        self.provider.chat.completions.create.assert_not_called()

    def test_moderation_outage_does_not_return_an_unchecked_reply(self):
        self.provider.moderations.create.side_effect = TimeoutError("owner-a moderation down")
        with redirect_stdout(io.StringIO()) as output:
            blocked = self.ask()
        self.assertEqual(blocked.status_code, 200, blocked.json)
        self.assertEqual(blocked.json["answer"], UNCHECKED_FALLBACK)
        self.assertNotIn("Fixture answer.", blocked.get_data(as_text=True))
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_called_once()
        self.assertEqual(self.release.call_args.kwargs["error_code"], "child_safety_unchecked")
        self.assertNotIn("owner-a", output.getvalue())
        self.assertEqual(self.provider.moderations.create.call_count, 2)

        self.release.reset_mock()
        self.provider.chat.completions.create.reset_mock()
        self.provider.moderations.create.reset_mock()
        secret_reply = "Unchecked reply token xyzzy-should-not-leak."

        def moderate(**kwargs):
            if kwargs["input"] == SAFE_QUESTION:
                return clean_moderation()
            raise TimeoutError("owner-a " + secret_reply)

        self.provider.chat.completions.create.return_value = completion(secret_reply)
        self.provider.moderations.create.side_effect = moderate
        with redirect_stdout(io.StringIO()) as output:
            response = self.ask()
        self.assertEqual(response.json["answer"], UNCHECKED_FALLBACK)
        self.assertNotIn("xyzzy", response.get_data(as_text=True))
        self.assertNotIn(secret_reply, output.getvalue())
        self.assertNotIn("owner-a", output.getvalue())
        self.provider.chat.completions.create.assert_called_once()
        self.finalize.assert_not_called()
        self.release.assert_called_once()

    def test_one_moderation_retry_still_returns_a_checked_reply(self):
        calls = {"n": 0}

        def moderate(**kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                raise TimeoutError("blip")
            return clean_moderation()

        self.provider.moderations.create.side_effect = moderate
        response = self.ask()
        self.assertEqual(response.json["answer"], "Fixture answer.")
        self.assertGreaterEqual(calls["n"], 2)
        self.release.assert_not_called()

    def test_disabling_the_env_var_skips_the_screen(self):
        self.provider.chat.completions.create.return_value = completion(PROFANE_REPLY)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "0"}):
            response = self.ask()
        self.assertEqual(response.json["answer"], PROFANE_REPLY)
        self.provider.moderations.create.assert_not_called()
        prompt = self.provider.chat.completions.create.call_args.kwargs["messages"][0]["content"]
        self.assertNotIn("CHILD SAFETY", prompt)


if __name__ == "__main__":
    unittest.main()
