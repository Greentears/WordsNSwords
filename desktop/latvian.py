"""Latvian grammar tables (verbs.json / nouns.json / adjectives.json of an lv-* deck).

    verbs:      {"card", "verbs": [{"infinitive", "group": "1" | "2" | "3" | "irregular",
                 "tenses": {"present", "past", "future"}  (each 5 forms: es, tu, 3rd person, mēs, jūs),
                 "imperative": [3 forms: tu, mēs, jūs]}]}
                The 3rd person is ONE form for singular and plural (viņš / viņa / viņi / viņas).
    nouns:      {"card", "nouns": [{"lemma", "gender": "m" | "f" | "pron", "declension": 1-6 (optional),
                 "singular": [7], "plural": [7]}]}   case order: nominatīvs, ģenitīvs, datīvs, akuzatīvs,
                 instrumentālis, lokatīvs, vokatīvs (the instrumental is written without "ar")
    adjectives: {"card", "adjectives": [{"lemma", "forms": {"m","f","mp","fp": [7]},
                 "definite": {"m","f","mp","fp": [7]}  (optional: the "labais" forms)}]}
"""
from __future__ import annotations

import json
from html import escape
from pathlib import Path

PERSONS = ("es", "tu", "viņš / viņa / viņi / viņas", "mēs", "jūs")
TENSES = ("present", "past", "future")
TENSE_LABELS = {"present": "Present", "past": "Past", "future": "Future"}
IMPERATIVE_LABELS = ("tu", "mēs", "jūs")
GROUPS = {"1": "1st conjugation", "2": "2nd conjugation", "3": "3rd conjugation", "irregular": "irregular"}
CASES = (("Nominatīvs", "kas?"), ("Ģenitīvs", "kā?"), ("Datīvs", "kam?"), ("Akuzatīvs", "ko?"),
         ("Instrumentālis", "ar ko?"), ("Lokatīvs", "kur? kā?"), ("Vokatīvs", "!"))
CASE_NAMES = ("nominative", "genitive", "dative", "accusative", "instrumental", "locative", "vocative")
GENDERS = {"m": "masculine", "f": "feminine", "pron": "pronoun"}
ADJ_KEYS = (("m", "masculine"), ("f", "feminine"), ("mp", "masc. plural"), ("fp", "fem. plural"))


