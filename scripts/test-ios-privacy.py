"""Compare the Expo, checked-in and (optionally) freshly generated iOS declarations."""
import json
import plistlib
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
manifest_path = Path("ios/NovaTutoring/PrivacyInfo.xcprivacy")
project_path = Path("ios/NovaTutoring.xcodeproj/project.pbxproj")
expected = json.loads((root / "app.json").read_text())["expo"]["ios"]["privacyManifests"]
rows = expected["NSPrivacyCollectedDataTypes"]
types = [row["NSPrivacyCollectedDataType"] for row in rows]
assert len(types) == len(set(types)), "each data type needs a single declaration"
assert {"NSPrivacyCollectedDataType" + kind for kind in
        ("EmailAddress", "UserID", "PhotosorVideos", "OtherUserContent", "GameplayContent",
         "ProductInteraction", "PurchaseHistory")}.issubset(types), "missing a core collection declaration"
for row in rows:
    assert type(row["NSPrivacyCollectedDataTypeLinked"]) is bool
    assert type(row["NSPrivacyCollectedDataTypeTracking"]) is bool
    assert row["NSPrivacyCollectedDataTypePurposes"]

for project in (root, *map(Path, sys.argv[1:])):
    actual = plistlib.loads((project / manifest_path).read_bytes())
    for key in ("NSPrivacyCollectedDataTypes", "NSPrivacyAccessedAPITypes", "NSPrivacyTracking"):
        assert actual[key] == expected[key], f"{project}: {key} differs from Expo config"
    assert actual.get("NSPrivacyTrackingDomains", []) == expected.get("NSPrivacyTrackingDomains", [])
    assert "PrivacyInfo.xcprivacy in Resources" in (project / project_path).read_text()
print(f"Verified {len(types)} first-party data types and native target resources.")
