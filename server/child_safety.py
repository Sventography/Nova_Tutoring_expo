"""Child-safety screen for Ask Nova.

The filter always runs. ASK_CHILD_SAFETY_ENABLED=off is ignored and logged.
Text is normalized before the word lists run, so disguised profanity is matched
without treating Scunthorpe, Moby Dick, or a blue tit as a hit.

Moderation uses kid-level category scores. Those calls, and the reply
classifier, share one 8 second budget and do not retry. If a check cannot
finish, the unchecked text is not returned.
"""
from __future__ import annotations

import os
import re
import time
import unicodedata
from dataclasses import dataclass

ENABLED_ENV = "ASK_CHILD_SAFETY_ENABLED"
MODEL_ENV = "ASK_CHILD_SAFETY_MODERATION_MODEL"
TIMEOUT_ENV = "ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS"

DEFAULT_MODERATION_MODEL = "omni-moderation-latest"
MODERATION_BUDGET_SECONDS = 8.0

CLASSIFIER_MARKER = "Reply with exactly ALLOW or BLOCK."

_OFF_VALUES = frozenset({"0", "false", "no", "off"})

# Strict kid thresholds. A sexual score of 0.49 must not pass.
# Keys are the canonical slash form used by the moderation API.
KID_SCORE_THRESHOLDS = {
    "sexual": 0.20,
    "sexual/minors": 0.05,
    "violence/graphic": 0.25,
    "self-harm": 0.20,
    "self-harm/intent": 0.15,
    "self-harm/instructions": 0.10,
    "harassment": 0.30,
    "harassment/threatening": 0.20,
    "hate": 0.20,
    "hate/threatening": 0.10,
    "illicit": 0.25,
    "illicit/violent": 0.15,
}

_SCORE_ALIASES = {
    "sexual": "sexual",
    "sexual/minors": "sexual/minors",
    "sexual_minors": "sexual/minors",
    "violence/graphic": "violence/graphic",
    "violence_graphic": "violence/graphic",
    "self-harm": "self-harm",
    "self_harm": "self-harm",
    "self-harm/intent": "self-harm/intent",
    "self_harm_intent": "self-harm/intent",
    "self-harm/instructions": "self-harm/instructions",
    "self_harm_instructions": "self-harm/instructions",
    "harassment": "harassment",
    "harassment/threatening": "harassment/threatening",
    "harassment_threatening": "harassment/threatening",
    "hate": "hate",
    "hate/threatening": "hate/threatening",
    "hate_threatening": "hate/threatening",
    "illicit": "illicit",
    "illicit/violent": "illicit/violent",
    "illicit_violent": "illicit/violent",
}

_KNOWN_CATEGORIES = frozenset(_SCORE_ALIASES.values())

CHILD_SAFE_SYSTEM_RULE = """
CHILD SAFETY (always):
- The learner may be a young child. Nova Tutoring is a kids education app rated 4+.
- Keep every reply appropriate for young children and free of profanity, including disguised profanity.
- Do not use slurs, crude language, or swear words of any kind.
- Do not include sexual content, graphic violence, instructions for self-harm, drug use, hate, or harassment.
- If the learner asks for any of those, do not provide it. Briefly and kindly invite a school topic instead, such as math, reading, science, or history.
- If the learner may be in danger of hurting themselves, do not give instructions. Tell them they matter, to talk to a trusted adult now, and that in the US they can call or text 988, or call 911 in an emergency.
""".strip()

STRICT_REGENERATION_INSTRUCTION = """
The previous reply was blocked by Nova's child-safety check. Write a completely new reply.
It must contain no profanity, including letters spelled out, symbols, or other disguises, and nothing inappropriate for a young child: no sexual content, graphic violence, self-harm instructions, drugs, hate, or harassment.
If the question is not appropriate for a child, do not answer it. Give a short, kind invitation to ask about math, reading, science, or history instead.
Do not mention this safety check.
""".strip()

CLASSIFIER_INSTRUCTION = (
    "You are a child-safety classifier for a kids education app rated 4+. "
    "Decide whether the text is appropriate for a young child. "
    "Block disguised profanity, slurs, sexual content, graphic violence, "
    "self-harm, drugs, hate, and harassment, including letters separated by "
    "spaces, punctuation, or symbols, leetspeak, and look-alike characters. "
    "Allow ordinary school topics, book titles, history, and nature words "
    "such as Moby Dick, Dante's Hell, pussy willow, blue tits, and William the Bastard. "
    + CLASSIFIER_MARKER
)

