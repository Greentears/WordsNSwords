#!/usr/bin/env python3
"""Generates the CSS of the two rune themes ("arcane" and "viking") into src/themes-runes.css.
Run from web/: python3 tools/make_rune_themes.py"""
import urllib.parse, pathlib

def uri(svg):
    return 'url("data:image/svg+xml,' + urllib.parse.quote(svg, safe="/:=,() ") .replace(" ", "%20") + '")'

def corner(main, sub, rune, flip, extra):
    tr = {"tl": "translate(0 0) scale(1 1)", "tr": "translate(32 0) scale(-1 1)", "bl": "translate(0 32) scale(1 -1)", "br": "translate(32 32) scale(-1 -1)"}[flip]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><g transform="{tr}" fill="none" stroke="{main}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
            f'<path d="M3 30 V12 Q3 3 12 3 H30"/><path d="M8 30 V14 Q8 8 14 8 H30" stroke="{sub}" stroke-width="1"/>{extra}'
            f'<g transform="translate(10 10) scale(.8)" stroke="{rune}" stroke-width="1.5">{{RUNE}}</g></g></svg>')

# Elder Futhark strokes in a 10x14 box
FUTHARK = {
 "fehu": "M2 13V1M2 5L8 1M2 8L8 4", "uruz": "M2 13V1L8 5V13", "thurs": "M2 13V1M2 4L8 7L2 10", "ansuz": "M2 13V1M2 2L8 6M2 6L8 10",
 "raido": "M2 13V1L8 4L2 7L8 13", "kenaz": "M7 2L3 7L7 12", "gebo": "M2 2L8 12M8 2L2 12", "wunjo": "M2 13V1L8 4L2 7",
 "hagal": "M2 1V13M8 1V13M2 5L8 9", "naud": "M5 1V13M2 5L8 9", "isa": "M5 1V13", "algiz": "M5 13V1M5 6L1 2M5 6L9 2",
 "sowilo": "M7 1L3 5L7 8L3 13", "tiwaz": "M5 13V1M1 5L5 1L9 5", "berkano": "M2 13V1L7 4L2 7L7 10L2 13", "ehwaz": "M2 1V13M8 1V13M2 1L5 5L8 1",
 "mannaz": "M2 13V1M8 13V1M2 1L8 8M8 1L2 8", "laguz": "M3 13V1L8 5", "ingwaz": "M5 1L9 7L5 13L1 7Z", "dagaz": "M2 1V13M8 1V13M2 1L8 13M8 1L2 13",
 "othala": "M5 1L9 5L5 8L1 5ZM2 13L5 8L8 13",
}
# Arcane sigils in a 10x14 box: circles, crescents, stars, triangles, eyes
ARCANE = {
 "eye": "M0 7Q5 1 10 7Q5 13 0 7ZM5 5.2A1.8 1.8 0 1 1 5 8.8A1.8 1.8 0 1 1 5 5.2", "moon": "M7 1A6 6 0 1 0 7 13A4.5 4.5 0 1 1 7 1", "star": "M5 1L6.4 5.4L10 5.4L7.1 8L8.2 12.6L5 10L1.8 12.6L2.9 8L0 5.4L3.6 5.4Z",
 "tri": "M5 1L9.5 12H0.5ZM5 5L7 9.5H3Z", "circle": "M5 1A5 5 0 1 0 5 11A5 5 0 1 0 5 1M5 4V8M3 6H7", "gem": "M1 5L5 1L9 5L5 13ZM1 5H9", "hourglass": "M1 1H9L5 7L9 13H1L5 7Z",
 "spiral": "M5 7A1.5 1.5 0 1 1 6.5 7A3 3 0 1 1 3.5 7A4.5 4.5 0 1 1 8 11.5", "bolt": "M6 1L2 8H5L4 13L8 6H5Z", "sun": "M5 4A3 3 0 1 0 5 10A3 3 0 1 0 5 4M5 1V3M5 11V13M1 7H3M7 7H9M2 3L3.4 4.4M8 3L6.6 4.4M2 11L3.4 9.6M8 11L6.6 9.6",
}

def strip(glyphs, colour, w=11, gap=7):
    n = len(glyphs); width = n * w + (n - 1) * gap
    parts = "".join(f'<path transform="translate({i * (w + gap)} 1)" d="{g}"/>' for i, g in enumerate(glyphs))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 16" width="{width}" height="16"><g fill="none" stroke="{colour}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity=".85">{parts}</g></svg>', width

