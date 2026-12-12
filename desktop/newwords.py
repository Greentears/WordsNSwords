"""Check and merge new words made by an AI (or by hand) into a deck folder.

The input is ONE JSON object; every key is optional:

    {"words":      [{"word", "translation", "sentence", "sentence_translation"}],
     "verbs":      [{"card", "verbs": [{"infinitive", "aspect", "forms": [6], "past": [5], "imperative": [3]}]}],
     "nouns":      [{"card", "nouns": [{"lemma", "gender", "singular": [7], "plural": [7]}]}],
     "adjectives": [{"card", "adjectives": [{"lemma", "forms": {"m": [7], "f": [7], "n": [7], "pl": [7]}}]}],
     "examples":   {"card word": [{"<learned>", "<translation>"}]},     (keys: the deck's language codes, e.g. "lv", "lt")
     "sentences":  [{"<learned>", "<translation>", "words": ["card word"]}]}

validate() lists every problem in plain words; merge() writes the deck's JSON files and never overwrites what
is already there (a card that exists is skipped, so your levels and edits are safe).
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ASPECTS = ("imperfective", "perfective")
# French (language "fr"): tenses are tables of 6 persons, nouns and adjectives are plain strings.
FR_TENSES = ("present", "passe_compose", "imparfait", "futur", "conditionnel")
FR_GENDERS = ("m", "f")
FR_ADJ_FORMS = ("ms", "fs", "mp", "fp")


def language_of(deck: str) -> str:
    """"fr" for French decks, "lv" for Latvian decks, "pl" (the original table format) for everything else."""
    code = str(deck).split("-")[0]
    return code if code in ("fr", "lv", "en") else "pl"
GENDERS = ("m", "f", "n", "pl", "num")
# Latvian (language "lv"): tenses of 5 persons, nouns with 7 cases (+ declension number), adjectives with a definite set.
LV_TENSES = ("present", "past", "future")
LV_GROUPS = ("1", "2", "3", "irregular")
LV_GENDERS = ("m", "f", "pron")
LV_ADJ = ("m", "f", "mp", "fp")
PARTS = ("words", "verbs", "nouns", "adjectives", "examples", "sentences")


def _is_text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _forms(value: Any, count: int, allow_none: bool = False) -> bool:
    return (isinstance(value, list) and len(value) == count
            and all(_is_text(v) or (allow_none and v is None) for v in value))


def text_keys(deck: str) -> tuple[str, str]:
    """("lv", "lt") for "lv-lt": the keys of the sentences in examples.json and sentences.json."""
    parts = str(deck).split("-")
    if len(parts) != 2 or not all(re.fullmatch(r"[a-z]{2,3}", p) for p in parts):     # not a deck id
        return ("pl", "en")
    return (parts[0], parts[1])


def normalise_keys(data: Any, keys: tuple[str, str]) -> Any:
    """Rename the old sentence keys "pl" / "en" to the deck's own (an answer made with an older prompt)."""
    if not isinstance(data, dict) or keys == ("pl", "en"):
        return data
    def fix(item):
        if not isinstance(item, dict):
            return item
        out = dict(item)
        for old, new in (("pl", keys[0]), ("en", keys[1])):
            if old in out and new not in out:
                out[new] = out.pop(old)
        return out
    if isinstance(data.get("examples"), dict):
        data["examples"] = {c: [fix(x) for x in v] if isinstance(v, list) else v for c, v in data["examples"].items()}
    if isinstance(data.get("sentences"), list):
        data["sentences"] = [fix(x) for x in data["sentences"]]
    return data


_PRONOUN_FIRST = re.compile(r"^(i|you|he|she|it|we|they)\s+[a-z]")


def _one_word(card: str) -> bool:
    """A single word, not counting a reflexive marker (se / s' / się): "arpenter", "se méfier", "bać się"."""
    core = re.sub(r"^(se|s')\s*|\s+si[ęe]$", "", card.strip(), flags=re.IGNORECASE)
    return len(core.split()) == 1


