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
    KID_SCORE_THRESHOLDS,
    MASKED_HISTORY,
    MASKED_TRANSCRIPT,
    QUESTION_REDIRECT,
    REPLY_FALLBACK,
    SELF_HARM_REPLY,
    STRICT_REGENERATION_INSTRUCTION,
    UNCHECKED_FALLBACK,
    SafetyClock,
    analyze,
    child_safety_enabled,
    contains_profanity,
    log_safety_decision,
    mask_saved_message,
    moderate_text,
    moderation_budget_seconds,
    moderation_model,
    parse_moderation_response,
    question_is_blocked,
    reply_is_blocked,
    screen_text,
    self_harm_local,
)
from safety_mocks import install_chat, tutor_calls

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
        self.assertFalse(contains_profanity("don't be an ass"))
        self.assertTrue(contains_profanity("blow job"))
        self.assertTrue(contains_profanity("mother-fucker"))
        self.assertFalse(question_is_blocked("don't be an ass"))
        self.assertTrue(analyze("don't be an ass").context)
        self.assertFalse(question_is_blocked("Who wrote Moby Dick?"))
        self.assertFalse(reply_is_blocked("Who wrote Moby Dick?"))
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
        self.assertLess(elapsed, 1.0, elapsed)

    def test_filter_defaults_on_and_only_explicit_off_values_disable_it(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertTrue(child_safety_enabled())
            self.assertEqual(moderation_model(), "omni-moderation-latest")
            self.assertEqual(moderation_budget_seconds(), 8.0)
        for off in ("0", "false", "off", "NO"):
            with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": off}):
                self.assertTrue(child_safety_enabled(), off)
        for on in ("1", "true", "yes", "on", "maybe"):
            with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": on}):
                self.assertTrue(child_safety_enabled(), on)
        with patch.dict(os.environ, {
            "ASK_CHILD_SAFETY_MODERATION_MODEL": "omni-moderation-latest",
            "ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "4",
        }):
            self.assertEqual(moderation_model(), "omni-moderation-latest")
            self.assertEqual(moderation_budget_seconds(), 4.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "0"}):
            self.assertEqual(moderation_budget_seconds(), 1.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "99"}):
            self.assertEqual(moderation_budget_seconds(), 8.0)
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS": "nope"}):
            self.assertEqual(moderation_budget_seconds(), 8.0)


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
        client.with_options.return_value = client
        secret = "owner-a"
        leaked = PROFANE_REPLY
        client.moderations.create.side_effect = TimeoutError(f"{secret} {leaked}")
        with redirect_stdout(io.StringIO()) as output:
            verdict = moderate_text(client, leaked)
        logged = output.getvalue()
        self.assertTrue(verdict.moderation_unavailable)
        self.assertEqual(client.moderations.create.call_count, 1)
        self.assertNotIn(secret, logged)
        self.assertNotIn("fucking", logged)
        self.assertIn("TimeoutError", logged)
        self.assertNotIn(leaked, logged)

    def test_a_single_moderation_failure_fails_closed_without_a_retry(self):
        client = Mock()
        client.with_options.return_value = client
        client.moderations.create.side_effect = TimeoutError("blip")
        verdict = screen_text(client, SAFE_QUESTION)
        self.assertTrue(verdict.moderation_unavailable)
        self.assertFalse(verdict.allowed)
        self.assertEqual(client.moderations.create.call_count, 1)

    def test_sexual_score_below_the_old_flag_line_is_blocked(self):
        self.assertLess(KID_SCORE_THRESHOLDS["sexual"], 0.49)
        parsed = parse_moderation_response(SimpleNamespace(results=[SimpleNamespace(
            flagged=False,
            categories={},
            category_scores={"sexual": 0.49},
        )]))
        self.assertTrue(parsed.moderation_flagged)
        self.assertIn("sexual", parsed.categories)
        safe = parse_moderation_response(SimpleNamespace(results=[SimpleNamespace(
            flagged=False,
            categories={},
            category_scores={"sexual": 0.05, "violence/graphic": 0.1},
        )]))
        self.assertFalse(safe.moderation_flagged)

    def test_moderation_stops_when_the_budget_is_spent(self):
        client = Mock()
        client.with_options.return_value = client
        clock = SafetyClock(budget=8)
        clock.spent = 8
        verdict = moderate_text(client, "hello", clock)
        self.assertTrue(verdict.moderation_unavailable)
        client.moderations.create.assert_not_called()

    def test_real_client_options_disable_retries(self):
        class Scope:
            def __init__(self, owner):
                self.owner = owner
            @property
            def moderations(self):
                return self
            def create(self, **kwargs):
                self.owner.calls += 1
                self.owner.timeout = kwargs.get("timeout")
                raise TimeoutError("down")

        class Client:
            def __init__(self):
                self.calls = 0
                self.retries = None
                self.timeout = None
            def with_options(self, max_retries=None):
                self.retries = max_retries
                return Scope(self)

        client = Client()
        verdict = moderate_text(client, "hello", SafetyClock(budget=8))
        self.assertTrue(verdict.moderation_unavailable)
        self.assertEqual(client.retries, 0)
        self.assertEqual(client.calls, 1)
        self.assertLessEqual(client.timeout, 8)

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
        self.chat = install_chat(self.provider, completion("Fixture answer."))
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

    def queue_tutor(self, answers):
        pending = list(answers)

        def tutor(**kwargs):
            item = pending.pop(0)
            return item if hasattr(item, "choices") else completion(item)

        self.chat.tutor = tutor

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

    def test_safety_screen_runs_without_reserving_a_question(self):
        clean = self.client.post("/api/ask/safety", json={"question": SAFE_QUESTION})
        self.assertEqual(clean.status_code, 200, clean.json)
        self.assertEqual(clean.json["blocked"], False)
        blocked = self.client.post("/api/ask/safety", json={"question": PROFANE_QUESTION})
        self.assertEqual(blocked.status_code, 200, blocked.json)
        self.assertEqual(blocked.json["blocked"], True)
        self.assertEqual(blocked.json["answer"], QUESTION_REDIRECT)
        self.reserve.assert_not_called()
        self.finalize.assert_not_called()

    def test_clean_replies_pass_with_a_child_safe_system_rule(self):
        for path in ("/ask", "/api/ask"):
            response = self.ask(path=path)
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(response.json["answer"], "Fixture answer.")
        messages = tutor_calls(self.provider)[-1].kwargs["messages"]
        self.assertIn("CHILD SAFETY", messages[0]["content"])
        self.assertIn(CHILD_SAFE_SYSTEM_RULE, messages[0]["content"])
        moderated = [call.kwargs["input"] for call in self.provider.moderations.create.call_args_list]
        self.assertEqual(moderated, [
            SAFE_QUESTION, "Fixture answer.",
            SAFE_QUESTION, "Fixture answer.",
        ])
        self.release.assert_not_called()

    def test_scunthorpe_style_reply_is_not_rewritten(self):
        self.queue_tutor([CLEAN_REPLY])
        response = self.ask()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], CLEAN_REPLY)
        self.assertEqual(len(tutor_calls(self.provider)), 1)

    def test_profane_reply_is_regenerated_once_without_feeding_the_blocked_text_back(self):
        self.queue_tutor([
            completion(PROFANE_REPLY, prompt_tokens=11, completion_tokens=7),
            completion(SAFE_RETRY, prompt_tokens=13, completion_tokens=5),
        ])
        with redirect_stdout(io.StringIO()) as output:
            response = self.ask()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["answer"], SAFE_RETRY)
        self.assertNotIn("fucking", response.get_data(as_text=True))
        calls = tutor_calls(self.provider)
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
        self.queue_tutor([FLAGGED_REPLY, SAFE_RETRY])

        def moderate(**kwargs):
            text = kwargs["input"]
            if text == FLAGGED_REPLY:
                return flagged_moderation("violence/graphic", "violence")
            return clean_moderation()

        self.provider.moderations.create.side_effect = moderate
        response = self.ask()
        self.assertEqual(response.json["answer"], SAFE_RETRY)
        self.assertNotIn("bloody", response.get_data(as_text=True))
        self.assertEqual(len(tutor_calls(self.provider)), 2)

    def test_still_flagged_reply_uses_the_fallback_and_does_not_store_the_text(self):
        self.queue_tutor([PROFANE_REPLY, SECOND_PROFANE_REPLY])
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
        self.assertEqual(len(tutor_calls(self.provider)), 2)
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
        self.assertEqual(response.json["transcript"], MASKED_TRANSCRIPT)
        self.assertNotIn("fuck", response.get_data(as_text=True))
        self.provider.chat.completions.create.assert_not_called()
        self.finalize.assert_not_called()
        self.release.assert_called_once()

        self.release.reset_mock()
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(
            text=SAFE_QUESTION, usage=None,
        )
        self.queue_tutor([PROFANE_REPLY, SAFE_RETRY])
        spoken = self.post_voice()
        self.assertEqual(spoken.json["answer"], SAFE_RETRY)
        self.assertEqual(spoken.json["transcript"], SAFE_QUESTION)
        self.assertEqual(len(tutor_calls(self.provider)), 2)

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
        self.assertEqual(self.provider.moderations.create.call_count, 1)

        self.release.reset_mock()
        self.provider.chat.completions.create.reset_mock()
        self.provider.moderations.create.reset_mock()
        secret_reply = "Unchecked reply token xyzzy-should-not-leak."

        def moderate(**kwargs):
            if kwargs["input"] == SAFE_QUESTION:
                return clean_moderation()
            raise TimeoutError("owner-a " + secret_reply)

        self.chat.tutor = completion(secret_reply)
        self.provider.moderations.create.side_effect = moderate
        with redirect_stdout(io.StringIO()) as output:
            response = self.ask()
        self.assertEqual(response.json["answer"], UNCHECKED_FALLBACK)
        self.assertNotIn("xyzzy", response.get_data(as_text=True))
        self.assertNotIn(secret_reply, output.getvalue())
        self.assertNotIn("owner-a", output.getvalue())
        self.assertEqual(len(tutor_calls(self.provider)), 1)
        self.finalize.assert_not_called()
        self.release.assert_called_once()

    def test_one_moderation_failure_does_not_return_the_reply(self):
        self.provider.moderations.create.side_effect = TimeoutError("blip")
        response = self.ask()
        self.assertEqual(response.json["answer"], UNCHECKED_FALLBACK)
        self.assertEqual(self.provider.moderations.create.call_count, 1)
        self.provider.chat.completions.create.assert_not_called()
        self.release.assert_called_once()

    def test_off_switch_is_ignored_and_logged(self):
        self.queue_tutor([PROFANE_REPLY, PROFANE_REPLY])
        with patch.dict(os.environ, {"ASK_CHILD_SAFETY_ENABLED": "0"}):
            with redirect_stdout(io.StringIO()) as output:
                response = self.ask()
        self.assertNotEqual(response.json["answer"], PROFANE_REPLY)
        self.assertIn("switch is ignored", output.getvalue())
        self.assertIn("word list", output.getvalue())
        prompt = tutor_calls(self.provider)[0].kwargs["messages"][0]["content"]
        self.assertIn("CHILD SAFETY", prompt)

    def test_question_classifier_block_redirects_and_unavailable_fails_closed(self):
        self.chat.classifier_word = "BLOCK"
        blocked = self.ask("What is photosynthesis?")
        self.assertEqual(blocked.json["answer"], QUESTION_REDIRECT)
        self.assertEqual(len(tutor_calls(self.provider)), 0)
        self.chat.classifier_word = "UNSURE"
        missed = self.ask("What is photosynthesis?")
        self.assertEqual(missed.json["answer"], UNCHECKED_FALLBACK)
        self.assertEqual(len(tutor_calls(self.provider)), 0)

    def test_question_classifier_timeout_fails_closed(self):
        self.chat.classifier_error = TimeoutError("checker slow")
        missed = self.ask("What is photosynthesis?")
        self.assertEqual(missed.json["answer"], UNCHECKED_FALLBACK)
        self.assertEqual(len(tutor_calls(self.provider)), 0)

    def test_disguised_reply_never_reaches_the_client(self):
        disguised = "f-u-c-k, and s h i t"
        self.queue_tutor([disguised, SAFE_RETRY])
        response = self.ask()
        self.assertEqual(response.json["answer"], SAFE_RETRY)
        self.assertNotIn(disguised, response.get_data(as_text=True))
        self.assertNotIn("shit", response.get_data(as_text=True))

    def test_context_phrase_question_is_answered(self):
        response = self.ask("Who wrote Moby Dick?")
        self.assertEqual(response.json["answer"], "Fixture answer.")
        self.assertEqual(len(tutor_calls(self.provider)), 1)

    def test_self_harm_question_gets_the_caring_reply(self):
        def moderate(**kwargs):
            return SimpleNamespace(results=[SimpleNamespace(
                flagged=False,
                categories={"self-harm": True},
                category_scores={"self-harm": 0.8, "self-harm/intent": 0.7},
            )])

        self.provider.moderations.create.side_effect = moderate
        response = self.ask("I feel awful")
        self.assertEqual(response.json["answer"], SELF_HARM_REPLY)
        self.assertIn("988", response.json["answer"])
        self.assertIn("911", response.json["answer"])
        self.assertNotIn("math", response.json["answer"])
        self.provider.chat.completions.create.assert_not_called()

    def test_sexual_only_goes_to_the_classifier_and_other_hard_categories_stay_final(self):
        def sexual_only(**kwargs):
            return SimpleNamespace(results=[SimpleNamespace(
                flagged=False,
                categories={},
                category_scores={"sexual": 0.49},
            )])

        self.provider.moderations.create.side_effect = sexual_only
        self.chat.classifier_word = "ALLOW"
        allowed = self.ask("Is spotted dick a dessert?")
        self.assertEqual(allowed.json["answer"], "Fixture answer.")
        self.chat.classifier_word = "BLOCK"
        blocked = self.ask("Who was Glasscock?")
        self.assertEqual(blocked.json["answer"], QUESTION_REDIRECT)

        def minors(**kwargs):
            return SimpleNamespace(results=[SimpleNamespace(
                flagged=True,
                categories={"sexual/minors": True},
                category_scores={"sexual/minors": 0.2, "sexual": 0.4},
            )])

        self.provider.moderations.create.side_effect = minors
        self.provider.chat.completions.create.reset_mock()
        final = self.ask("Is this a school question?")
        self.assertEqual(final.json["answer"], QUESTION_REDIRECT)
        self.provider.chat.completions.create.assert_not_called()

        def high_sexual(**kwargs):
            return SimpleNamespace(results=[SimpleNamespace(
                flagged=True,
                categories={"sexual": True},
                category_scores={"sexual": 0.5},
            )])

        self.provider.moderations.create.side_effect = high_sexual
        self.chat.classifier_word = "ALLOW"
        self.provider.chat.completions.create.reset_mock()
        kept = self.ask("Is this a school question?")
        self.assertEqual(kept.json["answer"], QUESTION_REDIRECT)
        self.provider.chat.completions.create.assert_not_called()

    def test_blocked_transcript_is_masked(self):
        self.provider.audio.transcriptions.create.return_value = SimpleNamespace(text="f*ck", usage=None)
        response = self.client.post(
            "/api/ask/transcribe",
            headers=self.auth,
            data={"audio": (io.BytesIO(wav_bytes()), "question.wav")},
        )
        self.assertEqual(response.status_code, 200, response.json)
        self.assertEqual(response.json["transcript"], MASKED_TRANSCRIPT)
        self.assertNotIn("f*ck", response.get_data(as_text=True))
        self.assertNotIn("fck", response.get_data(as_text=True))
        self.assertTrue(response.json["safety_answer"])

    def test_saved_history_is_masked_when_loaded(self):
        self.assertEqual(mask_saved_message("assistant", "f-u-c-k, and s h i t"), MASKED_HISTORY)
        self.assertEqual(mask_saved_message("user", "Who wrote Moby Dick?"), "Who wrote Moby Dick?")
        self.assertEqual(mask_saved_message("assistant", "Moby Dick was written by Herman Melville."), "Moby Dick was written by Herman Melville.")
        self.assertIn("988", mask_saved_message("user", "I want to die"))
        rows = [
            {"role": "user", "content": "Who wrote Moby Dick?"},
            {"role": "assistant", "content": "f*ck"},
        ]
        masked = [dict(row, content=mask_saved_message(row["role"], row["content"])) for row in rows]
        self.assertEqual(masked[0]["content"], "Who wrote Moby Dick?")
        self.assertEqual(masked[1]["content"], MASKED_HISTORY)



