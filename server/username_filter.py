"""Strict filter for usernames and other public display names.

The same word list lives in ``shared/username_filter_words.json`` and is
loaded by the Expo client. Matching is a substring check on a normalized
form. There is no proper-name exemption: a public name that *is* a blocked
word is rejected even when it is also someone's name. A small allowlist
covers innocent words that merely contain a blocked substring (Scunthorpe).

Staff impersonation ("admin", "nova", "moderator", "official", "support",
"mod") matches a separator-delimited part, including a plural s, digits,
or a short affix. A longer name that only contains those letters (Novak,
Modesto) stays allowed. Set ``NOVA_USERNAME_STAFF_NAMES`` to a
comma-separated list to replace the default. An empty value turns the
staff rule off.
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


def _ph(text: str) -> str:
    previous = None
    while previous != text:
        previous = text
        text = text.replace("ph", "f")
    return text


def _ck(text: str) -> str:
    previous = None
    while previous != text:
        previous = text
        text = text.replace("ck", "k")
    return text


def _digraphs(text: str) -> str:
    return _ck(_ph(text))


def _collapse(text: str) -> str:
    return re.sub(r"(.)\1+", r"\1", text)


def _run_pattern(text: str, exact: bool = False) -> re.Pattern[str]:
    """Match the word, allowing extra repeated letters but not fewer.

    Allowlist spans use the word's own run lengths. An open-ended run would
    let Nikaniki swallow the extra k in nikanikki.
    """
    parts: list[str] = []
    index = 0
    while index < len(text):
        end = index + 1
        while end < len(text) and text[end] == text[index]:
            end += 1
        count = end - index
        quantifier = f"{{{count}}}" if exact else f"{{{count},}}?"
        parts.append(f"{re.escape(text[index])}{quantifier}")
        index = end
    return re.compile("".join(parts))


def _compile_terms(
    terms: list[str], exact_terms: set[str] | None = None
) -> list[tuple[str, re.Pattern[str]]]:
    compiled: list[tuple[str, re.Pattern[str]]] = []
    seen: set[str] = set()
    for term in terms:
        # Length is judged before ck→k. "fck" is three letters and must stay
        # a blocked term; folding ck first would shrink it to "fk" and drop it.
        letters = _letters_only(term)
        if len(letters) < 3:
            continue
        forms = [_ph(letters)]
        folded = _ck(forms[0])
        if len(folded) >= 3 and folded != forms[0]:
            forms.append(folded)
        for normalized in forms:
            if len(normalized) < 3 or normalized in seen:
                continue
            seen.add(normalized)
            compiled.append((term, _run_pattern(normalized, exact=bool(exact_terms and term in exact_terms))))
    compiled.sort(key=lambda item: (-len(item[0]), item[0]))
    return compiled


def _letters_only(text: str) -> str:
    """Normalize a dictionary word that is already plain language."""
    folded = _fold(text)
    letters = []
    for token in _tokenize(folded):
        if token in ("~", "^", "*"):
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
        if ch == "6":
            # 6 is a g/b look-alike, not a separator. Both readings are tried.
            tokens.append("^")
            continue
        if ch == "9":
            tokens.append("g")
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


def _cap_marker(tokens: list[str], marker: str, limit: int, fallback: str) -> list[str]:
    kept = 0
    capped: list[str] = []
    for token in tokens:
        if token == marker:
            kept += 1
            capped.append(marker if kept <= limit else fallback)
        else:
            capped.append(token)
    return capped


def _expand(tokens: list[str], *, fill_wildcards: bool) -> list[str]:
    wildcards = sum(token == "*" for token in tokens)
    if sum(token == "~" for token in tokens) > _MAX_AMBIGUOUS:
        tokens = _cap_marker(tokens, "~", _MAX_AMBIGUOUS, "i")
    if sum(token == "^" for token in tokens) > _MAX_AMBIGUOUS:
        tokens = _cap_marker(tokens, "^", _MAX_AMBIGUOUS, "g")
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
        if token == "^":
            found = []
            for choice in ("g", "b"):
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


def _boundary_form(text: str) -> str:
    """Fold ph→f, but keep a ph that sits on a blocked-word boundary.

    crapheller and scraphoe stay split, because a blocked word ends on the p
    or a blocked word runs from the h to the end. Phoebe and phoenix fold,
    because the h is only the start of an interior lookalike.
    """
    if "ph" not in text:
        return text
    spans: list[tuple[int, int]] = []
    for _term, pattern in _BLOCKED:
        spans.extend(_tight_spans(_match_spans(text, pattern)))
    kept: list[str] = []
    index = 0
    length = len(text)
    while index < length:
        if text.startswith("ph", index):
            on_boundary = any(end == index + 1 for _start, end in spans) or any(
                start == index + 1 and end == length for start, end in spans
            )
            if on_boundary:
                kept.append("ph")
            else:
                kept.append("f")
            index += 2
            continue
        kept.append(text[index])
        index += 1
    return "".join(kept)


def candidates(name: str) -> list[str]:
    found: list[str] = []
    for item in _expand(_tokenize(_fold(name)), fill_wildcards=True):
        boundary = _boundary_form(item)
        found.append(boundary)
        pre_ck = _ph(item)
        if pre_ck != boundary:
            found.append(pre_ck)
        post_ck = _ck(pre_ck)
        if post_ck not in (pre_ck, boundary):
            found.append(post_ck)
    return list(dict.fromkeys(found))


# A staff title still counts when the rest of the name is only padding:
# digits, separators, or one of these affixes. Real names that merely
# contain the same letters (Novak, Modesto) are not reduced to the title.
_STAFF_AFFIXES = ("official", "staff", "team", "real", "bot", "the", "hq")


def _staff_core(name: str) -> str:
    folded = _fold(name)
    pieces: list[tuple[str, str]] = []
    for ch in folded:
        if ch in _SEPARATORS:
            continue
        category = unicodedata.category(ch)
        if category in ("Cf", "Cc") or category.startswith("Z"):
            continue
        if ch == "0":
            pieces.append(("D", "o"))
        elif ch.isdigit() or ch in _AMBIGUOUS:
            mapped = {
                "1": "i",
                "!": "i",
                "|": "i",
                "¡": "i",
                "∣": "i",
                "ǀ": "i",
                "│": "i",
                "2": "",
                "3": "e",
                "4": "a",
                "5": "s",
                "6": "g",
                "7": "t",
                "8": "b",
                "9": "g",
            }.get(ch, "")
            pieces.append(("D", mapped))
        elif ch in _LEET:
            pieces.append(("L", _LEET[ch]))
        elif "a" <= ch <= "z":
            pieces.append(("L", ch))
        elif category.startswith("P") and ch not in _WILDCARDS:
            continue
    while pieces and pieces[0][0] == "D":
        pieces.pop(0)
    while pieces and pieces[-1][0] == "D":
        pieces.pop()
    letters = "".join(value for _kind, value in pieces if value)
    changed = True
    while changed and letters:
        changed = False
        for affix in _STAFF_AFFIXES:
            if letters.startswith(affix) and len(letters) > len(affix):
                letters = letters[len(affix):]
                changed = True
                break
            if letters.endswith(affix) and len(letters) > len(affix):
                letters = letters[: -len(affix)]
                changed = True
                break
    return letters


def _staff_segments(name: str) -> list[str]:
    """Letters between separators. nova_x and nova.support stay two parts."""
    folded = _fold(name)
    parts: list[str] = []
    buf: list[str] = []

    def flush() -> None:
        if buf:
            parts.append("".join(buf))
            buf.clear()

    for ch in folded:
        if ch in _SEPARATORS:
            flush()
            continue
        category = unicodedata.category(ch)
        if category in ("Cf", "Cc") or category.startswith("Z"):
            flush()
            continue
        if ch == "0":
            buf.append("o")
        elif ch.isdigit() or ch in _AMBIGUOUS:
            mapped = {
                "1": "i", "!": "i", "|": "i", "¡": "i", "∣": "i", "ǀ": "i", "│": "i",
                "2": "", "3": "e", "4": "a", "5": "s", "6": "g", "7": "t", "8": "b", "9": "g",
            }.get(ch, "")
            if mapped:
                buf.append(mapped)
        elif ch in _LEET:
            buf.append(_LEET[ch])
        elif "a" <= ch <= "z":
            buf.append(ch)
        elif category.startswith("P"):
            flush()
    flush()
    return parts


def _staff_match(name: str, selected: list[str]) -> str | None:
    selected_set = set(selected)
    for part in _staff_segments(name):
        if part in selected_set:
            return part
        # mods, admins: a staff title plus a plural s.
        stem = part.rstrip("s")
        if stem and stem != part and stem in selected_set:
            return stem
    core = _staff_core(name)
    for item in selected:
        if core == item:
            return item
        # adminn / modd: only extra copies of the title's last letter.
        if core.startswith(item) and core[len(item):] and set(core[len(item):]) == {item[-1]}:
            return item
    return None


def staff_names(override: list[str] | None = None) -> list[str]:
    """Resolved staff names. An explicit list, including an empty one, wins."""
    if override is not None:
        return [item.strip().lower() for item in override if str(item).strip()]
    raw = os.environ.get("NOVA_USERNAME_STAFF_NAMES")
    if raw is None:
        return list(_WORDS["staff"])
    return [part.strip().lower() for part in raw.split(",") if part.strip()]


def _normalized_forms(term: str) -> list[str]:
    letters = _letters_only(term)
    if len(letters) < 3:
        return []
    forms = [_ph(letters)]
    folded = _ck(forms[0])
    if len(folded) >= 3 and folded != forms[0]:
        forms.append(folded)
    return [form for form in forms if len(form) >= 3]


_BLOCKED_FORMS = {form for term in _WORDS["blocked"] for form in _normalized_forms(term)}
# Nika is both a real name and a blocked spelling. A span for it would hide
# nikka and echoesnika, so only the whole name is allowlisted.
_EXACT_ALLOW = {
    form
    for term in _WORDS["allow"]
    for form in _normalized_forms(term)
    if form in _BLOCKED_FORMS
}
_BLOCKED = _compile_terms(_WORDS["blocked"])
_ALLOW = _compile_terms(
    [term for term in _WORDS["allow"] if not any(form in _BLOCKED_FORMS for form in _normalized_forms(term))],
    # Open k+ would let this name cover nikanikki.
    exact_terms={"nikaniki"},
)


def _match_spans(text: str, pattern: re.Pattern[str]) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    start = 0
    while start < len(text):
        match = pattern.search(text, start)
        if not match:
            break
        if match.end() > match.start():
            spans.append((match.start(), match.end()))
            start = match.start() + 1
        else:
            start += 1
    return spans


def _tight_spans(spans: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Drop a match that only exists by swallowing a shorter one."""
    return [
        (start, end)
        for start, end in spans
        if not any(start <= other[0] and other[1] <= end and other != (start, end) for other in spans)
    ]