def _dictionary_form_problems(words: Any, verbs: Any, existing: set[str]) -> list[str]:
    """New single-word cards must be in the dictionary form: a card whose meaning reads like a conjugated verb
    ("they walk around") is not an infinitive, and a verb card ("to ...") needs its conjugation table."""
    have_table = {e["card"].strip() for e in verbs if isinstance(e, dict) and _is_text(e.get("card"))} if isinstance(verbs, list) else set()
    errors = []
    for w in words:
        if not isinstance(w, dict) or not _is_text(w.get("word")) or not _is_text(w.get("translation")):
            continue
        card, meaning = w["word"].strip(), w["translation"].strip()
        if card in existing or not _one_word(card):
            continue
        if _PRONOUN_FIRST.match(meaning.lower()):
            errors.append(f'words "{card}": this looks like a conjugated form (it means "{meaning}"). A card must be the dictionary form: '
                          f'the infinitive for a verb, the singular for a noun, the masculine singular for an adjective. Ask for the normal form.')
        elif meaning.lower().startswith("to ") and card not in have_table:
            errors.append(f'words "{card}": it is a verb ("{meaning}") but has no entry in "verbs". Every verb needs its conjugation table.')
    return errors


def validate(data: Any, existing_cards: set[str] | None = None, language: str = "pl", keys: tuple[str, str] | None = None) -> list[str]:
    """Every problem found in `data`; an empty list means it can be merged. `language` picks the table format."""
    french = language == "fr"
    latvian = language == "lv"
    a, b = keys or (language, {"lv": "lt", "en": "pl"}.get(language, "en"))
    if not isinstance(data, dict):
        return ["The answer must be one JSON object with the keys words, verbs, nouns, adjectives, examples, sentences."]
    errors: list[str] = []
    known = set(existing_cards or ())
    existing = set(known)
    words = data.get("words", [])
    if not isinstance(words, list):
        errors.append('"words" must be a list.')
        words = []
    for i, w in enumerate(words, 1):
        if not isinstance(w, dict) or not _is_text(w.get("word")) or not _is_text(w.get("translation")):
            errors.append(f'words #{i}: needs a "word" and a "translation".')
            continue
        known.add(w["word"].strip())
        for key in ("sentence", "sentence_translation"):
            if key in w and not isinstance(w[key], str):
                errors.append(f'words "{w["word"]}": "{key}" must be text.')
        if bool(w.get("sentence")) != bool(w.get("sentence_translation")):
            errors.append(f'words "{w["word"]}": give both "sentence" and "sentence_translation", or neither.')
    if language in ("fr", "pl"):
        errors.extend(_dictionary_form_problems(words, data.get("verbs"), existing))
    for part in ("verbs", "nouns", "adjectives"):
        entries = data.get(part, [])
        if not isinstance(entries, list):
            errors.append(f'"{part}" must be a list.')
            continue
        for i, e in enumerate(entries, 1):
            where = f'{part} #{i}'
            if not isinstance(e, dict) or not _is_text(e.get("card")) or not isinstance(e.get(part), list) or not e[part]:
                errors.append(f'{where}: needs a "card" and a non-empty "{part}" list.')
                continue
            if e["card"].strip() not in known:
                errors.append(f'{where}: card "{e["card"]}" is not in words (spell it exactly like the card).')
            for item in e[part]:
                if not isinstance(item, dict):
                    errors.append(f'{where}: every item must be an object.')
                elif part == "verbs" and latvian:
                    if not _is_text(item.get("infinitive")):
                        errors.append(f'{where}: needs an "infinitive".')
                    if str(item.get("group", "")) not in LV_GROUPS:
                        errors.append(f'{where}: "group" must be "1", "2", "3" or "irregular" (the conjugation).')
                    tenses = item.get("tenses")
                    if not isinstance(tenses, dict):
                        errors.append(f'{where}: needs "tenses" with present, past, future (5 forms each: es, tu, 3rd person, mēs, jūs).')
                    else:
                        for tense in LV_TENSES:
                            if not _forms(tenses.get(tense), 5):
                                errors.append(f'{where}: "tenses.{tense}" must be 5 forms (es, tu, 3rd person, mēs, jūs).')
                    if "imperative" in item and not _forms(item["imperative"], 3):
                        errors.append(f'{where}: "imperative" must be 3 forms (tu, mēs, jūs).')
                elif part == "nouns" and latvian:
                    if not _is_text(item.get("lemma")) or item.get("gender") not in LV_GENDERS:
                        errors.append(f'{where}: needs "lemma" and "gender" (m, f or pron).')
                    if not _forms(item.get("singular"), 7, allow_none=True) or not _forms(item.get("plural"), 7, allow_none=True):
                        errors.append(f'{where}: "singular" and "plural" must each have 7 cases (null where none).')
                    if "declension" in item and item["declension"] not in (1, 2, 3, 4, 5, 6):
                        errors.append(f'{where}: "declension" must be a number from 1 to 6.')
                elif part == "adjectives" and latvian:
                    forms = item.get("forms")
                    if not _is_text(item.get("lemma")) or not isinstance(forms, dict) or not all(_forms(forms.get(k), 7) for k in LV_ADJ):
                        errors.append(f'{where}: needs "lemma" and "forms" with m, f, mp, fp of 7 cases each.')
                    definite = item.get("definite")
                    if definite is not None and (not isinstance(definite, dict) or not all(_forms(definite.get(k), 7) for k in LV_ADJ)):
                        errors.append(f'{where}: "definite" must have m, f, mp, fp of 7 cases each.')
                elif part == "verbs" and french:
                    if not _is_text(item.get("infinitive")):
                        errors.append(f'{where}: needs an "infinitive".')
                    tenses = item.get("tenses")
                    if not isinstance(tenses, dict):
                        errors.append(f'{where}: needs "tenses" with {", ".join(FR_TENSES)} (6 forms each: je, tu, il/elle, nous, vous, ils/elles).')
                    else:
                        for tense in FR_TENSES:
                            if not _forms(tenses.get(tense), 6):
                                errors.append(f'{where}: "tenses.{tense}" must be 6 forms (je, tu, il/elle, nous, vous, ils/elles).')
                elif part == "nouns" and french:
                    if not _is_text(item.get("lemma")) or item.get("gender") not in FR_GENDERS \
                            or not _is_text(item.get("singular")) or not (item.get("plural") is None or _is_text(item.get("plural"))):
                        errors.append(f'{where}: needs "lemma", "gender" (m or f), "singular" (with its article, e.g. "l\'enjeu") and "plural" (or null).')
                elif part == "adjectives" and french:
                    forms = item.get("forms")
                    if not _is_text(item.get("lemma")) or not isinstance(forms, dict) \
                            or not all(_is_text(forms.get(k)) for k in FR_ADJ_FORMS):
                        errors.append(f'{where}: needs "lemma" and "forms" with ms, fs, mp, fp (one text each).')
                elif part == "verbs":
                    if not _is_text(item.get("infinitive")) or item.get("aspect") not in ASPECTS:
                        errors.append(f'{where}: needs "infinitive" and "aspect" ({" or ".join(ASPECTS)}).')
                    if not _forms(item.get("forms"), 6):
                        errors.append(f'{where}: "forms" must be 6 forms (ja, ty, on/ona/ono, my, wy, oni/one).')
                    if "past" in item and not _forms(item["past"], 5):
                        errors.append(f'{where}: "past" must be 5 forms (m, f, n, men plural, other plural).')
                    if "imperative" in item and not _forms(item["imperative"], 3):
                        errors.append(f'{where}: "imperative" must be 3 forms (ty, my, wy).')
                elif part == "nouns":
                    if not _is_text(item.get("lemma")) or item.get("gender") not in GENDERS:
                        errors.append(f'{where}: needs "lemma" and "gender" ({", ".join(GENDERS)}).')
                    if not _forms(item.get("singular"), 7, allow_none=True) or not _forms(item.get("plural"), 7, allow_none=True):
                        errors.append(f'{where}: "singular" and "plural" must each have 7 cases (null where none).')
                else:
                    forms = item.get("forms")
                    if not _is_text(item.get("lemma")) or not isinstance(forms, dict) \
                            or not all(_forms(forms.get(g), 7) for g in ("m", "f", "n", "pl")):
                        errors.append(f'{where}: needs "lemma" and "forms" with m, f, n, pl of 7 cases each.')
    examples = data.get("examples", {})
    if not isinstance(examples, dict):
        errors.append(f'"examples" must be an object {{card: [{{"{a}", "{b}"}}]}}.')
    else:
        for card, items in examples.items():
            if card not in known:
                errors.append(f'examples: card "{card}" is not in words.')
            if not isinstance(items, list) or not all(isinstance(x, dict) and _is_text(x.get(a)) and _is_text(x.get(b)) for x in items):
                errors.append(f'examples "{card}": must be a list of {{"{a}", "{b}"}}.')
    sentences = data.get("sentences", [])
    if not isinstance(sentences, list):
        errors.append('"sentences" must be a list.')
    else:
        for i, s in enumerate(sentences, 1):
            if not isinstance(s, dict) or not _is_text(s.get(a)) or not _is_text(s.get(b)) \
                    or not isinstance(s.get("words"), list) or not s["words"]:
                errors.append(f'sentences #{i}: needs "{a}", "{b}" and a non-empty "words" list.')
            elif not all(w in known for w in s["words"]):
                errors.append(f'sentences #{i}: "words" must be cards of the deck (missing: '
                              f'{", ".join(w for w in s["words"] if w not in known)}).')
    unknown = [k for k in data if k not in PARTS]
    if unknown:
        errors.append(f'Unknown keys: {", ".join(unknown)}.')
    return errors