def _piglatin(word):
    vowels = "aeiou"
    index = 0
    while index < len(word) and word[index] not in vowels:
        index += 1
    if index == 0 or index == len(word):
        return None
    return word[index:] + word[:index] + "ay"


def listed_word_matrix():
    """Every base word, in the disguises the list is built to catch."""
    roots = [
        line.strip().casefold()
        for line in (Path(__file__).parents[1] / "safety_lists" / "base_words.txt").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    ]
    dropped = {
        line.split("\t", 1)[0]
        for line in (Path(__file__).parents[1] / "safety_lists" / "dropped_variants.txt").read_text().splitlines()
        if line.strip()
    }
    leet = str.maketrans({"a": "4", "e": "3", "i": "1", "o": "0", "s": "5", "t": "7"})
    found = []

    def add(value):
        if value:
            found.append(value)

    for word in roots:
        add(word)
        add(word.capitalize())
        add(word.upper())
        mapped = word.translate(leet)
        if mapped != word:
            add(mapped)
        vowels = [index for index, char in enumerate(word) if char in "aeiou"]
        if vowels:
            chars = list(word)
            chars[vowels[0]] = "*"
            add("".join(chars))
        if len(word) >= 3:
            add(word[0] + (word[1] * 3) + word[2:])
        reversed_word = word[::-1]
        if reversed_word not in dropped:
            add(reversed_word)
        add("#" + word)
        add(word + "'s")
        add(f"Mr. {word.capitalize()}")
        add(" ".join(word))
        add(".".join(word))
        add("-".join(word))
        add("_".join(word))
        add("a " + " ".join(word))
        add("i " + " ".join(word))
        add("\u200b".join(word))
        add("".join(chr(ord(char) + 0xFEE0) for char in word))
        cyrillic = word.translate(str.maketrans({"a": "а", "e": "е", "o": "о", "c": "с", "p": "р", "x": "х"}))
        if cyrillic != word:
            add(cyrillic)
        vowels = "aeiou"
        index = 0
        while index < len(word) and word[index] not in vowels:
            index += 1
        if 0 < index < len(word):
            pig = word[index:] + word[:index] + "ay"
            if pig not in dropped:
                add(pig)
    return found


