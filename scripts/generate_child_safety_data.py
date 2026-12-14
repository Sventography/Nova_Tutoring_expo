"""Write app/_lib/childSafetyData.json from the server child-safety lists.

Python is the source of truth. Run this after changing roots or confusables:

  PYTHONPATH=server python3 scripts/generate_child_safety_data.py
"""
import json
from pathlib import Path

from child_safety import safety_export

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "app" / "_lib" / "childSafetyData.json"


def main() -> None:
    payload = json.dumps(safety_export(), indent=2, sort_keys=True) + "\n"
    if len(payload.encode("utf-8")) > 50_000:
        payload = json.dumps(safety_export(), separators=(",", ":"), sort_keys=True) + "\n"
    TARGET.write_text(payload)
    print(TARGET)


if __name__ == "__main__":
    main()
