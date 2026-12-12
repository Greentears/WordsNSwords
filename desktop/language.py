"""The language being learned (set when a deck is opened), for labels such as 'Show English -> type the French word'.

A deck id is "<learned language>-<language of the translations>", e.g. "pl-en" or "lv-lt".
"""
NAMES = {"pl": "Polish", "fr": "French", "lv": "Latvian", "en": "English"}
TRANSLATION_NAMES = {"en": "English", "lt": "Lithuanian", "pl": "Polish"}
ACCENTS = {"pl": "ą ę ł …", "fr": "é è ç …", "lv": "ā č ē ģ ī ķ ļ ņ š ū ž …", "en": "…"}
_current = "pl"
_translation = "en"


def set_deck(deck: str) -> None:
    global _current, _translation
    parts = (deck or "pl-en").split("-")
    _current = parts[0] or "pl"
    _translation = parts[1] if len(parts) > 1 else "en"


def text_keys(deck: str) -> tuple[str, str]:
    """The two keys of a sentence in examples.json / sentences.json: (learned language, translation language),
    e.g. ("lv", "lt") for "lv-lt", ("pl", "en") for "pl-en"."""
    parts = (deck or "pl-en").split("-")
    if len(parts) != 2 or not all(p.isalpha() and p.islower() and 2 <= len(p) <= 3 for p in parts):     # not a deck id
        return ("pl", "en")
    return (parts[0], parts[1])


def name() -> str:
    return NAMES.get(_current, _current.upper())


def translation() -> str:
    """The language the meanings are written in ("English" for most decks)."""
    return TRANSLATION_NAMES.get(_translation, _translation.upper())


def accents() -> str:
    return ACCENTS.get(_current, "…")


def deck_label(deck: str) -> str:
    """'Polish → English' for 'pl-en'."""
    parts = deck.split("-")
    learned = NAMES.get(parts[0], parts[0].upper())
    meant = TRANSLATION_NAMES.get(parts[1], parts[1].upper()) if len(parts) > 1 else "English"
    return f"{learned} → {meant}"
