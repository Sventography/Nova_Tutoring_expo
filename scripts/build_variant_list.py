"""Build the exact blocked-word list. Run from the repo root:

  python3 scripts/build_variant_list.py

Inputs (committed):
  server/safety_lists/base_words.txt
  server/safety_lists/known_spellings.txt
  server/safety_lists/compound_parts.txt

Allow dictionary, used only to drop generated variants:
  the committed English 50k fixture, the committed wordfreq top-200k
  fixture, the Nordic sample, and the given-name and surname/place fixtures.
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
# Substitutes only. The original letter is added back when sampling the full space.
LEET_ALTS = {
    "a": ("4", "@"),
    "e": ("3",),
    "i": ("1", "!"),
    "o": ("0",),
    "s": ("5", "$"),
    "t": ("7",),
}
SIMPLE_LEET = str.maketrans({"a": "4", "e": "3", "i": "1", "o": "0", "s": "5", "t": "7"})
# Spaces this small are stored in full. Larger ones keep every fully
# substituted form and every single-letter form, then an even sample.
_LEET_FULL_LIMIT = 256
_LEET_SAMPLE = 64
SUFFIXES = ("", "s", "es", "ed", "er", "ers", "ing", "in", "y", "ies", "ier", "iest")
VOWELS = frozenset("aeiou")
# Hash and underscore masks are not generated. They were about 19k extra
# strings and the client does not need them.
MASKS = ("*",)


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


def leet_forms(word: str) -> list[str]:
    """Fully substituted forms, every single substitution, then an even sample.

    Combination order is not used as the cutoff, so 4$$h0l3 is kept for asshole.
    """
    positions = [index for index, char in enumerate(word) if char in LEET_ALTS]
    if not positions:
        return []
    alt_lists = [LEET_ALTS[word[index]] for index in positions]
    option_lists = [(word[index],) + LEET_ALTS[word[index]] for index in positions]

    def render(choices: tuple[str, ...] | list[str]) -> str:
        chars = list(word)
        for index, choice in zip(positions, choices):
            chars[index] = choice
        return "".join(chars)

    found: list[str] = []
    seen: set[str] = set()

    def add(choices: tuple[str, ...] | list[str]) -> None:
        form = render(choices)
        if form == word or form in seen:
            return
        seen.add(form)
        found.append(form)

    for combo in itertools.product(*alt_lists):
        add(combo)
    for slot, alts in enumerate(alt_lists):
        for alt in alts:
            choices = [word[index] for index in positions]
            choices[slot] = alt
            add(choices)

    total = 1
    for options in option_lists:
        total *= len(options)
    if total <= _LEET_FULL_LIMIT:
        for combo in itertools.product(*option_lists):
            add(combo)
        return found

    samples = min(_LEET_SAMPLE, total)
    indexes = [0] if samples == 1 else [
        round(step * (total - 1) / (samples - 1)) for step in range(samples)
    ]
    for number in indexes:
        decoded: list[str] = []
        value = number
        for options in reversed(option_lists):
            value, remainder = divmod(value, len(options))
            decoded.append(options[remainder])
        decoded.reverse()
        add(decoded)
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
    # Vowel-initial words keep every common ending. Consonant words keep
    # word+"way" plus the moved-cluster form.
    if word[0] in VOWELS:
        return {word + suffix for suffix in ("way", "yay", "hay")}
    found = {word + "way"}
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
    kept = set()
    for word in words:
        if word in base:
            continue
        if any(root in word for root in strong):
            continue
        kept.add(word)
    return kept


def listed_plain(base: set[str], parts: set[str]) -> set[str]:
    plain = set(base)
    for word in base:
        plain |= inflections(word)
        if word in STRONG_ROOTS:
            plain |= compounds(word, parts)
    return plain


def benign_collision_sources(base: set[str], _strong: set[str], plain: set[str], allow: set[str]) -> set[str]:
    """Words whose reverse or pig latin must not be stored as a block.

    The check uses the common 50k list, including words that merely contain
    a strong root, but never a listed base word, inflection, or compound.
    Inflections of the short prefix-safe roots are also sources when the
    allow list still calls them ordinary words. Rare names are not sources.
    """
    common = set(read_words(FIXTURES / "english-50k.txt"))
    sources = set()
    for word in common:
        if not word.isalpha() or len(word) < 3 or word in plain:
            continue
        sources.add(word)
    short = set()
    for word in base:
        if word in PREFIX_SAFE:
            short |= inflections(word)
    for word in short:
        if word in allow and word.isalpha() and len(word) >= 3 and word not in base:
            sources.add(word)
    return sources


def listed_readings(plain: set[str]) -> set[str]:
    """Reverse and pig-latin forms of listed bases, inflections, and compounds.

    These stay on the list even when the same string is also a benign reading.
    """
    readings: set[str] = set()
    for word in plain:
        if not word.isalpha() or len(word) < 3:
            continue
        readings.add(word[::-1])
        readings |= pig_latin(word)
    return readings


def benign_collision_readings(sources: set[str], protected: set[str]) -> set[str]:
    readings: set[str] = set()
    for word in sources:
        readings.add(word[::-1])
        readings |= pig_latin(word)
    readings -= protected
    return readings


def generate() -> None:
    base = set(read_words(LISTS / "base_words.txt"))
    spellings = read_words(LISTS / "known_spellings.txt")
    parts = set(read_words(LISTS / "compound_parts.txt"))
    phrases = sorted(item for item in spellings if " " in item)
    known = {item for item in spellings if " " not in item}
    strong = set(STRONG_ROOTS) | {word for word in base if len(word) >= 4 and word not in PREFIX_SAFE}

    plain = listed_plain(base, parts)
    forms = set(plain)
    for word in plain:
        forms.update(leet_forms(word))
        forms |= masked_forms(word)
    forms = {form for form in forms if "#" not in form and "_" not in form}
    protected = set(base) | known
    allow = load_allow(base, strong)
    # A benign collision can retire a reading only when that reading is not
    # the reverse or pig latin of a listed base word, inflection, or compound.
    benign_readings = benign_collision_readings(
        benign_collision_sources(base, strong, plain, allow),
        protected,
    )
    kept_readings = listed_readings(plain)

    expanded = set(forms)
    skipped: set[tuple[str, str]] = set()
    for form in forms:
        if not (form.isalpha() and len(form) >= 3):
            continue
        rev = form[::-1]
        if rev in benign_readings and rev not in kept_readings:
            skipped.add((rev, "benign-reverse"))
        else:
            expanded.add(rev)
        for pig in pig_latin(form):
            if pig in benign_readings and pig not in kept_readings:
                skipped.add((pig, "benign-piglatin"))
            else:
                expanded.add(pig)
    expanded |= protected
    # Drop a plain form that is only a benign reading. Never drop one that is
    # also the reverse or pig latin of a listed form, including vowel-initial
    # way, yay, and hay forms.
    also_benign = (expanded & benign_readings) - kept_readings
    expanded -= also_benign
    expanded |= protected | kept_readings
    skipped.update((word, "benign-reading") for word in also_benign)
    dropped = []
    variants = set()
    for form in expanded:
        if form in protected or form in kept_readings or form not in allow:
            variants.add(form)
        else:
            dropped.append((form, form))
    dropped.extend(sorted(skipped))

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
