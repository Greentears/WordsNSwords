"""The release number (x.y.z) from the VERSION file at the top of the project."""
from pathlib import Path

_CANDIDATES = (Path(__file__).resolve().parent.parent / "VERSION", Path(__file__).resolve().parent / "VERSION")


def app_version() -> str:
    for path in _CANDIDATES:
        try:
            text = path.read_text(encoding="utf-8").strip()
        except OSError:
            continue
        if text:
            return text
    return "dev"


VERSION = app_version()