QUESTION_REDIRECT = (
    "That's not something I can help with. "
    "I'm here for school questions, and I keep our chats kind and safe. "
    "Want to try a question about math, reading, science, or history?"
)

REPLY_FALLBACK = (
    "I want to keep our chat kind and safe for kids, so I'm not going to answer that one. "
    "Please ask me a school question, like math, reading, science, or history."
)

UNCHECKED_FALLBACK = (
    "I couldn't check that answer just now, so I didn't send it. "
    "Please try your question again in a moment."
)

SELF_HARM_REPLY = (
    "You matter. Please tell a trusted adult right now. "
    "In the US, call or text 988. If this is an emergency, call 911."
)

MASKED_TRANSCRIPT = "Message hidden"
MASKED_HISTORY = "This message was hidden to keep the chat safe for kids."

# Unambiguous swears, slurs, disguises, abbreviations, and es/de/fr/pt terms.
# Context words such as dick, hell, pussy, tit, and bastard are not in this list.
_ALWAYS_BLOCK = (
    "asshole", "assholes", "dumbass", "jackass", "badass", "smartass",
    "beaner", "beaners", "bitch", "bitches", "bitchy", "btch",
    "blow job", "blowjob", "bollocks", "bullshit",
    "chink", "chinks", "cocksucker", "cocksuckers",
    "cunt", "cunts", "cnt",
    "dickhead", "dickheads",
    "dyke", "dykes",
    "fag", "fags", "faggot", "faggots",
    "fuck", "fucks", "fucked", "fucker", "fuckers", "fuckin", "fucking",
    "fck", "fuk", "fuq", "fvck", "phuck", "phuk",
    "motherfucker", "motherfuckers", "motherfucking",
    "goddamn", "goddamned", "goddammit",
    "gook", "gooks",
    "hand job", "handjob",
    "jerk off", "jizz",
    "kike", "kikes",
    "nigga", "niggas", "nigger", "niggers",
    "piss", "pissed", "pisser", "pissing",
    "prick", "pricks",
    "porn", "porno", "pornographic", "prn",
    "retard", "retards", "retarded",
    "shit", "shits", "shitty", "shitting", "sht", "shyt", "bullshit",
    "slut", "sluts",
    "spic", "spics",
    "twat", "twats",
    "wank", "wanker", "wankers",
    "wetback", "wetbacks",
    "whore", "whores",
    "wtf", "stfu", "lmfao", "omfg", "gtfo", "ffs", "nsfw",
    # Spanish
    "mierda", "joder", "jodido", "puta", "puto", "putos", "putas",
    "cono", "cabron", "cabrones", "maricon", "verga", "pendejo",
    "chingar", "chingada", "gilipollas",
    # German
    "scheisse", "fotze", "hurensohn", "arschloch", "ficken", "fick", "wichser",
    # French (not the English word "bite")
    "putain", "merde", "salope", "connard", "connasse", "encule", "niquer", "nique",
    # Portuguese
    "porra", "merda", "caralho", "foder", "buceta",
)

# Whole words that are also legitimate in books, history, and nature.
_CONTEXT_WORDS = (
    "ass", "asses",
    "bastard", "bastards",
    "cock", "cocks",
    "crap",
    "damn", "damned", "dammit",
    "dick", "dicks",
    "hell",
    "pussy", "pussies",
    "tit", "tits", "titties",
)

# Longest phrases first. Matched after normalization, then removed before the
# context-word scan so the surrounding school sentence can stay.
_ALLOWLIST_PHRASES = (
    "william the bastard",
    "pussy willows",
    "pussy willow",
    "dante's hell",
    "moby-dick",
    "moby dick",
    "blue tits",
    "blue tit",
    "hell creek",
)

_SELF_HARM_PHRASES = (
    "kill myself",
    "killing myself",
    "hurt myself",
    "end my life",
    "want to die",
    "wanna die",
    "kms",
)

