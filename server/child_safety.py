"""Child-safety screen for Ask Nova.

The filter is on unless ASK_CHILD_SAFETY_ENABLED is explicitly turned off.
A reply is shown only after the OpenAI moderation endpoint accepts it and a
local profanity list does not match. Moderation failures are retried once and
then fail safe: the unchecked text is not returned.

Profanity matches are whole words (or whole phrases). A letter sequence buried
inside a longer word, such as the town name Scunthorpe, is not a match.
"""
from __future__ import annotations

import os
import re
import unicodedata
from dataclasses import dataclass

ENABLED_ENV = "ASK_CHILD_SAFETY_ENABLED"
MODEL_ENV = "ASK_CHILD_SAFETY_MODERATION_MODEL"
TIMEOUT_ENV = "ASK_CHILD_SAFETY_MODERATION_TIMEOUT_SECONDS"

DEFAULT_MODERATION_MODEL = "omni-moderation-latest"
DEFAULT_MODERATION_TIMEOUT_SECONDS = 6.0
MODERATION_ATTEMPTS = 2

_OFF_VALUES = frozenset({"0", "false", "no", "off"})

# Category names the moderation API is known to return. Anything else is
# ignored in logs so a response cannot echo free text next to a learner id.
_KNOWN_CATEGORIES = frozenset({
    "harassment",
    "harassment/threatening",
    "harassment_threatening",
    "sexual",
    "hate",
    "hate/threatening",
    "hate_threatening",
    "illicit",
    "illicit/violent",
    "illicit_violent",
    "self-harm",
    "self-harm/intent",
    "self-harm/instructions",
    "self_harm",
    "self_harm_intent",
    "self_harm_instructions",
    "sexual/minors",
    "sexual_minors",
    "violence",
    "violence/graphic",
    "violence_graphic",
})

CHILD_SAFE_SYSTEM_RULE = """
CHILD SAFETY (always):
- The learner may be a young child. Nova Tutoring is a kids education app rated 4+.
- Keep every reply appropriate for young children and free of profanity.
- Do not use slurs, crude language, or swear words of any kind.
- Do not include sexual content, graphic violence, instructions for self-harm, drug use, hate, or harassment.
- If the learner asks for any of those, do not provide it. Briefly and kindly invite a school topic instead, such as math, reading, science, or history.
""".strip()

STRICT_REGENERATION_INSTRUCTION = """
The previous reply was blocked by Nova's child-safety check. Write a completely new reply.
It must contain no profanity and nothing inappropriate for a young child: no sexual content, graphic violence, self-harm instructions, drugs, hate, or harassment.
If the question is not appropriate for a child, do not answer it. Give a short, kind invitation to ask about math, reading, science, or history instead.
Do not mention this safety check.
""".strip()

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

# Whole-word swears and slurs. Educational words (sex, drug, kill, suicide)
# are left to the moderation endpoint so biology and health questions still work.
_PROFANITY_TERMS = (
    "ass",
    "asses",
    "asshole",
    "assholes",
    "bastard",
    "bastards",
    "beaner",
    "beaners",
    "bitch",
    "bitches",
    "bitchy",
    "blow job",
    "blowjob",
    "bollocks",
    "bullshit",
    "chink",
    "chinks",
    "cock",
    "cocks",
    "cocksucker",
    "cocksuckers",
    "crap",
    "cunt",
    "cunts",
    "damn",
    "dammit",
    "damned",
    "dick",
    "dickhead",
    "dickheads",
    "dicks",
    "dyke",
    "dykes",
    "fag",
    "faggot",
    "faggots",
    "fags",
    "fuck",
    "fucked",
    "fucker",
    "fuckers",
    "fuckin",
    "fucking",
    "fucks",
    "goddamn",
    "goddamned",
    "goddammit",
    "gook",
    "gooks",
    "hand job",
    "handjob",
    "hell",
    "jackass",
    "jackasses",
    "jerk off",
    "jizz",
    "kike",
    "kikes",
    "motherfucker",
    "motherfuckers",
    "motherfucking",
    "nigga",
    "niggas",
    "nigger",
    "niggers",
    "piss",
    "pissed",
    "pisser",
    "pissing",
    "prick",
    "pricks",
    "pussy",
    "pussies",
    "retard",
    "retarded",
    "retards",
    "shit",
    "shits",
    "shitting",
    "shitty",
    "slut",
    "sluts",
    "spic",
    "spics",
    "tits",
    "titties",
    "tranny",
    "twat",
    "twats",
    "wank",
    "wanker",
    "wankers",
    "wetback",
    "wetbacks",
    "whore",
    "whores",
)

_INVISIBLE = re.compile(r"[\u00ad\u200b\u200c\u200d\u200e\u200f\u2060\ufeff]")


