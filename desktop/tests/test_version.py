import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import version  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


class VersionTests(unittest.TestCase):
    def test_version_is_x_y_z(self):
        self.assertRegex(version.VERSION, r"^\d+\.\d+\.\d+$")

    def test_changelog_names_the_current_version(self):
        text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^## " + re.escape(version.VERSION) + r"$")


if __name__ == "__main__":
    unittest.main()