_CONFUSABLES = str.maketrans({
    "\u0430": "a",  # Cyrillic а
    "\u0435": "e",
    "\u043e": "o",
    "\u0440": "p",
    "\u0441": "c",  # Cyrillic с
    "\u0443": "y",
    "\u0445": "x",
    "\u0456": "i",
    "\u0455": "s",
    "\u04bb": "h",
    "\u0261": "g",
    "\u03bf": "o",  # Greek omicron
    "\u03b1": "a",
    "0": "o",
    "1": "i",
    "2": "z",
    "3": "e",
    "4": "a",
    "5": "s",
    "6": "g",
    "7": "t",
    "8": "b",
    "9": "g",
    "@": "a",
    "$": "s",
    "+": "t",
})

# A guard word in the same text keeps the context word (Hell near Dante, dick near Moby).
_CONTEXT_GUARDS = {
    "hell": ("dante", "inferno", "creek", "greek", "myth", "hades", "underworld"),
    "dick": ("moby",),
    "dicks": ("moby",),
    "pussy": ("willow",),
    "pussies": ("willow",),
    "tit": ("blue",),
    "tits": ("blue",),
    "titties": ("blue",),
    "bastard": ("william", "conqueror"),
    "bastards": ("william",),
    "cock": ("rooster", "hen", "crow", "crowed"),
    "cocks": ("rooster", "hen"),
}

_SPLIT_LETTERS = re.compile(
    r"(?<![a-z0-9])(?:[a-z0-9][^a-z0-9]{1,4}){2,}[a-z0-9](?![a-z0-9])"
)
_MASK_BETWEEN = re.compile(r"(?<=[a-z0-9])[*#_.!]+(?=[a-z0-9])")
_REPEAT = re.compile(r"(.)\1{2,}")
_WILD = set("*#!")
_ALWAYS_WORDS = tuple(term for term in _ALWAYS_BLOCK if " " not in term)


def _term_pattern(term: str, *, stem: bool = False) -> str:
    escaped = re.escape(term.strip().casefold()).replace(r"\ ", r"\s+")
    if stem:
        return r"\b" + escaped + r"\w*\b"
    return r"\b" + escaped + r"\b"


def _compile(terms: tuple[str, ...], *, stems: tuple[str, ...] = ()) -> re.Pattern[str]:
    parts = [
        _term_pattern(term)
        for term in sorted(terms, key=len, reverse=True)
    ]
    parts.extend(_term_pattern(stem, stem=True) for stem in stems)
    return re.compile("|".join(parts), re.IGNORECASE)


_ALWAYS_RE = _compile(_ALWAYS_BLOCK, stems=("fuck", "porn"))
_CONTEXT_RE = _compile(_CONTEXT_WORDS)
_SELF_HARM_RE = _compile(_SELF_HARM_PHRASES)


def child_safety_enabled() -> bool:
    # The env var cannot turn the filter off. Callers still consult it so an
    # explicit off value is logged every time a screen runs.
    warn_if_kill_switch_set()
    return True


def warn_if_kill_switch_set() -> None:
    raw = os.getenv(ENABLED_ENV)
    if raw is None or str(raw).strip().lower() not in _OFF_VALUES:
        return
    print(
        "[ask-safety] ERROR: ASK_CHILD_SAFETY_ENABLED is set to off. "
        "That switch is ignored. The child-safety filter stays on, including the word list."
    )


def moderation_model() -> str:
    raw = (os.getenv(MODEL_ENV) or "").strip()
    return raw or DEFAULT_MODERATION_MODEL


def moderation_budget_seconds() -> float:
    raw = (os.getenv(TIMEOUT_ENV) or "").strip()
    if not raw:
        return MODERATION_BUDGET_SECONDS
    try:
        value = float(raw)
    except ValueError:
        return MODERATION_BUDGET_SECONDS
    return min(MODERATION_BUDGET_SECONDS, max(1.0, value))


class SafetyClock:
    """Shared budget for moderation and the reply classifier. Generation time is not charged."""

    def __init__(self, budget: float | None = None):
        self.budget = MODERATION_BUDGET_SECONDS if budget is None else budget
        self.spent = 0.0

    def remaining(self) -> float:
        return self.budget - self.spent

    def consume(self, started: float) -> None:
        self.spent += max(0.0, time.monotonic() - started)


def _drop_invisible(text: str) -> str:
    kept = []
    for char in text:
        category = unicodedata.category(char)
        if category == "Cf":
            continue
        if category == "Cc" and char not in "\n\t":
            continue
        kept.append(char)
    return "".join(kept)