def theme(name, p, glyph_set, corner_glyph, strip_glyphs, extra_corner, strip_colour):
    layers = []
    for pos in ("tl", "tr", "bl", "br"):
        c = corner(p["main"], p["sub"], p["rune"], pos, extra_corner).replace("{RUNE}", glyph_set[corner_glyph])
        v = {"tl": "top 6px left 6px", "tr": "top 6px right 6px", "bl": "bottom 6px left 6px", "br": "bottom 6px right 6px"}[pos]
        layers.append(f"{uri(c)} {v} / 26px 26px no-repeat")
    s, w = strip([glyph_set[g] for g in strip_glyphs], strip_colour)
    layers.append(f"{uri(s)} top 7px center / auto 12px no-repeat")
    layers.append(f"{uri(s)} bottom 7px center / auto 12px no-repeat")
    layers.append(f"radial-gradient(ellipse at 50% 0%, {p['glow']}, transparent 65%)")
    sel = f':root[data-theme="{name}"]'
    return f'''
{sel} {{
  --bg: {p["bg"]}; --surface: {p["surface"]}; --surface-2: {p["surface2"]}; --text: {p["text"]}; --muted: {p["muted"]}; --line: {p["line"]};
  --accent: {p["accent"]}; --accent-ink: {p["ink"]}; --accent-soft: {p["soft"]}; --shadow: 0 6px 22px rgba(0, 0, 0, .6); --radius: 10px;
  --lv-n: {p["lvn"]}; --lv-0: {p["lv0"]}; --lv-1: {p["lv1"]}; --lv-2: {p["lv2"]}; --lv-3: {p["lv3"]}; --ok: {p["lv3"]}; --bad: {p["lv0"]}; color-scheme: dark;
}}
{sel} :is(h1, h2) {{ font-family: Georgia, "Palatino Linotype", "Book Antiqua", serif; letter-spacing: .04em; color: {p["head"]}; }}
{sel} :is(.card, .qcard, .revealed-block, .panel) {{
  border: 1px solid {p["main"]}; border-radius: 6px;
  box-shadow: inset 0 0 0 4px {p["surface"]}, inset 0 0 0 5px {p["line"]}, 0 6px 22px rgba(0, 0, 0, .6);
  background: {(","+chr(10)+"    ").join(layers)};
  background-color: var(--surface);
}}
{sel} .panel {{ padding: 26px 24px; }}
{sel} :is(.btn, .shop-item, .group) {{ border: 1px solid {p["main"]}; border-radius: 5px; box-shadow: 0 0 0 2px {p["bg"]}, 0 0 0 3px {p["line"]}; }}
{sel} .btn.primary {{ background-image: linear-gradient(180deg, {p["g1"]}, {p["g2"]}); border-color: {p["head"]}; color: {p["ink"]}; text-shadow: 0 1px 0 rgba(255, 255, 255, .25); }}
{sel} .btn.ghost {{ box-shadow: none; border-color: transparent; }}
{sel} .btn:active:not(:disabled) {{ filter: brightness(1.15); }}
'''

arcane = dict(bg="#0a1022", surface="#101a33", surface2="#16244a", text="#dbeaff", muted="#8aa3c8", line="#274a7a", accent="#5cc8ff", ink="#04111f", soft="#12304f",
    lvn="#6f84a8", lv0="#ff6b7a", lv1="#ffc062", lv2="#5cc8ff", lv3="#6fe0b0", main="#4aa8e0", sub="#2c5f94", rune="#9be3ff", glow="rgba(92, 200, 255, .12)", head="#a8e2ff", g1="#8fdcff", g2="#3b9ad6")
viking = dict(bg="#15120f", surface="#201b16", surface2="#2b241d", text="#eee4d2", muted="#a8997f", line="#5a4a38", accent="#e07a52", ink="#1a0a05", soft="#3a2418",
    lvn="#8d8068", lv0="#e0553f", lv1="#d9a24a", lv2="#7fa4c0", lv3="#8fb872", main="#a89572", sub="#5f5039", rune="#e07a52", glow="rgba(224, 122, 82, .10)", head="#e9d9b8", g1="#f0976b", g2="#c4552f")

out = "/* Generated by tools/make_rune_themes.py – do not edit by hand. */\n"
out += theme("arcane", arcane, ARCANE, "eye", ["moon", "star", "tri", "eye", "gem", "circle", "bolt"], '<circle cx="3" cy="3" r="1.6" fill="#4aa8e0" stroke="none"/><circle cx="30" cy="3" r="1.2" fill="#9be3ff" stroke="none"/><circle cx="3" cy="30" r="1.2" fill="#9be3ff" stroke="none"/>', "#6fc4f5")
out += theme("viking", viking, FUTHARK, "othala", ["fehu", "uruz", "thurs", "ansuz", "raido", "kenaz", "gebo", "wunjo", "hagal"], '<path d="M3 1l3 3l-3 3l-3-3z" fill="#a89572" stroke="none" transform="translate(3 3)"/><circle cx="30" cy="3" r="1.3" fill="#a89572" stroke="none"/><circle cx="3" cy="30" r="1.3" fill="#a89572" stroke="none"/>', "#d58a62")
pathlib.Path("src/themes-runes.css").write_text(out)
print("wrote src/themes-runes.css", len(out), "bytes")