def _read(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(path: Path, data: Any, indent: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=indent), encoding="utf-8")
    tmp.replace(path)


def merge(folder: str | Path, data: dict) -> dict[str, int]:
    """Add `data` to the deck folder. Existing cards, tables and sentences are never changed."""
    folder = Path(folder)
    words = _read(folder / "words.json", [])
    have = {w["word"] for w in words}
    added = {"words": 0, "skipped": 0, "verbs": 0, "nouns": 0, "adjectives": 0, "examples": 0, "sentences": 0}
    for w in data.get("words", []):
        if w["word"].strip() in have:
            added["skipped"] += 1
            continue
        card = {"word": w["word"].strip(), "translation": w["translation"].strip()}
        for key in ("sentence", "sentence_translation"):
            if w.get(key):
                card[key] = w[key].strip()
        words.append(card)
        have.add(card["word"])
        added["words"] += 1
    _write(folder / "words.json", words, 4)

    for part in ("verbs", "nouns", "adjectives"):
        table = _read(folder / f"{part}.json", [])
        done = {e["card"] for e in table}
        for entry in data.get(part, []):
            if entry["card"] not in done:
                table.append(entry)
                done.add(entry["card"])
                added[part] += 1
        if data.get(part):
            _write(folder / f"{part}.json", table, 2)

    if data.get("examples"):
        examples = _read(folder / "examples.json", {})
        for card, items in data["examples"].items():
            mine = examples.setdefault(card, [])
            for item in items:
                if item not in mine:
                    mine.append(item)
                    added["examples"] += 1
        _write(folder / "examples.json", examples, 2)

    if data.get("sentences"):
        sentences = _read(folder / "sentences.json", [])
        a = text_keys(folder.name)[0]
        seen = {s.get(a) or s.get("pl") for s in sentences}
        for s in data["sentences"]:
            if s[a] not in seen:
                sentences.append(s)
                seen.add(s[a])
                added["sentences"] += 1
        _write(folder / "sentences.json", sentences, 2)
    return added


