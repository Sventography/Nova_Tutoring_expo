"""Build the exact blocked-word list. Run from the repo root:

  python3 scripts/build_variant_list.py

Inputs (committed):
  server/safety_lists/base_words.txt
  server/safety_lists/known_spellings.txt
  server/safety_lists/compound_parts.txt

Allow dictionary, used only to drop generated variants:
  the English 50k fixture, wordfreq's English top 200k, a large English
  word list (WEB2-style; words_alpha when present), the Nordic sample,
  and the given-name and surname/place fixtures.
  Before that union is used, every entry that contains a strong root or
  is itself a base word is removed, so a dictionary's own slang cannot
  delete a real blocked word.

Outputs:
  server/safety_lists/variants.json
  server/safety_lists/dropped_variants.txt
  server/tests/fixtures/english-200k.txt
"""
from __future__ import annotations

import itertools
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LISTS = ROOT / "server" / "safety_lists"
FIXTURES = ROOT / "server" / "tests" / "fixtures"

STRONG_ROOTS = frozenset({
    "fuck", "shit", "cunt", "bitch", "slut", "whore", "ass", "dick", "cock",
    "piss", "twat", "prick", "wank", "arse", "douche", "jizz", "turd", "nigg",
    "faggot",
})
# Short base words that are prefixes of ordinary dictionary words. They stay
# blocked as themselves, but a dictionary word is not removed just because it
# contains them, so spic+es does not keep "spices".
PREFIX_SAFE = frozenset({"spic", "coon", "gook", "kike", "shag", "hoer", "kut", "puta", "puto", "porra"})
LEET_OPTIONS = {
    "a": ("a", "4", "@"),
    "e": ("e", "3"),
    "i": ("i", "1", "!"),
    "o": ("o", "0"),
    "s": ("s", "5", "$"),
    "t": ("t", "7"),
}
SIMPLE_LEET = str.maketrans({"a": "4", "e": "3", "i": "1", "o": "0", "s": "5", "t": "7"})
SUFFIXES = ("", "s", "es", "ed", "er", "ers", "ing", "in", "y", "ies", "ier", "iest")
VOWELS = frozenset("aeiou")
MASKS = ("*", "#", "_")


def read_words(path: Path) -> list[str]:
    if not path.exists():
        return []
    words = []
    for line in path.read_text(encoding="utf-8").splitlines():
        word = line.strip().casefold()
        if word and not word.startswith("#"):
            words.append(word)
    return words


def simple_leet(word: str) -> str:
    return word.translate(SIMPLE_LEET)


def leet_forms(word: str, cap: int = 64) -> list[str]:
    slots = [LEET_OPTIONS.get(char, (char,)) for char in word]
    found = []
    mapped = simple_leet(word)
    if mapped != word:
        found.append(mapped)
    for combo in itertools.product(*slots):
        form = "".join(combo)
        if form == word or form in found:
            continue
        found.append(form)
        if len(found) >= cap:
            break
    return found


def masked_forms(word: str) -> set[str]:
    indexes = [index for index, char in enumerate(word) if char in VOWELS]
    found = set()
    for index in indexes:
        for symbol in MASKS:
            chars = list(word)
            chars[index] = symbol
            found.add("".join(chars))
    if indexes:
        for symbol in MASKS:
            chars = list(word)
            for index in indexes:
                chars[index] = symbol
            found.add("".join(chars))
    return found


def doubled_stem(word: str) -> str | None:
    if len(word) < 3 or word[-1] in VOWELS or word[-1] in "wxy":
        return None
    if word[-2] not in VOWELS:
        return None
    return word + word[-1]


def inflections(word: str) -> set[str]:
    stems = [word]
    doubled = doubled_stem(word)
    if doubled:
        stems.append(doubled)
    found = set()
    for stem in stems:
        for suffix in SUFFIXES:
            if stem is not word and suffix == "":
                continue
            found.add(stem + suffix)
    found.add(word)
    return found