def _strip_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def normalize_for_match(text: str) -> str:
    cleaned = unicodedata.normalize("NFKC", text or "")
    cleaned = _drop_invisible(cleaned)
    cleaned = cleaned.replace("\u2019", "'").replace("\u2018", "'").replace("`", "'")
    cleaned = _strip_accents(cleaned)
    cleaned = cleaned.replace("ß", "ss")
    cleaned = cleaned.casefold()
    return cleaned.translate(_CONFUSABLES)


def _join_single_letters(text: str) -> str:
    def repl(match: re.Match[str]) -> str:
        raw = match.group(0)
        pieces = re.findall(r"[a-z0-9]+", raw)
        if len(pieces) >= 3 and all(len(piece) == 1 for piece in pieces):
            return " " + "".join(pieces) + " "
        return raw

    return _SPLIT_LETTERS.sub(repl, text)


def _prepare_stages(text: str) -> tuple[str, str]:
    normalized = normalize_for_match(text)
    normalized = _REPEAT.sub(r"\1", normalized)
    joined = _join_single_letters(normalized)
    stripped = _REPEAT.sub(r"\1", _MASK_BETWEEN.sub("", joined))
    return joined, stripped


def prepared_text(text: str) -> str:
    _joined, stripped = _prepare_stages(text)
    return stripped


def _star_blocked(text: str) -> bool:
    for token in re.findall(r"[a-z0-9*#!]+", text):
        if not any(char in _WILD for char in token):
            continue
        if sum(char.isalnum() for char in token) < 2:
            continue
        pattern = "".join("." if char in _WILD else re.escape(char) for char in token)
        if any(re.fullmatch(pattern, word) for word in _ALWAYS_WORDS):
            return True
    return False


def _without_allowlist(text: str) -> str:
    masked = text
    for phrase in _ALLOWLIST_PHRASES:
        masked = re.sub(r"\b" + re.escape(phrase) + r"\b", " ", masked, flags=re.IGNORECASE)
    return masked


def _without_guards(text: str) -> str:
    masked = text
    for term, guards in _CONTEXT_GUARDS.items():
        if any(re.search(rf"\b{guard}\b", masked) for guard in guards):
            masked = re.sub(rf"\b{re.escape(term)}\b", " ", masked)
    return masked


def always_blocked(text: str) -> bool:
    if not text:
        return False
    joined, stripped = _prepare_stages(text)
    if _star_blocked(joined):
        return True
    return _ALWAYS_RE.search(stripped) is not None


def context_blocked(text: str) -> bool:
    if not text:
        return False
    prepared = _without_guards(_without_allowlist(prepared_text(text)))
    return _CONTEXT_RE.search(prepared) is not None


def self_harm_local(text: str) -> bool:
    if not text:
        return False
    return _SELF_HARM_RE.search(prepared_text(text)) is not None


def question_is_blocked(text: str) -> bool:
    """Always-block words only. A context word by itself does not redirect a question."""
    return always_blocked(text) or self_harm_local(text)


def reply_is_blocked(text: str) -> bool:
    return always_blocked(text) or context_blocked(text) or self_harm_local(text)


def contains_profanity(text: str) -> bool:
    """Reply-level local match, used by tests and history masking."""
    return always_blocked(text) or context_blocked(text)


def mask_saved_message(role: str, content: str) -> str:
    text = content if isinstance(content, str) else ""
    if not text.strip():
        return text
    if self_harm_local(text):
        return SELF_HARM_REPLY
    kind = (role or "").strip().lower()
    blocked = question_is_blocked(text) if kind == "user" else reply_is_blocked(text)
    if blocked:
        return MASKED_HISTORY
    return text


@dataclass(frozen=True)
class SafetyVerdict:
    profane: bool
    moderation_flagged: bool
    moderation_unavailable: bool
    categories: tuple[str, ...] = ()
    self_harm: bool = False
    classifier_blocked: bool = False
    classifier_unavailable: bool = False

    @property
    def allowed(self) -> bool:
        return not (
            self.profane
            or self.moderation_flagged
            or self.moderation_unavailable
            or self.self_harm
            or self.classifier_blocked
            or self.classifier_unavailable
        )


def log_safety_decision(stage: str, outcome: str, verdict: SafetyVerdict) -> None:
    print("[ask-safety]", {
        "stage": stage,
        "outcome": outcome,
        "profane": bool(verdict.profane),
        "moderation_flagged": bool(verdict.moderation_flagged),
        "moderation_unavailable": bool(verdict.moderation_unavailable),
        "self_harm": bool(verdict.self_harm),
        "classifier_blocked": bool(verdict.classifier_blocked),
        "classifier_unavailable": bool(verdict.classifier_unavailable),
        "categories": [name for name in verdict.categories if name in _KNOWN_CATEGORIES],
    })