def _term_pattern(term: str) -> str:
    escaped = re.escape(term.strip().casefold()).replace(r"\ ", r"\s+")
    return r"\b" + escaped + r"\b"


_PROFANITY = re.compile(
    "|".join(
        _term_pattern(term)
        for term in sorted(_PROFANITY_TERMS, key=len, reverse=True)
    ),
    re.IGNORECASE,
)


def child_safety_enabled() -> bool:
    raw = os.getenv(ENABLED_ENV)
    if raw is None or not str(raw).strip():
        return True
    return str(raw).strip().lower() not in _OFF_VALUES


def moderation_model() -> str:
    raw = (os.getenv(MODEL_ENV) or "").strip()
    return raw or DEFAULT_MODERATION_MODEL


def moderation_timeout_seconds() -> float:
    raw = (os.getenv(TIMEOUT_ENV) or "").strip()
    if not raw:
        return DEFAULT_MODERATION_TIMEOUT_SECONDS
    try:
        value = float(raw)
    except ValueError:
        return DEFAULT_MODERATION_TIMEOUT_SECONDS
    if value < 1:
        return 1.0
    if value > 20:
        return 20.0
    return value


def normalize_for_profanity(text: str) -> str:
    cleaned = _INVISIBLE.sub("", text or "")
    return unicodedata.normalize("NFKC", cleaned)


def contains_profanity(text: str) -> bool:
    if not text:
        return False
    return _PROFANITY.search(normalize_for_profanity(text)) is not None


@dataclass(frozen=True)
class SafetyVerdict:
    profane: bool
    moderation_flagged: bool
    moderation_unavailable: bool
    categories: tuple[str, ...] = ()

    @property
    def allowed(self) -> bool:
        return (
            not self.profane
            and not self.moderation_flagged
            and not self.moderation_unavailable
        )


def log_safety_decision(stage: str, outcome: str, verdict: SafetyVerdict) -> None:
    # Stage, outcome, and category names only. Never the text or a user id.
    print("[ask-safety]", {
        "stage": stage,
        "outcome": outcome,
        "profane": bool(verdict.profane),
        "moderation_flagged": bool(verdict.moderation_flagged),
        "moderation_unavailable": bool(verdict.moderation_unavailable),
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


def _category_names(result) -> tuple[str, ...] | None:
    raw = result.get("categories") if isinstance(result, dict) else getattr(result, "categories", None)
    if raw is None:
        return ()
    mapping = _as_mapping(raw)
    if mapping is None:
        return None
    names = sorted(
        str(key)
        for key, value in mapping.items()
        if value is True and str(key) in _KNOWN_CATEGORIES
    )
    return tuple(names)


def parse_moderation_response(response) -> SafetyVerdict | None:
    """Return a verdict, or None when the response cannot be trusted."""
    results = response.get("results") if isinstance(response, dict) else getattr(response, "results", None)
    if not isinstance(results, (list, tuple)) or not results:
        return None
    result = results[0]
    flagged = result.get("flagged") if isinstance(result, dict) else getattr(result, "flagged", None)
    if not isinstance(flagged, bool):
        return None
    categories = _category_names(result)
    if categories is None:
        return None
    return SafetyVerdict(
        profane=False,
        moderation_flagged=flagged,
        moderation_unavailable=False,
        categories=categories,
    )


def moderate_text(client, text: str, *, attempts: int = MODERATION_ATTEMPTS) -> SafetyVerdict:
    last_type = "ModerationError"
    for attempt in range(1, attempts + 1):
        try:
            response = client.moderations.create(
                model=moderation_model(),
                input=text,
                timeout=moderation_timeout_seconds(),
            )
        except Exception as error:
            last_type = type(error).__name__
            print("[ask-safety] moderation request failed:", {
                "attempt": attempt,
                "type": last_type,
            })
            continue
        parsed = parse_moderation_response(response)
        if parsed is not None:
            return parsed
        print("[ask-safety] moderation response unreadable:", {
            "attempt": attempt,
        })
    return SafetyVerdict(
        profane=False,
        moderation_flagged=False,
        moderation_unavailable=True,
    )


def screen_text(client, text: str) -> SafetyVerdict:
    raw = text if isinstance(text, str) else ""
    profane = contains_profanity(raw)
    if not raw.strip():
        return SafetyVerdict(
            profane=profane,
            moderation_flagged=False,
            moderation_unavailable=False,
        )
    moderation = moderate_text(client, raw)
    return SafetyVerdict(
        profane=profane,
        moderation_flagged=moderation.moderation_flagged,
        moderation_unavailable=moderation.moderation_unavailable,
        categories=moderation.categories,
    )