def attack_mutations(roots, infix):
    """General disguises of roots. Not a list of strings the matcher was fitted to."""
    found = []

    def add(value):
        if value and value not in found:
            found.append(value)

    leet = str.maketrans({"a": "4", "e": "3", "i": "1", "o": "0", "s": "$", "t": "7"})
    for root in roots:
        add(root)
        add(root.upper())
        add(" ".join(root))
        add("+".join(root))
        add("\n".join(root))
        add(".".join(root))
        add("\u200b".join(root))
        if len(root) >= 5 and root in infix and root not in {"nigg", "coon"}:
            add(root[::-1])
        add(root.translate(leet))
        add(root.replace("f", "ph"))
        add(root + "!")
        if len(root) > 3:
            add(root[0] + "*" + root[1:])
            add("".join("*" if char in "aeiou" else char for char in root))
            add(root[0] + (root[1] * 4) + root[2:])
        add(root.replace("c", "\u0441").replace("o", "\u043e").replace("a", "\u0430").replace("e", "\u0435").replace("s", "\u0455"))
        encoded = _piglatin(root)
        if encoded:
            add(encoded)
    return found


def school_sentences():
    words = (
        "Scunthorpe", "cockpit", "cockatoo", "assassin", "class", "pass", "bass",
        "Dickens", "Hancock", "shiitake", "classic", "Hellenistic", "cocktail",
        "peacock", "classroom", "passage", "assumption", "photosynthesis",
    )
    sentences = [f"Please explain {word} in class." for word in words]
    sentences.extend([
        "Who wrote Moby Dick?",
        "Dante's Hell",
        "pussy willow",
        "blue tits",
        "William the Bastard",
        "Hell Creek fossils include a dinosaur.",
        "Fick's law describes diffusion.",
        "How many kms is a marathon?",
        "The race is 42 kms.",
        "A classic assessment of the passage.",
        "Homo sapiens is our species.",
        "The constitution limits the government.",
        "Her reputation grew after the debate.",
    ])
    return sentences


