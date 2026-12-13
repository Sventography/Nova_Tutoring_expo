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
    TARGET.write_text(json.dumps(safety_export(), indent=2, sort_keys=True) + "\n")
    print(TARGET)


if __name__ == "__main__":
    main()