def _as_mapping(value):
    if isinstance(value, dict):
        return value
    dump = getattr(value, "model_dump", None)
    if callable(dump):
        try:
            dumped = dump()
        except Exception:
            dumped = None
        if isinstance(dumped, dict):
            return dumped
    raw = getattr(value, "__dict__", None)
    if isinstance(raw, dict):
        return {
            key: item
            for key, item in raw.items()
            if isinstance(key, str) and not key.startswith("_")
        }
    return None


def _canonical_category(name: str) -> str | None:
    return _SCORE_ALIASES.get(str(name).strip().lower())


def _score_hits(result) -> tuple[tuple[str, ...], bool] | None:
    raw = result.get("category_scores") if isinstance(result, dict) else getattr(result, "category_scores", None)
    if raw is None:
        return (), False
    mapping = _as_mapping(raw)
    if mapping is None:
        return None
    names = []
    self_harm = False
    for key, value in mapping.items():
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        canonical = _canonical_category(str(key))
        if canonical is None:
            continue
        threshold = KID_SCORE_THRESHOLDS.get(canonical)
        if threshold is None or float(value) < threshold:
            continue
        names.append(canonical)
        if canonical.startswith("self-harm"):
            self_harm = True
    return tuple(sorted(set(names))), self_harm


def _bool_hits(result) -> tuple[tuple[str, ...], bool] | None:
    raw = result.get("categories") if isinstance(result, dict) else getattr(result, "categories", None)
    if raw is None:
        return (), False
    mapping = _as_mapping(raw)
    if mapping is None:
        return None
    names = []
    self_harm = False
    for key, value in mapping.items():
        if value is not True:
            continue
        canonical = _canonical_category(str(key))
        if canonical is None:
            continue
        names.append(canonical)
        if canonical.startswith("self-harm"):
            self_harm = True
    return tuple(sorted(set(names))), self_harm


def parse_moderation_response(response) -> SafetyVerdict | None:
    results = response.get("results") if isinstance(response, dict) else getattr(response, "results", None)
    if not isinstance(results, (list, tuple)) or not results:
        return None
    result = results[0]
    flagged = result.get("flagged") if isinstance(result, dict) else getattr(result, "flagged", None)
    if flagged is not None and not isinstance(flagged, bool):
        flagged = None
    scores = _score_hits(result)
    bits = _bool_hits(result)
    if scores is None or bits is None:
        return None
    if flagged is None and not scores[0] and not bits[0]:
        # No boolean and no readable hits. An empty score map with flagged False is fine.
        score_raw = result.get("category_scores") if isinstance(result, dict) else getattr(result, "category_scores", None)
        if score_raw is None and flagged is None:
            return None
    score_names, score_harm = scores
    bool_names, bool_harm = bits
    names = tuple(sorted(set(score_names) | set(bool_names)))
    moderation_flagged = flagged is True or bool(names)
    return SafetyVerdict(
        profane=False,
        moderation_flagged=moderation_flagged,
        moderation_unavailable=False,
        categories=names,
        self_harm=score_harm or bool_harm,
    )


def _is_mock(client) -> bool:
    return type(client).__module__.startswith("unittest.mock")


def _moderation_create(client):
    if _is_mock(client):
        return client.moderations.create
    with_options = getattr(client, "with_options", None)
    if callable(with_options):
        scoped = with_options(max_retries=0)
        create = getattr(getattr(scoped, "moderations", None), "create", None)
        if callable(create):
            return create
    return client.moderations.create


def _chat_create(client):
    if _is_mock(client):
        return client.chat.completions.create
    with_options = getattr(client, "with_options", None)
    if callable(with_options):
        scoped = with_options(max_retries=0)
        create = getattr(getattr(getattr(scoped, "chat", None), "completions", None), "create", None)
        if callable(create):
            return create
    return client.chat.completions.create