def _unbalanced(text: str) -> bool:
    """True when brackets are opened but never closed: the answer was cut off."""
    depth, in_str, esc = 0, False, False
    for ch in text:
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        elif ch == '"':
            in_str = True
        elif ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
    return in_str or depth > 0


def extract_json(text: str) -> str:
    """The JSON part of a chat answer: inside a code fence if there is one, else from the first { to the last }."""
    text = text.strip()
    if "```" in text:
        fenced = re.search(r"```[A-Za-z]*\s*(.*?)```", text, re.S)
        if fenced:
            return fenced.group(1).strip()
        return text.split("```", 1)[1].split("\n", 1)[-1].strip()      # a fence that was never closed
    start, end = text.find("{"), text.rfind("}")
    return text[start:end + 1] if 0 <= start < end else text


def parse_answer(text: str) -> tuple[Any, str | None]:
    """Parse the AI's answer (it may sit in a ```json fence or have words around it). Returns (data, error)."""
    text = extract_json(text)
    try:
        return repair(json.loads(text)), None
    except ValueError as exc:
        first = exc
    cleaned = clean_text(text)            # chat apps often mangle the text: straighten it and try once more
    try:
        return repair(json.loads(cleaned)), None
    except ValueError as exc:
        if _unbalanced(cleaned):
            return None, ("The answer is cut off: it ends before the JSON is complete. Copy the whole answer again, "
                          "or ask the AI for fewer words at a time.")
        return None, f"The answer is not valid JSON: {exc if cleaned != text else first}"