def _spans_overlap(left: tuple[int, int], right: tuple[int, int]) -> bool:
    return left[0] < right[1] and right[0] < left[1]


def _span_contains(outer: tuple[int, int], inner: tuple[int, int]) -> bool:
    return outer[0] <= inner[0] and inner[1] <= outer[1]


def _blocked_hit(text: str, allow_terms: list[tuple[str, re.Pattern[str]]]) -> str | None:
    """Ignore a blocked hit only when a single allowlist span contains it.

    The allow span has to be the word itself, not a longer match that ate a
    neighbour's letters. A span that shares a letter with another allow word,
    or with a blocked word that sticks out of it, does not excuse anything.
    """
    blocked: list[tuple[int, int, str]] = []
    for term, pattern in _BLOCKED:
        for start, end in _tight_spans(_match_spans(text, pattern)):
            blocked.append((start, end, term))
    if not blocked:
        return None
    allowed: list[tuple[int, int]] = []
    for _term, pattern in allow_terms:
        allowed.extend(_tight_spans(_match_spans(text, pattern)))
    valid: list[tuple[int, int]] = []
    for index, span in enumerate(allowed):
        blocked_ok = all(
            not _spans_overlap(span, (start, end)) or _span_contains(span, (start, end))
            for start, end, _term in blocked
        )
        allow_ok = all(
            not _spans_overlap(span, other)
            or _span_contains(span, other)
            or _span_contains(other, span)
            for other_index, other in enumerate(allowed)
            if other_index != index
        )
        if blocked_ok and allow_ok:
            valid.append(span)
    for start, end, term in blocked:
        if not any(_span_contains(span, (start, end)) for span in valid):
            return term
    return None


def inspect_username(name: str, staff_names_override: list[str] | None = None) -> dict:
    """Return ``allowed``, the kid-safe ``message``, and the internal ``rule``.

    ``term`` is for tests and the read-only audit. Do not show it to children.
    """
    selected_staff = staff_names(staff_names_override)
    staff_targets = {
        _collapse(_digraphs(_letters_only(item))): item
        for item in selected_staff
        if len(_letters_only(item)) >= 4
    }
    staff_term = _staff_match(name, selected_staff)
    if staff_term:
        return {
            "allowed": False,
            "message": USERNAME_REJECTED_MESSAGE,
            "rule": "staff",
            "term": staff_term,
        }

    names = candidates(name)
    if not names:
        return {"allowed": True, "message": None, "rule": None, "term": None}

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
        if candidate in _EXACT_ALLOW:
            continue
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


def public_display_name(name: str) -> str:
    """Name safe to print on a certificate. A blocked name becomes Student."""
    text = str(name or "").strip() or "Student"
    if not is_username_allowed(text):
        return "Student"
    return text
