"""The app icon files exist and the PC one is a square PNG (read from the header, no image library needed)."""
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_pc_icon_is_square():
    data = (ROOT / "desktop" / "app_icon.png").read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    width, height = struct.unpack(">II", data[16:24])
    assert width == height >= 128


def test_phone_icon_source_exists():
    assert (ROOT / "web" / "tools" / "app-icon-tile.png").exists()
