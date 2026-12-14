import subprocess
import unittest
from pathlib import Path


class DiscoveryCareNoteClientTests(unittest.TestCase):
    def test_the_care_note_stays_until_the_learner_acknowledges_it(self):
        root = Path(__file__).parents[2]
        completed = subprocess.run(
            ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning",
             "scripts/test-discovery-care-note.ts"],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)


if __name__ == "__main__":
    unittest.main()