def clean_text(text: str) -> str:
    """Undo what chat apps do to JSON: curly quotes, backslash-escaped brackets, keys left without a value."""
    for bad, good in (("\u201c", '"'), ("\u201d", '"'), ("\u201e", '"'), ("\u2018", "'"), ("\u2019", "'")):
        text = text.replace(bad, good)
    text = re.sub(r"\\([\[\]_#*])", r"\1", text)
    text = re.sub(r'("[A-Za-z_]+"\s*:)\s*(?=[,}])', r"\1 []", text)       # "adjectives": ,  ->  "adjectives": [],
    return text


def repair(data: Any) -> Any:
    """Fix the usual shape slips: a single object where a list is wanted."""
    if not isinstance(data, dict):
        return data
    for key in ("words", "verbs", "nouns", "adjectives", "sentences"):
        if isinstance(data.get(key), dict):
            data[key] = [data[key]]
        elif data.get(key) is None and key in data:
            data[key] = []
    for key in ("verbs", "nouns", "adjectives"):
        for entry in data.get(key) or []:
            if isinstance(entry, dict) and isinstance(entry.get(key), dict):
                entry[key] = [entry[key]]
    ex = data.get("examples")
    if isinstance(ex, list) and not ex:
        data["examples"] = {}
    if isinstance(ex, dict):
        for card, value in ex.items():
            if isinstance(value, dict):
                ex[card] = [value]
    return data


def check_and_merge_data(folder: str | Path, text: str) -> tuple[list[str], dict[str, int], dict | None]:
    """Parse the AI's answer, validate it, merge it if it is fine. Also gives the checked answer (what the online copy keeps)."""
    data, error = parse_answer(text)
    if error:
        return [error], {}, None
    existing = {w["word"] for w in _read(Path(folder) / "words.json", [])}
    keys = text_keys(Path(folder).name)
    data = normalise_keys(data, keys)
    errors = validate(data, existing, language_of(Path(folder).name), keys)
    return (errors, {}, None) if errors else ([], merge(folder, data), data)


def check_and_merge(folder: str | Path, text: str) -> tuple[list[str], dict[str, int]]:
    """Parse the AI's answer, validate it, merge it if it is fine."""
    errors, counts, _ = check_and_merge_data(folder, text)
    return errors, counts
