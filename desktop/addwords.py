"""Add words: build the AI prompt from a word list (no Qt, so it can be tested)."""
from __future__ import annotations

import re
from pathlib import Path


def word_lines(text: str) -> str:
    """Lines as the prompt wants them: '- word'. Accepts '- x', '* x', '1. x' or plain lines."""
    lines = (re.sub(r"^\s*(?:[-*•]|\d+[.)])\s*", "", line).strip() for line in text.splitlines())
    return "\n".join(f"- {line}" for line in lines if line)


FILE_WORD_LIMIT = 8      # over this many words the AI is asked for a text file instead of a chat answer
FILE_NOTE = (
    "\n\n"
    + """LONG LIST ({n} words): do not write the JSON in the chat. Create a plain-text file named new_words.txt (UTF-8) whose
content is exactly the JSON described above, with no code fence and nothing else in it, and give me the download link.
This replaces the code-block rule above. If you cannot create a file, answer in several messages of at most 8 words
each instead, each one with its own complete JSON object in a code block.""".replace("\n", " ").replace("  ", " ")
)


def file_note(count: int) -> str:
    """The extra paragraph for a long word list ('' for a short one)."""
    return FILE_NOTE.replace("{n}", str(count)) if count > FILE_WORD_LIMIT else ""


def prompt_path(root: Path, deck: str) -> Path:
    return root / "languages" / deck / "prompt.txt"


def build_prompt(root: Path, deck: str, words_text: str) -> str:
    """The prompt of this language with the words inserted. Raises ValueError/OSError with a readable reason."""
    lines = word_lines(words_text)
    if not lines:
        raise ValueError("Type the words you want to add first.")
    text = prompt_path(root, deck).read_text(encoding="utf-8").replace("{WORDS}", lines)
    return text + file_note(len(lines.splitlines()))


def problems_message(errors: list[str]) -> str:
    """Text to paste back to the AI so it fixes its answer."""
    return ("Your answer has problems. Fix them and send the complete JSON again (as the text file again if it was a file), "
            "with nothing else:\n"
            + "\n".join(f"- {e}" for e in errors))


def summary(counts: dict[str, int]) -> str:
    labels = [("words", "new words"), ("skipped", "already there"), ("verbs", "verb tables"), ("nouns", "noun tables"),
              ("adjectives", "adjective tables"), ("examples", "examples"), ("sentences", "sentences")]
    bits = [f"{counts[k]} {name}" for k, name in labels if counts.get(k)]
    return "Added: " + (", ".join(bits) or "nothing new") + "."