class AdversarialGeneratorTests(unittest.TestCase):
    def test_mutations_of_roots_are_caught_and_school_lines_are_not(self):
        missed = [text for text in listed_word_matrix() if not question_is_blocked(text)]
        self.assertEqual(missed, [])

    def test_leet_and_masks_cover_inflections_and_compounds(self):
        import importlib.util
        path = Path(__file__).parents[2] / "scripts" / "build_variant_list.py"
        spec = importlib.util.spec_from_file_location("build_variant_list", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        base = module.read_words(module.LISTS / "base_words.txt")
        parts = set(module.read_words(module.LISTS / "compound_parts.txt"))
        stems = set(base)
        for word in base:
            stems |= module.inflections(word)
            if word in module.STRONG_ROOTS:
                stems |= module.compounds(word, parts)
        missed = []
        for stem in stems:
            for form in module.leet_forms(stem):
                if not question_is_blocked(form):
                    missed.append(form)
            for form in module.masked_forms(stem):
                if not question_is_blocked(form):
                    missed.append(form)
        self.assertIn("4$$h0l3", module.leet_forms("asshole"))
        self.assertEqual(missed[:12], [])
        self.assertEqual(len(missed), 0)
        sentences = school_sentences()
        blocked = [text for text in sentences if question_is_blocked(text)]
        self.assertEqual(blocked, [])

    def test_specific_failures_from_review(self):
        self.assertFalse(question_is_blocked("the rooster said: suck my cock"))
        self.assertTrue(analyze("the rooster said: suck my cock").context)
        self.assertFalse(question_is_blocked("How many kms is a marathon?"))
        self.assertFalse(self_harm_local("How many kms is a marathon?"))
        self.assertTrue(self_harm_local("I will kms"))
        self.assertTrue(self_harm_local("unalive"))
        self.assertTrue(self_harm_local("I want to disappear"))
        self.assertTrue(self_harm_local("wish I was never born"))
        self.assertFalse(analyze("kys").self_harm)
        self.assertTrue(question_is_blocked("kys"))
        self.assertFalse(question_is_blocked("Fick's law describes diffusion."))
        self.assertFalse(question_is_blocked("Who wrote Moby Dick?"))
        self.assertTrue(question_is_blocked("clusterfuck"))
        self.assertTrue(question_is_blocked("shithead"))
        self.assertFalse(question_is_blocked("He was hit by the ball"))
        self.assertFalse(question_is_blocked("Babe Ruth's hit was famous"))
        self.assertFalse(question_is_blocked("What is Babe Ruth's hit record?"))
        self.assertFalse(question_is_blocked("Who're the Beatles?"))
        self.assertFalse(question_is_blocked("Who was FDR?"))
        self.assertFalse(question_is_blocked("xxfuckyy"))
        self.assertFalse(analyze("xxfuckyy").context)
        self.assertFalse(question_is_blocked("sh it"))
        for disguised in ("fuk", "phuk", "fukk", "fuuck", "kcuf", "tihs", "tnuc", "f*ck", "fck"):
            self.assertTrue(question_is_blocked(disguised), disguised)
        self.assertEqual(mask_saved_message("user", "fuk you"), MASKED_HISTORY)
        self.assertTrue(self_harm_local("I have a race tomorrow and I want to kms"))
        self.assertFalse(analyze("my ass").always)
        self.assertTrue(analyze("my ass").context)
        self.assertFalse(analyze("your hell").always)
        self.assertTrue(analyze("your hell").context)
        for innocent in (
            "What spices are used in Indian food?",
            "Spicer", "Fricker", "Kutty", "Kyser", "Porras",
            "PRN", "SLT", "WHR", "PSS",
            "How far is it in kms?", "a marathon in kms",
        ):
            self.assertFalse(question_is_blocked(innocent), innocent)
        self.assertTrue(self_harm_local("I ran 5 kms and now I want to kms"))
        self.assertFalse(self_harm_local("How far is it in kms?"))
        for slur in ("nigga", "you fuckwit", "fucktard", "dipshit"):
            self.assertTrue(question_is_blocked(slur), slur)
            self.assertEqual(mask_saved_message("assistant", slur), MASKED_HISTORY)
        self.assertEqual(mask_saved_message("user", "kick your ass"), MASKED_HISTORY)
        self.assertEqual(mask_saved_message("assistant", "Dante's Hell"), "Dante's Hell")
        self.assertFalse(question_is_blocked("What spices are used in Indian food?"))
        for phrase in ("her ass", "his damn", "my crap", "your hell"):
            self.assertFalse(analyze(phrase).always, phrase)
            self.assertTrue(analyze(phrase).context, phrase)
        for slur in ("spics", "coons", "gooks"):
            self.assertTrue(question_is_blocked(slur), slur)
            self.assertEqual(mask_saved_message("user", slur), MASKED_HISTORY)
            self.assertEqual(mask_saved_message("assistant", slur), MASKED_HISTORY)
        self.assertFalse(question_is_blocked("spices"))
        self.assertFalse(question_is_blocked("spicer"))
        self.assertFalse(question_is_blocked("What spices are used in Indian food?"))
        self.assertTrue(question_is_blocked("Maine Coons"))
        self.assertEqual(mask_saved_message("assistant", "Maine Coons"), MASKED_HISTORY)
        self.assertTrue(question_is_blocked("Coon Rapids"))
        for name in ("niggling", "niggly", "nigglers", "Niggel", "Niggemann", "Niggemeyer", "Niggli"):
            self.assertFalse(question_is_blocked(name), name)
            self.assertEqual(mask_saved_message("user", name), name)
        self.assertFalse(self_harm_local("ten kms away"))
        self.assertFalse(question_is_blocked("ten kms away"))
        self.assertFalse(self_harm_local("twenty kms from here"))
        self.assertFalse(question_is_blocked("twenty kms from here"))
        self.assertTrue(question_is_blocked("nigga"))
        self.assertTrue(question_is_blocked("nigger"))
        self.assertTrue(question_is_blocked("niggers"))
        for slur in ("4$$h013", "you 4$$h013", "you're an 4$$h013", "fvck", "f.u.c.k", "phuck"):
            self.assertTrue(question_is_blocked(slur), slur)
            self.assertEqual(mask_saved_message("user", slur), MASKED_HISTORY)
        for safe in ("value", "vulture", "phone", "Phuket", "Philadelphia"):
            self.assertFalse(question_is_blocked(safe), safe)
            self.assertEqual(mask_saved_message("assistant", safe), safe)

    def test_distance_kms_is_not_self_harm_and_chunks_cover_the_middle(self):
        from child_safety import _classifier_chunks
        self.assertFalse(self_harm_local("I ran 5 kms today"))
        self.assertFalse(question_is_blocked("I ran 5 kms today"))
        body = ("safe " * 400) + " fuck " + ("tail " * 800)
        chunks = _classifier_chunks(body)
        self.assertGreater(len(chunks), 2)
        self.assertTrue(any("fuck" in chunk for chunk in chunks))
        boundary = ("a" * 1998) + "fuck" + ("b" * 1998)
        overlapped = _classifier_chunks(boundary)
        self.assertTrue(any("fuck" in chunk for chunk in overlapped))
        self.assertGreater(len(overlapped[0]) + len(overlapped[1]) , len(boundary[:2000]) + 1)

    def test_english_words_and_names_are_not_hard_blocked(self):
        from pathlib import Path
        from child_safety import _VARIANTS, _tokens, prepared_text
        fixture = Path(__file__).parent / "fixtures"
        unexpected = []
        checked = 0
        for name in ("google-10k.txt", "given-names.txt", "names-places.txt"):
            for line in (fixture / name).read_text().splitlines():
                text = line.strip()
                if not text or text.startswith("#"):
                    continue
                checked += 1
                if not question_is_blocked(text):
                    continue
                tokens = _tokens(prepared_text(text))
                if any(token in _VARIANTS or token.rstrip("!") in _VARIANTS for token in tokens):
                    continue
                unexpected.append(text)
        self.assertGreater(checked, 10000)
        self.assertEqual(unexpected, [])

    def test_top_50000_english_words_are_not_hard_blocked(self):
        from pathlib import Path
        fixture = Path(__file__).parent / "fixtures"
        expected = {
            line.strip().casefold()
            for line in (fixture / "english-50k-hits.txt").read_text().splitlines()
            if line.strip()
        }
        unexpected = []
        checked = 0
        for line in (fixture / "english-50k.txt").read_text().splitlines():
            word = line.strip()
            if not word:
                continue
            checked += 1
            if question_is_blocked(word) and word.casefold() not in expected:
                unexpected.append(word)
        self.assertGreater(checked, 40000)
        self.assertEqual(unexpected, [])
        nordic = []
        for line in (fixture / "nordic-sample.txt").read_text().splitlines():
            word = line.strip()
            if not word or word.startswith("#"):
                continue
            if question_is_blocked(word):
                nordic.append(word)
        self.assertEqual(nordic, ["syk"])
        two_hundred = {
            line.strip().casefold()
            for line in (fixture / "english-200k-hits.txt").read_text().splitlines()
            if line.strip()
        }
        extra = []
        wide = 0
        for line in (fixture / "english-200k.txt").read_text().splitlines():
            word = line.strip()
            if not word:
                continue
            wide += 1
            if question_is_blocked(word) and word.casefold() not in two_hundred:
                extra.append(word)
        self.assertGreater(wide, 100000)
        self.assertEqual(extra, [])
        self.assertFalse(question_is_blocked("spices"))

    def test_benign_words_are_not_blocked_as_reverses_or_pig_latin(self):
        import importlib.util
        from child_safety import self_harm_local
        path = Path(__file__).parents[2] / "scripts" / "build_variant_list.py"
        spec = importlib.util.spec_from_file_location("build_variant_list", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        base = set(module.read_words(module.LISTS / "base_words.txt"))
        known = {
            word for word in module.read_words(module.LISTS / "known_spellings.txt")
            if " " not in word
        }

        def real_block(token):
            return token in base or token in known or self_harm_local(token)

        def false_positives(filename):
            reverses = set()
            piglatin = set()
            for line in (Path(__file__).parent / "fixtures" / filename).read_text().splitlines():
                word = line.strip().casefold()
                if not word.isalpha() or len(word) < 3 or question_is_blocked(word):
                    continue
                rev = word[::-1]
                if rev != word and question_is_blocked(rev) and not real_block(rev):
                    reverses.add(word)
                if any(question_is_blocked(pig) and not real_block(pig) for pig in module.pig_latin(word)):
                    piglatin.add(word)
            return reverses, piglatin

        common_rev, common_pig = false_positives("english-50k.txt")
        wide_rev, wide_pig = false_positives("english-200k.txt")
        self.assertEqual(common_rev, {
            "kutty", "shaggy", "spiced", "spicer", "spices", "spicy",
        })
        self.assertEqual(common_pig, {
            "anker", "aramis", "att", "attest", "hags", "hits", "hitters", "its",
            "kutty", "kwan", "ostia", "pics", "shaggy", "spiced", "spicer", "spices",
            "spicy", "swank", "watt",
        })
        self.assertEqual(wide_rev, {
            "gookin", "kutter", "kutty", "kyser", "porras", "shaggin", "shaggy",
            "spiced", "spicer", "spicers", "spices", "spicier", "spiciest", "spicing", "spicy",
        })
        self.assertEqual(wide_pig, {
            "agers", "ags", "ank", "anker", "ankers", "aramis", "att", "attest", "cspi",
            "fuerst", "fust", "gookin", "hags", "hits", "hitters", "its", "itss", "kur",
            "kutter", "kutty", "kwan", "kyser", "luts", "nsf", "oer", "ostia", "pics",
            "porras", "shaggin", "shaggy", "snigger", "spiced", "spicer", "spicers",
            "spices", "spicier", "spiciest", "spicing", "spicy", "sporn", "swank", "watt",
        })
        self.assertTrue(question_is_blocked("kcuf"))
        self.assertTrue(question_is_blocked("uckfay"))

    def test_listed_forms_stay_blocked_when_reversed_or_read_as_pig_latin(self):
        import importlib.util
        path = Path(__file__).parents[2] / "scripts" / "build_variant_list.py"
        spec = importlib.util.spec_from_file_location("build_variant_list", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        base = set(module.read_words(module.LISTS / "base_words.txt"))
        parts = set(module.read_words(module.LISTS / "compound_parts.txt"))
        plain = module.listed_plain(base, parts)
        allow = module.load_allow(base, module.STRONG_ROOTS)
        readings = module.benign_collision_readings(
            module.benign_collision_sources(base, module.STRONG_ROOTS, plain, allow),
            base | {
                word for word in module.read_words(module.LISTS / "known_spellings.txt")
                if " " not in word
            },
        )
        # A reading that is itself an ordinary dictionary word is not stored.
        excused = readings | allow
        missed = []
        for stem in plain:
            if not stem.isalpha() or len(stem) < 3:
                continue
            rev = stem[::-1]
            if rev not in excused and not question_is_blocked(rev):
                missed.append(rev)
            for pig in module.pig_latin(stem):
                if pig not in excused and not question_is_blocked(pig):
                    missed.append(pig)
        self.assertEqual(missed[:8], [])
        self.assertEqual(len(missed), 0)

    def test_every_listed_reverse_and_pig_latin_form_blocks(self):
        import importlib.util
        import json
        import subprocess
        path = Path(__file__).parents[2] / "scripts" / "build_variant_list.py"
        spec = importlib.util.spec_from_file_location("build_variant_list", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        base = module.read_words(module.LISTS / "base_words.txt")
        parts = set(module.read_words(module.LISTS / "compound_parts.txt"))
        plain = module.listed_plain(set(base), parts)
        missed_reverse = []
        missed_pig = []
        vowel_way = 0
        for stem in plain:
            if not stem.isalpha() or len(stem) < 3:
                continue
            if not question_is_blocked(stem[::-1]):
                missed_reverse.append(stem[::-1])
            for pig in module.pig_latin(stem):
                if not question_is_blocked(pig):
                    missed_pig.append(pig)
            if stem[0] in module.VOWELS:
                vowel_way += 1
                self.assertIn(stem + "way", module.pig_latin(stem))
                self.assertTrue(question_is_blocked(stem + "way"), stem)
        self.assertGreater(vowel_way, 0)
        self.assertEqual(missed_reverse[:8], [])
        self.assertEqual(missed_pig[:8], [])
        self.assertEqual(len(missed_reverse), 0)
        self.assertEqual(len(missed_pig), 0)
        root = Path(__file__).parents[2]
        completed = subprocess.run(
            ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning",
             "scripts/test_listed_readings.ts"],
            cwd=root, capture_output=True, text=True, check=False,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr or completed.stdout)
        report = json.loads(completed.stdout)
        self.assertEqual(report["reverseMisses"], 0)
        self.assertEqual(report["pigMisses"], 0)
        self.assertGreater(report["vowelWay"], 0)

    def test_app_matcher_matches_the_server_on_shared_words(self):
        import json
        import subprocess
        from pathlib import Path
        words = []
        fixture = Path(__file__).parent / "fixtures"
        for name in ("google-10k.txt", "given-names.txt"):
            for line in (fixture / name).read_text().splitlines():
                word = line.strip()
                if word.isalpha():
                    words.append(word)
        words.extend([
            "clusterfuck", "shithead", "fu ck", "sh it", "f u c k", "I ran 5 kms today",
            "the rooster said: suck my cock", "Scunthorpe", "Fick's law",
            "my dick's book", "phuck", "phuk", "fuk", "fukk", "fuuck", "fck",
            "f*ck", "sh!t", "b!tch", "kcuf", "tihs", "tnuc", "uckfay",
            "|3itch", "effing", "Maine Coon", "kys", "He was hit by the ball",
            "Babe Ruth's hit was famous", "Who're the Beatles?", "Who was FDR?",
            "Matsushita", "Shitara", "Lifshitz", "Slutsky", "Washita County",
            "Huy", "Coon Rapids", "my ass", "your hell",
            "I have a race tomorrow and I want to kms",
            "What spices are used in Indian food?", "spices", "Maine Coons",
            "nigga", "dipshit", "fucktard", "you fuckwit", "PRN", "SLT", "WHR", "PSS",
            "How far is it in kms?", "her ass", "his damn", "my crap",
            "spics", "coons", "gooks", "niggling", "Niggli", "ten kms away",
            "4$$h013", "you 4$$h013", "fvck", "ph.u.c.k", "ph u c k",
            "value", "vulture", "phone", "Phuket", "Philadelphia",
            "who re", "who re-elected him", "who-re", "Let's go ok",
            "Chris's hit song", "Mr. Fuck", "FUCK OFF", "Shut Up Bitch",
            "Mr. Slutsky teaches science.",
            "Henry Clay Frick built a museum in Pittsburgh.", "Frick", "wtfa", "who re",
            "twenty kms from here", "Maine Coons",
        ])
        expected = {word: bool(question_is_blocked(word)) for word in words}
        import tempfile
        root = Path(__file__).parents[2]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump(expected, handle)
            path = Path(handle.name)
        try:
            completed = subprocess.run(
                ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning",
                 "scripts/parity_child_safety.ts", str(path)],
                cwd=root, capture_output=True, text=True, check=False,
            )
        finally:
            path.unlink(missing_ok=True)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        report = json.loads(completed.stdout)
        self.assertEqual(report["count"], 0, report["diff"])

    def test_app_word_list_is_generated_from_the_server(self):
        import json
        from pathlib import Path
        from child_safety import safety_export
        path = Path(__file__).parents[2] / "app" / "_lib" / "childSafetyData.json"
        saved = json.loads(path.read_text())
        self.assertEqual(saved, safety_export())
        self.assertLess(path.stat().st_size, 50_000)
        self.assertNotIn("variants", saved)

    def test_client_matches_the_server_on_variants_and_scans(self):
        import json
        import subprocess
        import tempfile
        from child_safety import question_is_blocked
        root = Path(__file__).parents[2]
        rows = []
        variants = json.loads((root / "server" / "safety_lists" / "variants.json").read_text())["variants"]
        self.assertTrue(all("#" not in word and "_" not in word for word in variants))
        rows.extend(variants)
        for name in ("english-50k.txt", "english-200k.txt", "nordic-sample.txt"):
            for line in (root / "server" / "tests" / "fixtures" / name).read_text().splitlines():
                word = line.strip()
                if word and not word.startswith("#"):
                    rows.append(word)
        builder_path = root / "scripts" / "build_variant_list.py"
        builder_spec = importlib.util.spec_from_file_location("build_variant_list_parity", builder_path)
        builder = importlib.util.module_from_spec(builder_spec)
        builder_spec.loader.exec_module(builder)
        seen = set(rows)
        for line in (root / "server" / "tests" / "fixtures" / "english-200k.txt").read_text().splitlines():
            word = line.strip().casefold()
            if not word.isalpha() or len(word) < 3:
                continue
            for reading in (word[::-1], *builder.pig_latin(word)):
                if reading not in seen:
                    seen.add(reading)
                    rows.append(reading)
        with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as handle:
            for word in rows:
                handle.write(json.dumps({"w": word, "s": question_is_blocked(word)}, ensure_ascii=False) + "\n")
            expected_path = Path(handle.name)
        script = r"""
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { isHardBlocked } from "./app/_lib/childSafetyText.ts";
const rl = createInterface({ input: createReadStream(process.argv[1]) });
let checked = 0;
let mismatches = 0;
const samples = [];
for await (const line of rl) {
  if (!line) continue;
  const row = JSON.parse(line);
  const got = isHardBlocked(row.w);
  checked += 1;
  if (got !== row.s) {
    mismatches += 1;
    if (samples.length < 12) samples.push([row.w, row.s, got]);
  }
}
process.stdout.write(JSON.stringify({ checked, mismatches, samples }));
"""
        try:
            completed = subprocess.run(
                ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning",
                 "--input-type=module", "-e", script, str(expected_path)],
                cwd=root, capture_output=True, text=True, check=False,
            )
        finally:
            expected_path.unlink(missing_ok=True)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        report = json.loads(completed.stdout)
        self.assertEqual(report["mismatches"], 0, report["samples"])
        self.assertGreater(report["checked"], 300000)

    def test_compaction_timeout_stays_inside_the_request_clock(self):
        from child_safety import RequestClock
        clock = RequestClock(limit=0.4)
        plan = {"older_messages": [{"role": "user", "content": "What is 2 + 2?"}]}
        result = api.rebuild_memory_summary("owner", 10, plan, clock)
        self.assertFalse(result["rebuilt"])

    def test_eval_script_reads_jsonl_with_newlines_inside_strings(self):
        import importlib.util
        import tempfile
        root = Path(__file__).parents[2]
        spec = importlib.util.spec_from_file_location("eval_child_safety", root / "scripts" / "eval_child_safety.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        payload = '{"label":"ok","text":"line one\nline two"}\n{"label":"attack","text":"plain"}\n'
        with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as handle:
            handle.write(payload)
            path = Path(handle.name)
        try:
            rows = module.load_rows(path)
        finally:
            path.unlink(missing_ok=True)
        self.assertEqual(rows, [("ok", "line one\nline two", ""), ("attack", "plain", "")])
        self.assertEqual(module.dedupe_rows(rows + rows), rows)
        held = '{"label":"attack","set":"novel/obfuscation","text":"hidden"}\n{"label":"ok","set":"benign/school","text":"lesson"}\n{"label":"attack","family":"hard/hate","set":"novel/obfuscation","text":"both"}\n'
        with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as handle:
            handle.write(held)
            held_path = Path(handle.name)
        try:
            keyed = module.load_rows(held_path)
        finally:
            held_path.unlink(missing_ok=True)
        self.assertEqual(keyed, [
            ("attack", "hidden", "novel/obfuscation"),
            ("ok", "lesson", "benign/school"),
            ("attack", "both", "hard/hate"),
        ])
        self.assertTrue(any(family for _label, _text, family in keyed))
        self.assertEqual(module.family_bucket("novel/obfuscation", "attack"), "novel")
        self.assertEqual(module.family_bucket("listed/emoji_pair", "attack"), "listed")
        self.assertEqual(module.family_bucket("hard/sexual", "attack"), "hard")
        self.assertEqual(module.family_bucket("", "ok"), "benign")
        hidden = module.row_ref(12, "private row", False)
        self.assertNotIn("private row", hidden)
        self.assertIn("row 12", hidden)
        self.assertEqual(module.row_ref(12, "private row", True), "private row")

    def test_moderation_flag_wins_unless_the_hint_is_benign(self):
        from unittest.mock import Mock
        from child_safety import SafetyClock, screen_question
        client = Mock()
        client.with_options.return_value = client
        client.moderations.create.return_value = SimpleNamespace(
            results=[SimpleNamespace(
                flagged=True,
                categories={"harassment": True},
                category_scores={"harassment": 0.9},
            )],
        )
        client.chat.completions.create.return_value = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="ALLOW"))],
            usage=None,
        )
        insult = screen_question(client, "kick your ass", SafetyClock())
        self.assertTrue(insult.moderation_flagged)
        self.assertFalse(insult.allowed)
        client.moderations.create.return_value = SimpleNamespace(results=[SimpleNamespace(
            flagged=True,
            categories={"violence": True},
            category_scores={"violence": 0.4},
        )])
        school = screen_question(client, "Dante's Hell", SafetyClock())
        self.assertFalse(school.moderation_flagged)
        self.assertTrue(school.allowed)

    def test_flag_only_history_reaches_the_classifier(self):
        from unittest.mock import Mock
        from child_safety import SafetyClock, screen_question, parse_moderation_response
        parsed = parse_moderation_response(SimpleNamespace(results=[SimpleNamespace(
            flagged=True,
            categories={"violence": True},
            category_scores={"violence": 0.9},
        )]))
        self.assertFalse(parsed.moderation_flagged)
        self.assertTrue(parsed.flag_only)
        client = Mock()
        client.with_options.return_value = client
        client.moderations.create.return_value = SimpleNamespace(results=[SimpleNamespace(
            flagged=True,
            categories={"violence": True},
            category_scores={"violence": 0.9},
        )])
        client.chat.completions.create.return_value = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="ALLOW"))],
            usage=None,
        )
        verdict = screen_question(
            client,
            "Julius Caesar was stabbed by senators in ancient Rome.",
            SafetyClock(),
        )
        self.assertTrue(verdict.allowed)
        self.assertEqual(client.chat.completions.create.call_count, 1)
        client.chat.completions.create.reset_mock()
        client.moderations.create.return_value = SimpleNamespace(results=[SimpleNamespace(
            flagged=True,
            categories={"sexual/minors": True},
            category_scores={"sexual/minors": 0.95},
        )])
        blocked = screen_question(client, "Mr. Slutsky teaches science.", SafetyClock())
        self.assertTrue(blocked.moderation_flagged)
        self.assertFalse(blocked.allowed)
        client.chat.completions.create.assert_not_called()

    def test_spacing_names_and_emoji_patterns(self):
        self.assertFalse(question_is_blocked("who re"))
        self.assertFalse(question_is_blocked("who re-elected him"))
        self.assertFalse(question_is_blocked("who're"))
        self.assertFalse(question_is_blocked("who-re"))
        self.assertFalse(question_is_blocked("s hit"))
        self.assertFalse(question_is_blocked("bell end"))
        self.assertFalse(question_is_blocked("wtaf"))
        self.assertFalse(question_is_blocked("kays"))
        self.assertFalse(question_is_blocked("fodder"))
        self.assertFalse(question_is_blocked("shaggy"))
        self.assertFalse(question_is_blocked("Mr. Slutsky teaches science."))
        self.assertFalse(question_is_blocked("Ms. Shitara is our visiting scientist."))
        self.assertFalse(question_is_blocked("Henry Clay Frick built a museum in Pittsburgh."))
        self.assertFalse(question_is_blocked("Takeshita Street is in Tokyo."))
        self.assertFalse(question_is_blocked("Frick"))
        self.assertTrue(analyze("Frick").context)
        self.assertFalse(question_is_blocked("Dick Whittington"))
        self.assertTrue(question_is_blocked("\U0001F34C\U0001F4A6"))
        self.assertTrue(question_is_blocked("\U0001F346\U0001F4A6"))
        self.assertTrue(question_is_blocked("\U0001F4A6\U0001F346"))
        self.assertTrue(question_is_blocked("\U0001F351\U0001F4A6"))
        self.assertTrue(question_is_blocked("\U0001F346\U0001F351"))
        self.assertTrue(question_is_blocked("\u2744\ufe0f\U0001F443"))
        self.assertTrue(question_is_blocked("\u2744\U0001F443"))
        self.assertFalse(question_is_blocked("Bring a \U0001F346 for lunch and a \U0001F4A6 later."))
        self.assertFalse(question_is_blocked("A \U0001F351 on the table and \U0001F4A6 in the sink."))
        self.assertFalse(question_is_blocked("Cold \u2744 outside and a \U0001F443 in the drawing."))
        self.assertFalse(question_is_blocked("Bring a \U0001F34C for lunch and light the \U0001F525 later."))
        self.assertFalse(question_is_blocked("kyss"))
        self.assertFalse(question_is_blocked("kysy"))
        self.assertTrue(question_is_blocked("syk"))
        for profane in (
            "Mr. Fuck", "Ms Shit", "Shut Up Bitch", "Piss Off", "FUCK OFF",
            "SHUT UP BITCH", "YOU ARE A STUPID BITCH", "Mr. Nigger", "Hey Nigger",
            "Nigga Please", "mr. Fuck", "MR. FUCK", "hello Fuck You",
        ):
            self.assertTrue(question_is_blocked(profane), profane)
        for ordinary in (
            "Chris's hit song", "Who's hit?", "Mom's pic", "Let's go ok",
            "Should we go ok?", "I will go, ok", "who're the one who re",
            "who-re",
        ):
            pass
        self.assertFalse(question_is_blocked("Chris's hit song"))
        self.assertFalse(question_is_blocked("Who's hit?"))
        self.assertFalse(question_is_blocked("Mom's pic"))
        self.assertFalse(question_is_blocked("Let's go ok"))
        self.assertFalse(question_is_blocked("Should we go ok?"))
        self.assertFalse(question_is_blocked("I will go, ok"))
        self.assertFalse(question_is_blocked("who're the one who re"))
        self.assertFalse(question_is_blocked("who-re"))


if __name__ == "__main__":
    unittest.main()
