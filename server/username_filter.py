"""Strict filter for usernames and other public display names.

The same word list lives in ``shared/username_filter_words.json`` and is
loaded by the Expo client. Matching is a substring check on a normalized
form. There is no proper-name exemption: a public name that *is* a blocked
word is rejected even when it is also someone's name. A small allowlist
covers innocent words that merely contain a blocked substring (Scunthorpe).

Staff impersonation ("admin", "nova", "moderator", "official", "support")
is an exact match of the whole normalized name, not a substring. Set
``NOVA_USERNAME_STAFF_NAMES`` to a comma-separated list to replace the
default. An empty value turns the staff rule off.
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path

USERNAME_REJECTED_MESSAGE = "That name isn't allowed. Please pick a different one."

_WORDS_PATH = Path(__file__).resolve().parents[1] / "shared" / "username_filter_words.json"

# Look-alike letters that survive NFKC/NFKD. Digits and symbols used as
# leetspeak are applied later so they can branch ("1" may be i or l).
_CONFUSABLES = str.maketrans({
    "а": "a", "ɑ": "a", "α": "a", "ά": "a", "ａ": "a",
    "е": "e", "ε": "e", "ё": "e",
    "і": "i", "ι": "i", "ї": "i", "ⅰ": "i", "ℹ": "i",
    "о": "o", "ο": "o", "ө": "o", "ᴏ": "o", "σ": "o",
    "р": "p", "ρ": "p",
    "с": "c", "ϲ": "c",
    "у": "y",
    "х": "x", "χ": "x",
    "ѕ": "s",
    "һ": "h", "н": "h",
    "к": "k", "κ": "k",
    "м": "m",
    "т": "t", "τ": "t",
    "в": "b",
    "ј": "j",
    "ɡ": "g",
    "ℓ": "l",
    "ƒ": "f",
    "ո": "n",
    "զ": "q",
    "υ": "u",
    "ν": "v",
})

_MULTI_CONFUSABLES = (
    ("æ", "ae"),
    ("œ", "oe"),
    ("ß", "ss"),
    ("ø", "o"),
    ("ł", "l"),
    ("đ", "d"),
    ("ð", "d"),
    ("þ", "p"),
    ("ŋ", "ng"),
)

# 1, !, and | can stand for either i or l. Every other leet symbol is fixed.
_AMBIGUOUS = frozenset("1!|¡∣ǀ│ǀ")
_LEET = {
    "0": "o",
    "@": "a",
    "4": "a",
    "3": "e",
    "€": "e",
    "5": "s",
    "$": "s",
    "7": "t",
    "+": "t",
    "8": "b",
}
_SEPARATORS = frozenset(" \t\n\r_-.'`’‘·•\u00a0\u200b\u200c\u200d\ufeff,/\\")
_WILDCARDS = frozenset("*#")
_MAX_AMBIGUOUS = 8
_MAX_WILDCARDS = 2


class UsernameRejected(ValueError):
    """A public name failed the filter. ``str(exc)`` is safe to show a child."""


def _load_words() -> dict:
    with _WORDS_PATH.open(encoding="utf-8") as handle:
        data = json.load(handle)
    return {
        "staff": [str(item).strip().lower() for item in data.get("staff", []) if str(item).strip()],
        "blocked": [str(item).strip().lower() for item in data.get("blocked", []) if str(item).strip()],
        "allow": [str(item).strip().lower() for item in data.get("allow", []) if str(item).strip()],
    }


_WORDS = _load_words()


def _digraphs(text: str) -> str:
    previous = None
    while previous != text:
        previous = text
        text = text.replace("ph", "f").replace("ck", "k")
    return text


def _collapse(text: str) -> str:
    return re.sub(r"(.)\1+", r"\1", text)


def _run_pattern(text: str) -> re.Pattern[str]:
    """Match the word, allowing extra repeated letters but not fewer."""
    parts: list[str] = []
    index = 0
    while index < len(text):
        end = index + 1
        while end < len(text) and text[end] == text[index]:
            end += 1
        parts.append(f"{re.escape(text[index])}{{{end - index},}}")
        index = end
    return re.compile("".join(parts))


def _compile_terms(terms: list[str]) -> list[tuple[str, re.Pattern[str]]]:
    compiled: list[tuple[str, re.Pattern[str]]] = []
    seen: set[str] = set()
    for term in terms:
        normalized = _digraphs(_letters_only(term))
        if len(normalized) < 3 or normalized in seen:
            continue
        seen.add(normalized)
        compiled.append((term, _run_pattern(normalized)))
    compiled.sort(key=lambda item: (-len(item[0]), item[0]))
    return compiled


def _letters_only(text: str) -> str:
    """Normalize a dictionary word that is already plain language."""
    folded = _fold(text)
    letters = []
    for token in _tokenize(folded):
        if token in ("~", "*"):
            continue
        letters.append(token)
    return "".join(letters)


def _fold(text: str) -> str:
    folded = unicodedata.normalize("NFKC", str(text or ""))
    folded = folded.lower()
    folded = unicodedata.normalize("NFKD", folded)
    folded = "".join(ch for ch in folded if unicodedata.category(ch) != "Mn")
    for source, target in _MULTI_CONFUSABLES:
        folded = folded.replace(source, target)
    return folded.translate(_CONFUSABLES)


def _tokenize(folded: str) -> list[str]:
    tokens: list[str] = []
    for ch in folded:
        if ch in _AMBIGUOUS:
            tokens.append("~")
            continue
        if ch in _LEET:
            tokens.append(_LEET[ch])
            continue
        if "a" <= ch <= "z":
            tokens.append(ch)
            continue
        if ch in _SEPARATORS or ch.isdigit():
            continue
        category = unicodedata.category(ch)
        if category in ("Cf", "Cc") or category.startswith("Z"):
            continue
        if category.startswith("P") and ch not in _WILDCARDS:
            continue
        tokens.append("*")
    return tokens


def _expand(tokens: list[str], *, fill_wildcards: bool) -> list[str]:
    ambiguous = sum(token == "~" for token in tokens)
    wildcards = sum(token == "*" for token in tokens)
    if ambiguous > _MAX_AMBIGUOUS:
        # Keep both full substitutions, then treat the overflow as "i".
        tokens = _cap_ambiguous(tokens)
        ambiguous = sum(token == "~" for token in tokens)
    expand_wild = fill_wildcards and 0 < wildcards <= _MAX_WILDCARDS

    def walk(index: int, current: list[str]) -> list[str]:
        if index == len(tokens):
            return ["".join(current)]
        token = tokens[index]
        if token == "~":
            found: list[str] = []
            for choice in ("i", "l"):
                current.append(choice)
                found.extend(walk(index + 1, current))
                current.pop()
            return found
        if token == "*":
            if not expand_wild:
                return walk(index + 1, current)
            found = []
            for choice in "abcdefghijklmnopqrstuvwxyz":
                current.append(choice)
                found.extend(walk(index + 1, current))
                current.pop()
            return found
        current.append(token)
        found = walk(index + 1, current)
        current.pop()
        return found

    # Always include the form where emoji and unknown symbols are removed,
    # so they cannot be used as separators. Also try them as one stand-in
    # letter when there are only one or two of them.
    stripped = walk(0, []) if not expand_wild else []
    if expand_wild:
        filled = walk(0, [])
        stripped_tokens = [token for token in tokens if token != "*"]
        stripped = _expand(stripped_tokens, fill_wildcards=False)
        return list(dict.fromkeys([*stripped, *filled]))
    return list(dict.fromkeys(stripped))


def _cap_ambiguous(tokens: list[str]) -> list[str]:
    kept = 0
    capped: list[str] = []
    for token in tokens:
        if token == "~":
            kept += 1
            capped.append("~" if kept <= _MAX_AMBIGUOUS else "i")
        else:
            capped.append(token)
    return capped


def candidates(name: str) -> list[str]:
    tokens = _tokenize(_fold(name))
    return [_digraphs(item) for item in _expand(tokens, fill_wildcards=True)]


def staff_names(override: list[str] | None = None) -> list[str]:
    """Resolved staff names. An explicit list, including an empty one, wins."""
    if override is not None:
        return [item.strip().lower() for item in override if str(item).strip()]
    raw = os.environ.get("NOVA_USERNAME_STAFF_NAMES")
    if raw is None:
        return list(_WORDS["staff"])
    return [part.strip().lower() for part in raw.split(",") if part.strip()]


_BLOCKED = _compile_terms(_WORDS["blocked"])
_ALLOW = _compile_terms(_WORDS["allow"])
_STAFF_NORMAL = {
    _collapse(_digraphs(_letters_only(name))): name for name in _WORDS["staff"]
}


def _masked(text: str, allow_terms: list[tuple[str, re.Pattern[str]]]) -> str:
    chars = list(text)
    for _term, pattern in allow_terms:
        for match in pattern.finditer(text):
            for index in range(match.start(), match.end()):
                chars[index] = " "
    return "".join(chars)


def _blocked_hit(text: str, allow_terms: list[tuple[str, re.Pattern[str]]]) -> str | None:
    masked = _masked(text, allow_terms)
    for term, pattern in _BLOCKED:
        if pattern.search(masked):
            return term
    return None


def inspect_username(name: str, staff_names_override: list[str] | None = None) -> dict:
    """Return ``allowed``, the kid-safe ``message``, and the internal ``rule``.

    ``term`` is for tests and the read-only audit. Do not show it to children.
    """
    names = candidates(name)
    if not names:
        return {"allowed": True, "message": None, "rule": None, "term": None}

    selected_staff = staff_names(staff_names_override)
    staff_targets = {
        _collapse(_digraphs(_letters_only(item))): item for item in selected_staff
    }
    for candidate in names:
        collapsed = _collapse(candidate)
        if collapsed in staff_targets:
            return {
                "allowed": False,
                "message": USERNAME_REJECTED_MESSAGE,
                "rule": "staff",
                "term": staff_targets[collapsed],
            }

    allow_terms = _ALLOW
    for candidate in names:
        term = _blocked_hit(candidate, allow_terms)
        if term:
            return {
                "allowed": False,
                "message": USERNAME_REJECTED_MESSAGE,
                "rule": "blocked",
                "term": term,
            }
    return {"allowed": True, "message": None, "rule": None, "term": None}


def is_username_allowed(name: str, staff_names_override: list[str] | None = None) -> bool:
    return inspect_username(name, staff_names_override)["allowed"]


def ensure_allowed(name: str, staff_names_override: list[str] | None = None) -> None:
    result = inspect_username(name, staff_names_override)
    if not result["allowed"]:
        raise UsernameRejected(USERNAME_REJECTED_MESSAGE)
