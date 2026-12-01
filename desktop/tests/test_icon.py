"""The app icon files exist and are square."""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def test_pc_icon_is_square():
    img = Image.open(ROOT / "desktop" / "app_icon.png")
    assert img.width == img.height >= 128


def test_phone_icon_source_exists():
    assert (ROOT / "web" / "tools" / "app-icon-tile.png").exists()
