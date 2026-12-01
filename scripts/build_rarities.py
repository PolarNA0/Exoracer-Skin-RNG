"""Generates data/rarities.json: a fixed per-skin 1-in-N table.

Every number is relative — the game normalises the table so the chances sum to 1.
Re-run to reshuffle the random picks inside each tier's range.
"""

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED = 12345

# (tier, lowest 1-in-N, highest 1-in-N)
RANGES = {
    "common": (10, 100),
    "rare": (100, 5000),
    "ewc26": (500, 1000),
    "epic": (5000, 9000),
    "legendary": (10000, 10000),
}

# Hand-picked starter skins, keyed by id ("default" is the skin named Blue).
FIXED = {
    "default": {"oneIn": 2},
    "green": {"oneIn": 4},
    "red": {"oneIn": 8},
}

# Shown to players instead of the real number.
DISPLAY = {
    "firefox": 1_000_000,
    "icefox": 1_000_000,
}


def main() -> None:
    data = json.loads((ROOT / "data/skins.json").read_text())
    rng = random.Random(SEED)

    skins = {}
    for skin in data["skins"]:
        tier = skin["tier"]
        low, high = RANGES[tier]
        entry = dict(FIXED.get(skin["id"], {"oneIn": rng.randint(low, high)}))
        if skin["id"] in DISPLAY:
            entry["displayOneIn"] = DISPLAY[skin["id"]]
        skins[skin["id"]] = entry

    payload = {
        "note": "Published rarity config. Every visitor loads this file. "
        "Values are relative weights; the game normalises them to 100%.",
        "skins": skins,
    }
    (ROOT / "data/rarities.json").write_text(json.dumps(payload, indent=2) + "\n")

    mass = sum(1 / v["oneIn"] for v in skins.values())
    print(f"{len(skins)} skins, raw mass {mass:.3f}, scale {1 / mass:.3f}")
    for name in ("default", "green", "red", "clown"):
        print(f"  {name:8} 1 in {skins[name]['oneIn']:<6} -> {1 / skins[name]['oneIn'] / mass * 100:5.1f}% of rolls")


if __name__ == "__main__":
    main()