def _read_list(path: Path):
    try:
        with Path(path).open(encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    return data if isinstance(data, list) else []


def _by_card(path: Path, key: str, ok) -> dict[str, list[dict]]:
    result: dict[str, list[dict]] = {}
    for item in _read_list(path):
        if not isinstance(item, dict) or not isinstance(item.get("card"), str):
            continue
        entries = [e for e in item.get(key, []) if isinstance(e, dict) and ok(e)]
        if entries:
            result[item["card"]] = entries
    return result


def _n(value, count: int) -> bool:
    return isinstance(value, list) and len(value) == count


def _columns(forms) -> bool:
    return isinstance(forms, dict) and all(_n(forms.get(k), 7) for k, _ in ADJ_KEYS)


def load_verbs(path: Path) -> dict[str, list[dict]]:
    return _by_card(path, "verbs", lambda v: isinstance(v.get("tenses"), dict) and any(_n(v["tenses"].get(t), 5) for t in TENSES))


def load_nouns(path: Path) -> dict[str, list[dict]]:
    return _by_card(path, "nouns", lambda n: _n(n.get("singular"), 7) and _n(n.get("plural"), 7))


def load_adjectives(path: Path) -> dict[str, list[dict]]:
    return _by_card(path, "adjectives", lambda a: _columns(a.get("forms")))


def _slashes(form) -> list[str]:
    return [p.strip() for p in form.split(" / ")] if form else []


def known_forms(verbs: dict, nouns: dict, adjectives: dict) -> dict[str, list[str]]:
    """Every inflected form per card word, ready for the fill-in-the-blank quiz."""
    forms: dict[str, list[str]] = {}

    def add(word: str, values) -> None:
        for value in values:
            for part in _slashes(value):
                if part not in forms.setdefault(word, []):
                    forms[word].append(part)

    for word, entries in verbs.items():
        for v in entries:
            add(word, [f for t in TENSES for f in v["tenses"].get(t, []) if f])
            add(word, [f for f in v.get("imperative") or [] if f])
    for word, entries in nouns.items():
        for n in entries:
            add(word, [f for f in n["singular"] + n["plural"] if f])
    for word, entries in adjectives.items():
        for a in entries:
            for block in (a["forms"], a.get("definite") or {}):
                for key, _ in ADJ_KEYS:
                    add(word, [f for f in block.get(key, []) if f])
    return forms


def _grid(rows: list[list[tuple[str, str]]], muted: str) -> str:
    body = "".join(
        "<tr>" + "".join(
            f'<td style="padding:2px 16px; text-align:center;"><span style="color:{muted}; font-size:12px;">{escape(label)}</span><br>'
            f'<b style="font-size:16px;">{escape(str(form))}</b></td>' for label, form in row) + "</tr>"
        for row in rows)
    return f'<table align="center" cellspacing="0">{body}</table>'


def verb_html(verbs: list[dict], muted: str) -> str:
    blocks = []
    for verb in verbs:
        caption = " · ".join(p for p in (str(verb.get("infinitive", "")), GROUPS.get(str(verb.get("group", "")), "")) if p)
        tenses = [t for t in TENSES if _n(verb["tenses"].get(t), 5)]
        head = "".join(f'<th style="padding:2px 12px; color:{muted}; font-size:12px; font-weight:normal;">{TENSE_LABELS[t]}</th>' for t in tenses)
        rows = []
        for i, person in enumerate(PERSONS):
            cells = "".join(f'<td style="padding:1px 12px; font-size:14px;">{escape(str(verb["tenses"][t][i]))}</td>' for t in tenses)
            rows.append(f'<tr><td style="padding:1px 12px 1px 0; color:{muted}; font-size:12px;">{escape(person)}</td>{cells}</tr>')
        extra = ""
        imp = verb.get("imperative")
        if _n(imp, 3):
            extra = (f'<div style="color:{muted}; font-size:12px; text-align:center;">imperative</div>'
                     + _grid([[(lab, f) for lab, f in zip(IMPERATIVE_LABELS, imp)]], muted))
        blocks.append(f'<div style="color:{muted}; font-size:12px; text-align:center;">{escape(caption)}</div>'
                      f'<table align="center" cellspacing="0"><tr><td></td>{head}</tr>{"".join(rows)}</table>{extra}')
    return "<br>".join(blocks)


def _cell(form, bold: bool, muted: str) -> str:
    if not form:
        return f'<td style="padding:1px 12px; color:{muted};">–</td>'
    text = escape(str(form))
    return f'<td style="padding:1px 12px;">{"<b>" + text + "</b>" if bold else text}</td>'


def _case_label(i: int, muted: str) -> str:
    case, ask = CASES[i]
    return (f'<td style="padding:1px 10px 1px 0;"><span style="font-size:12px;">{case}</span> '
            f'<span style="color:{muted}; font-size:11px;">{escape(ask)}</span></td>')


def noun_html(nouns: list[dict], muted: str) -> str:
    tables = []
    for noun in nouns:
        gender = GENDERS.get(noun.get("gender", ""), "")
        decl = noun.get("declension")
        bits = [str(noun.get("lemma", "")), "noun" if noun.get("gender") != "pron" else "pronoun"]
        if gender and noun.get("gender") != "pron":
            bits[-1] += f", {gender}"
        if decl:
            bits.append(f"{decl}. declension")
        head = "".join(f'<td style="padding:1px 12px; color:{muted}; font-size:12px;">{t}</td>' for t in ("singular", "plural"))
        rows = [f"<tr><td></td>{head}</tr>"]
        for i in range(7):
            rows.append(f"<tr>{_case_label(i, muted)}{_cell(noun['singular'][i], i == 0, muted)}{_cell(noun['plural'][i], i == 0, muted)}</tr>")
        tables.append(f'<div style="color:{muted}; font-size:12px;" align="center">{escape(" · ".join(bits))}</div>'
                      f'<table cellspacing="0" cellpadding="0" align="center" style="font-size:14px;">{"".join(rows)}</table>')
    return "<br>".join(tables)


def adjective_html(adjectives: list[dict], muted: str) -> str:
    def one(title: str, forms: dict) -> str:
        head = "".join(f'<td style="padding:1px 12px; color:{muted}; font-size:12px;">{label}</td>' for _, label in ADJ_KEYS)
        rows = [f"<tr><td></td>{head}</tr>"]
        for i in range(7):
            cells = "".join(_cell(forms[k][i], i == 0, muted) for k, _ in ADJ_KEYS)
            rows.append(f"<tr>{_case_label(i, muted)}{cells}</tr>")
        return (f'<div style="color:{muted}; font-size:12px;" align="center">{escape(title)}</div>'
                f'<table cellspacing="0" cellpadding="0" align="center" style="font-size:14px;">{"".join(rows)}</table>')
    blocks = []
    for adj in adjectives:
        lemma = str(adj.get("lemma", ""))
        blocks.append(one(f"{lemma} · adjective, indefinite", adj["forms"]))
        if _columns(adj.get("definite")):
            blocks.append(one(f"{lemma} · definite (the {lemma} one: -ais, -ā, -ie, -ās)", adj["definite"]))
    return "<br>".join(blocks)