def pig_latin(word: str) -> set[str]:
    if not word or not word.isalpha():
        return set()
    found = {word + "way"}
    if word[0] in VOWELS:
        return found
    index = 0
    while index < len(word) and word[index] not in VOWELS:
        index += 1
    if index == 0 or index == len(word):
        found.add(word + "ay")
        return found
    found.add(word[index:] + word[:index] + "ay")
    return found


def compounds(root: str, parts: set[str]) -> set[str]:
    found = set()
    for part in parts:
        if not part or part == root:
            continue
        found.add(root + part)
        found.add(part + root)
    return found


def load_allow(base: set[str], strong: set[str]) -> set[str]:
    words: set[str] = set()
    for name in ("english-50k.txt", "english-200k.txt", "nordic-sample.txt", "given-names.txt", "names-places.txt"):
        words.update(read_words(FIXTURES / name))
    alpha = Path("/tmp/wordlists/words_alpha.txt")
    if alpha.exists():
        words.update(read_words(alpha))
    try:
        import wordfreq
    except ImportError:
        wordfreq = None
    if wordfreq is not None:
        words.update(word.casefold() for word in wordfreq.top_n_list("en", 200000))
    kept = set()
    for word in words:
        if word in base:
            continue
        if any(root in word for root in strong):
            continue
        kept.add(word)
    return kept


def generate() -> None:
    base = set(read_words(LISTS / "base_words.txt"))
    spellings = read_words(LISTS / "known_spellings.txt")
    parts = set(read_words(LISTS / "compound_parts.txt"))
    phrases = sorted(item for item in spellings if " " in item)
    known = {item for item in spellings if " " not in item}
    strong = set(STRONG_ROOTS) | {word for word in base if len(word) >= 4 and word not in PREFIX_SAFE}

    forms: set[str] = set(base)
    for word in sorted(base):
        forms |= inflections(word)
        if word in STRONG_ROOTS:
            forms |= compounds(word, parts)
        forms.update(leet_forms(word))
        forms |= masked_forms(word)
    protected = set(base) | known
    expanded = set(forms)
    for form in forms:
        if form.isalpha() and len(form) >= 3:
            expanded.add(form[::-1])
            expanded |= pig_latin(form)
    expanded |= protected

    # The 200k fixture is written first so a later rebuild can read it back.
    try:
        import wordfreq
        two_hundred = "\n".join(wordfreq.top_n_list("en", 200000)) + "\n"
        (FIXTURES / "english-200k.txt").write_text(two_hundred, encoding="utf-8")
    except ImportError:
        pass

    allow = load_allow(base, strong)
    dropped = []
    variants = set()
    for form in expanded:
        if form in protected or form not in allow:
            variants.add(form)
        else:
            dropped.append((form, form))

    payload = {
        "variants": sorted(variants),
        "phrases": phrases,
        "squeezeExempt": sorted(
            word for word in allow
            if _squeeze_hits(word, variants) and not _is_repeated_disguise(word, protected)
        ),
    }
    (LISTS / "variants.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    lines = [f"{form}\t{hit}" for form, hit in sorted(dropped)]
    (LISTS / "dropped_variants.txt").write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
    print(
        f"variants {len(payload['variants'])} phrases {len(phrases)} "
        f"dropped {len(dropped)} squeeze-exempt {len(payload['squeezeExempt'])}"
    )


def _is_repeated_disguise(word: str, protected: set[str]) -> bool:
    """fuuuck and shiiit are not dictionary collisions. They still squeeze at runtime."""
    import re
    if not re.search(r"(.)\1{2,}", word):
        return False

    def shorten(keep: int) -> str:
        return re.sub(r"(.)\1{2,}", lambda match: match.group(1) * keep, word)

    return shorten(1) in protected or shorten(2) in protected


def _squeeze_hits(word: str, variants: set[str]) -> bool:
    import re
    if not re.search(r"(.)\1{2,}", word):
        return False

    def shorten(keep: int) -> str:
        return re.sub(r"(.)\1{2,}", lambda match: match.group(1) * keep, word)

    one, two = shorten(1), shorten(2)
    return (one != word and one in variants) or (two != word and two in variants)


if __name__ == "__main__":
    sys.exit(generate() or 0)
