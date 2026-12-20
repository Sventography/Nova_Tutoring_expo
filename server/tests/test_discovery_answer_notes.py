"""Offline Discover feedback tests. No model or database access."""
import unittest

from child_safety import writing_feedback


class DiscoveryAnswerNotes(unittest.TestCase):
    def shadow(self, answer):
        notes = writing_feedback(
            answer, "What happens when the object moves closer to a small light?",
            lesson_id="science-shadow",
        )
        return notes["praise"] + " " + notes["suggestion"]

    def test_short_and_long_equivalent_predictions(self):
        for answer in (
            "Bigger", "larger!", "The shadow will get bigger.",
            "The shadow will get bigger. The closer to the light, the bigger the shadow gets.",
        ):
            with self.subTest(answer=answer):
                feedback = self.shadow(answer)
                self.assertIn("larger on the fixed wall", feedback)
                self.assertNotIn("story", feedback)
                self.assertNotIn("sentence", feedback)

    def test_no_false_affirmation_or_echo(self):
        for answer in ("smaller", "not bigger", "bigger or smaller?", "I think the sun is yellow."):
            with self.subTest(answer=answer):
                feedback = self.shadow(answer)
                self.assertFalse(feedback.startswith("Yes"))
                self.assertIn("shadow", feedback)
                self.assertNotIn(answer, feedback)

    def test_unavailable_review_does_not_invent_an_assessment(self):
        for answer in ("A", "Some observations about the light and the wall behind it.", "test " * 40):
            with self.subTest(answer=answer):
                notes = writing_feedback(answer, "What makes a wave?", lesson_id="science-waves")
                self.assertIn("could not review", notes["praise"])
                self.assertNotIn("story", notes["suggestion"])
                self.assertNotIn("sentence", notes["suggestion"])
