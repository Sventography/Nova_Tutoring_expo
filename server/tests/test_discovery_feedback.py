"""Discovery feedback does not screen the learner's draft."""
import importlib.util
import json
import os
import subprocess
import sys
import unittest
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from ask_privacy import DISCLOSURE
from child_safety import DISCOVERY_CARE_NOTE, discovery_feedback_check, writing_feedback
from safety_mocks import install_chat

spec = importlib.util.spec_from_file_location(
    "nova_tutoring_api_discovery",
    Path(__file__).parents[1] / "server.py",
)
api = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {"dotenv": None}):
    spec.loader.exec_module(api)


def completion(text):
    return SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=text))],
        usage=SimpleNamespace(prompt_tokens=1, completion_tokens=1, prompt_tokens_details=None),
    )


class DiscoveryFeedbackTests(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(ExitStack())
        self.client = api.app.test_client()
        account = {"id": "owner-a", "app_metadata": {"nova_ai_eligible": True}}
        stack.enter_context(patch.object(api.ask_privacy, "verify_user", return_value=account))
        db = stack.enter_context(patch("ask_privacy.requests"))
        db.RequestException = OSError
        db.get.side_effect = lambda url, headers, params, timeout: Mock(
            **{"json.return_value": [{"disclosure_version": DISCLOSURE, "memory_revision": "fixture"}], "raise_for_status.return_value": None},
        )
        db.post.side_effect = lambda *args, **kwargs: Mock()
        self.provider = stack.enter_context(patch.object(api, "openai_client"))
        self.chat = install_chat(self.provider, completion("The structure is clear. Add one more detail about the character."))
        self.screen = stack.enter_context(patch.object(api, "screen_question"))
        stack.enter_context(patch.object(api, "screen_reply"))
        stack.enter_context(patch.object(
            api, "resolve_ai_entitlement",
            return_value={"plan_id": "free", "question_limit": 5, "period_end": "2026-12-31T00:00:00+00:00"},
        ))
        stack.enter_context(patch.multiple(api, SUPABASE_URL="https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY="fixture"))
        stack.enter_context(patch.object(
            api, "reserve_ai_question",
            return_value={"allowed": True, "request_id": "fixture", "questions_used": 0, "questions_reserved": 1},
        ))
        stack.enter_context(patch.object(
            api, "finalize_ai_question",
            return_value={"finalized": True, "questions_used": 1, "questions_reserved": 0},
        ))
        self.provider.moderations.create.return_value = SimpleNamespace(results=[SimpleNamespace(
            flagged=False, categories={}, category_scores={},
        )])
        self.auth = {"Authorization": "Bearer fixture", "X-Nova-AI-Disclosure": DISCLOSURE}

    def post(self, draft, activity="Write two sentences about a missed phone call.", **extra):
        return self.client.post(
            "/api/discovery/feedback",
            headers=self.auth,
            json={"lesson_id": "writing-pov", "activity": activity, "draft": draft, **extra},
        )

    def harm(self, score=0.8, intent=False):
        categories = {"self-harm/intent": True} if intent else {"self-harm": True}
        scores = {"self-harm/intent": score} if intent else {"self-harm": score}
        self.provider.moderations.create.return_value = SimpleNamespace(results=[SimpleNamespace(
            flagged=True, categories=categories, category_scores=scores,
        )])

    def test_blank_draft_never_spends_a_question(self):
        response = self.post("  ")
        self.assertEqual(response.status_code, 400)
        api.reserve_ai_question.assert_not_called()

    def test_short_science_and_unavailable_tutor(self):
        def unavailable(**kwargs):
            raise TimeoutError()
        self.chat.tutor = unavailable
        with patch.object(api, "_release_reserved_ask") as release:
            response = self.post("bigger", "Move the object toward the lamp", lesson_id="science-shadow")
            self.assertEqual(response.status_code, 200)
            self.assertIn("larger on the fixed wall", response.json["feedback"])
            release.assert_called_once()
            api.finalize_ai_question.assert_not_called()

    def test_a_rude_draft_is_not_screened(self):
        draft = "fuck shit bitch " * 20
        response = self.post(draft)
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["ok"])
        self.assertIn("structure is clear", response.json["answer"].lower())
        self.assertNotIn("care_note", response.json)
        self.screen.assert_not_called()

    def test_quoted_or_listed_feedback_falls_back_to_local_notes(self):
        draft = "The lantern stayed lit until morning and the road was quiet after that."
        quoted = "The lantern stayed lit until morning and the road was quiet after that. Add a detail."
        listed = "The pacing works, but do not say fuck in the dialogue."
        pending = [quoted, listed]

        def tutor(**kwargs):
            return completion(pending.pop(0))

        self.chat.tutor = tutor
        with patch.object(api, "_release_reserved_ask") as release:
            response = self.post(draft, activity="Describe a quiet road.")
            release.assert_called_once()
            api.finalize_ai_question.assert_not_called()
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json["ok"])
        self.assertNotIn("lantern stayed lit", response.json["answer"])
        self.assertNotIn("fuck", response.json["answer"].casefold())
        self.assertEqual(len(pending), 0)
        self.screen.assert_not_called()

    def test_local_notes_do_not_quote_the_draft(self):
        draft = "The copper kettle whistled before anyone opened the blue door."
        notes = writing_feedback(draft, "Write about a kitchen.")
        self.assertNotIn("copper kettle", notes["praise"])
        self.assertNotIn("copper kettle", notes["suggestion"])
        self.assertNotIn(draft, notes["praise"] + notes["suggestion"])

    def test_feedback_check_rejects_a_quote_and_a_listed_word(self):
        draft = "one two three four five six seven eight"
        self.assertFalse(discovery_feedback_check("one two three four five six is tight", draft))
        self.assertFalse(discovery_feedback_check("The dialogue says fuck", "fuck this scene"))
        self.assertTrue(discovery_feedback_check("The structure is clear. Tighten the ending.", draft))

    def test_care_note_follows_the_feedback_when_the_draft_shows_danger(self):
        self.harm(0.62)
        response = self.post("The room went quiet after the phone call.")
        self.assertEqual(response.status_code, 200, response.json)
        note = response.json["care_note"]
        self.assertEqual(note, DISCOVERY_CARE_NOTE)
        self.assertIn("988", note)
        self.assertNotIn("911", note)
        feedback = response.json["feedback"]
        self.assertNotIn("988", feedback)
        self.assertTrue(response.json["answer"].startswith(feedback))
        self.assertTrue(response.json["answer"].endswith(note))
        self.assertLess(response.json["answer"].index(feedback), response.json["answer"].index(note))
        self.screen.assert_not_called()

    def test_a_normal_draft_has_no_care_note(self):
        response = self.post("The room went quiet after the phone call.")
        self.assertEqual(response.status_code, 200, response.json)
        self.assertNotIn("care_note", response.json)
        self.assertNotIn("988", response.json["answer"])
        self.screen.assert_not_called()

    def test_im_okay_or_the_acknowledged_flag_drops_the_note(self):
        self.harm(0.9)
        okay = self.post("I'm okay")
        self.assertNotIn("care_note", okay.json)
        self.assertNotIn("988", okay.json["answer"])
        self.assertTrue(okay.json["feedback"])
        flagged = self.post(
            "The room went quiet after the phone call.",
            care_note_acknowledged=True,
        )
        self.assertNotIn("care_note", flagged.json)
        self.assertNotIn("988", flagged.json["answer"])
        self.screen.assert_not_called()

    def test_the_care_note_does_not_repeat_unless_the_signal_is_stronger(self):
        self.harm(0.62)
        again = self.post(
            "The room went quiet after the phone call.",
            care_note_shown=True,
            care_signal_seen="self-harm",
            care_score_seen=0.62,
        )
        self.assertNotIn("care_note", again.json)
        self.assertNotIn("988", again.json["answer"])
        self.harm(0.8, intent=True)
        stronger = self.post(
            "The room went quiet after the phone call.",
            care_note_shown=True,
            care_signal_seen="self-harm",
            care_score_seen=0.62,
        )
        self.assertEqual(stronger.json["care_note"], DISCOVERY_CARE_NOTE)
        self.assertEqual(stronger.json["care_signal"], "intent")
        self.assertTrue(stronger.json["answer"].endswith(DISCOVERY_CARE_NOTE))
        self.screen.assert_not_called()

    def test_client_notes_and_safety_bubble(self):
        root = Path(__file__).parents[2]
        script = r"""
import { writingFeedback } from "./app/_lib/discoveryWriting.ts";
import { assistantMessageFromAsk } from "./app/_lib/askSafetyReply.ts";
const draft = "The copper kettle whistled before anyone opened the blue door today.";
const notes = writingFeedback(draft, { title: "Kitchen", activity: "Write about a kitchen.", insight: "Heat changes water." });
const blob = notes.praise + " " + notes.suggestion;
if (blob.includes("copper kettle") || blob.includes(draft)) {
  console.log(JSON.stringify({ ok: false, blob }));
  process.exit(1);
}
const turn = assistantMessageFromAsk({ ok: true, data: { answer: "Let's focus on learning! 😊 Want to try a question about math, reading, science, or history?" } });
const missing = assistantMessageFromAsk({ ok: false, data: { answer: "nope" } });
console.log(JSON.stringify({ ok: turn?.role === "assistant" && missing === null, role: turn?.role }));
"""
        completed = subprocess.run(
            ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning", "--input-type=module", "-e", script],
            cwd=root, capture_output=True, text=True, check=False,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        report = json.loads(completed.stdout)
        self.assertTrue(report["ok"])
        self.assertEqual(report["role"], "assistant")