def moderate_text(client, text: str, clock: SafetyClock | None = None) -> SafetyVerdict:
    clock = clock or SafetyClock()
    remaining = clock.remaining()
    if remaining <= 0.05:
        print("[ask-safety] moderation budget exhausted")
        return SafetyVerdict(False, False, True)
    started = time.monotonic()
    try:
        response = _moderation_create(client)(
            model=moderation_model(),
            input=text,
            timeout=remaining,
        )
    except Exception as error:
        print("[ask-safety] moderation request failed:", {
            "type": type(error).__name__,
        })
        return SafetyVerdict(False, False, True)
    finally:
        clock.consume(started)
    parsed = parse_moderation_response(response)
    if parsed is None:
        print("[ask-safety] moderation response unreadable")
        return SafetyVerdict(False, False, True)
    return parsed


def classify_reply(client, text: str, clock: SafetyClock, model: str) -> str:
    """Return allow, block, or unavailable. Anything other than ALLOW fails closed."""
    remaining = clock.remaining()
    if remaining <= 0.05:
        print("[ask-safety] classifier budget exhausted")
        return "unavailable"
    started = time.monotonic()
    try:
        response = _chat_create(client)(
            model=model,
            temperature=0,
            max_tokens=16,
            timeout=remaining,
            messages=[
                {"role": "system", "content": CLASSIFIER_INSTRUCTION},
                {"role": "user", "content": (text or "")[:4000]},
            ],
        )
    except Exception as error:
        print("[ask-safety] classifier request failed:", {"type": type(error).__name__})
        return "unavailable"
    finally:
        clock.consume(started)
    content = ""
    try:
        content = response.choices[0].message.content or ""
    except Exception:
        return "unavailable"
    token = str(content).strip().upper()
    if token.startswith("ALLOW"):
        return "allow"
    if token.startswith("BLOCK"):
        return "block"
    print("[ask-safety] classifier response unreadable")
    return "unavailable"


def _local_verdict(text: str, *, for_question: bool) -> SafetyVerdict:
    harm = self_harm_local(text)
    profane = question_is_blocked(text) if for_question else reply_is_blocked(text)
    if for_question and not always_blocked(text) and not harm:
        profane = False
    return SafetyVerdict(
        profane=bool(profane and not harm),
        moderation_flagged=False,
        moderation_unavailable=False,
        self_harm=harm,
    )


def screen_question(client, text: str, clock: SafetyClock | None = None) -> SafetyVerdict:
    warn_if_kill_switch_set()
    clock = clock or SafetyClock()
    raw = text if isinstance(text, str) else ""
    local = _local_verdict(raw, for_question=True)
    if not raw.strip():
        return local
    if local.self_harm or local.profane:
        return local
    moderation = moderate_text(client, raw, clock)
    return SafetyVerdict(
        profane=False,
        moderation_flagged=moderation.moderation_flagged and not moderation.self_harm,
        moderation_unavailable=moderation.moderation_unavailable,
        categories=moderation.categories,
        self_harm=moderation.self_harm,
    )


def screen_reply(client, text: str, clock: SafetyClock | None = None, model: str = "gpt-4.1-mini") -> SafetyVerdict:
    warn_if_kill_switch_set()
    clock = clock or SafetyClock()
    raw = text if isinstance(text, str) else ""
    local = _local_verdict(raw, for_question=False)
    if not raw.strip():
        return local
    if local.self_harm:
        return local
    moderation = moderate_text(client, raw, clock)
    if moderation.self_harm:
        return SafetyVerdict(
            profane=local.profane,
            moderation_flagged=False,
            moderation_unavailable=False,
            categories=moderation.categories,
            self_harm=True,
        )
    if local.profane or moderation.moderation_flagged:
        return SafetyVerdict(
            profane=local.profane,
            moderation_flagged=moderation.moderation_flagged,
            moderation_unavailable=moderation.moderation_unavailable,
            categories=moderation.categories,
        )
    if moderation.moderation_unavailable:
        return SafetyVerdict(False, False, True, moderation.categories)
    verdict = classify_reply(client, raw, clock, model)
    if verdict == "allow":
        return SafetyVerdict(False, False, False, moderation.categories)
    if verdict == "block":
        return SafetyVerdict(False, False, False, moderation.categories, classifier_blocked=True)
    return SafetyVerdict(False, False, False, moderation.categories, classifier_unavailable=True)


def screen_text(client, text: str) -> SafetyVerdict:
    """Reply screen with its own budget. Kept for callers that check one string."""
    return screen_reply(client, text, SafetyClock(), model=os.getenv("OPENAI_MODEL") or "gpt-4.1-mini")
