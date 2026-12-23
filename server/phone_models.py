"""Phone models accepted for the phone_case merchandise option.

The Shop list in app/constants/phoneModels.ts is the only list. Trim that
file to match the print-on-demand vendor; this reader follows it.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

_CONSTANTS = (
    Path(__file__).resolve().parents[1] / "app" / "constants" / "phoneModels.ts"
)
_MODELS = re.compile(r"models:\s*\[(.*?)\]", re.S)
_NAME = re.compile(r'"([^"]+)"')


@lru_cache(maxsize=1)
def phone_models() -> frozenset[str]:
    text = _CONSTANTS.read_text(encoding="utf-8")
    names = [
        name
        for block in _MODELS.findall(text)
        for name in _NAME.findall(block)
    ]
    if len(names) != len(set(names)) or not names:
        raise RuntimeError("Phone model list is empty or has duplicates.")
    return frozenset(names)


def is_phone_model(value: str | None) -> bool:
    return bool(value) and value in phone_models()
