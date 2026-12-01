"""Rebuild data/skins.json and assets/skins/ from the upstream sources.

Sources:
  * Google Sheet  1roEPAbp1RKbD0PoqwEt0uaBJTjV2mvgmWFdrL4g0O2U
    Column A holds IMAGE() formulas pointing at the skin PNGs, then slug,
    display name and rarity. CSV export drops column A, so read the xlsx.
  * https://exoracer.io/ewc26/skins/manifest.json for the EWC26 team skins.

Usage: python3 scripts/build_data.py [--skip-images]
"""

import argparse
import html
import io
import json
import os
import re
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

SHEET_ID = "1roEPAbp1RKbD0PoqwEt0uaBJTjV2mvgmWFdrL4g0O2U"
EWC_MANIFEST = "https://exoracer.io/ewc26/skins/manifest.json"
EWC_BASE = "https://exoracer.io/ewc26/"
OUT_DIR = "assets/skins"
DATA_FILE = "data/skins.json"

TIERS = [
    {"id": "common", "name": "Common", "weight": 4800, "color": "#8b93a7", "glow": "rgba(139,147,167,.45)"},
    {"id": "rare", "name": "Rare", "weight": 3630, "color": "#4d9fff", "glow": "rgba(77,159,255,.55)"},
    {"id": "epic", "name": "Epic", "weight": 400, "color": "#b46bff", "glow": "rgba(180,107,255,.6)"},
    {"id": "legendary", "name": "Legendary", "weight": 25, "color": "#ffb300", "glow": "rgba(255,179,0,.65)"},
    {"id": "ewc26", "name": "EWC26", "weight": 700, "color": "#00e5c0", "glow": "rgba(0,229,192,.6)"},
]

SHEET_TIERS = {"COMMON": "common", "RARE": "rare", "EPIC": "epic", "LEGENDARY": "legendary"}
HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch(url, binary=True):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    return data if binary else data.decode("utf-8")


def parse_sheet():
    """Return [(image_url, slug, display_name, tier_id)] in sheet order."""
    raw = fetch(f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=xlsx")
    book = zipfile.ZipFile(io.BytesIO(raw))

    shared = re.findall(r"<si>(.*?)</si>", book.read("xl/sharedStrings.xml").decode(), re.S)
    strings = [html.unescape(re.sub(r"<[^>]+>", "", s)) for s in shared]
    sheet = book.read("xl/worksheets/sheet1.xml").decode()

    rows = []
    for row in re.findall(r"<row[^>]*>(.*?)</row>", sheet, re.S):
        cells = {}
        for match in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*)>(.*?)</c>', row, re.S):
            col, attrs, inner = match.groups()
            image = re.search(r'IMAGE\(&quot;([^&]+)&quot;\)', inner)
            if image:
                cells[col] = image.group(1)
                continue
            if 't="s"' in attrs:
                index = re.search(r"<v>(\d+)</v>", inner)
                cells[col] = strings[int(index.group(1))] if index else ""
            else:
                value = re.search(r"<v>(.*?)</v>", inner)
                cells[col] = value.group(1) if value else ""
        if not cells.get("B"):
            continue
        rarity = cells.get("D", "").strip().upper()
        if rarity not in SHEET_TIERS:
            continue
        rows.append((cells.get("A", ""), cells["B"], cells.get("C", cells["B"]), SHEET_TIERS[rarity]))
    return rows


def parse_ewc():
    """Return [(image_url, id, display_name)] for the EWC26 team skins."""
    manifest = json.loads(fetch(EWC_MANIFEST, binary=False))
    out = []
    for label, rel in manifest.items():
        name = re.sub(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]", "", label).strip(" :")
        slug = "ewc26-" + os.path.splitext(os.path.basename(rel))[0]
        out.append((EWC_BASE + rel, slug, name or label))
    return sorted(out, key=lambda r: r[2].lower())


def download(job):
    url, slug = job
    path = os.path.join(OUT_DIR, slug + ".png")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return slug, "cached"
    try:
        data = fetch(url)
    except Exception as error:
        return slug, str(error)
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        return slug, "not a png"
    with open(path, "wb") as handle:
        handle.write(data)
    return slug, "ok"


def trim(path):
    try:
        from PIL import Image
    except ImportError:
        return
    image = Image.open(path).convert("RGBA")
    box = image.getchannel("A").getbbox()
    if not box:
        return
    left, top, right, bottom = box
    pad = 4
    sprite = image.crop(
        (max(0, left - pad), max(0, top - pad), min(image.width, right + pad), min(image.height, bottom + pad))
    )
    side = max(sprite.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(sprite, ((side - sprite.width) // 2, (side - sprite.height) // 2), sprite)
    canvas.save(path, optimize=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-images", action="store_true", help="only rebuild the JSON")
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)
    sheet = parse_sheet()
    ewc = parse_ewc()
    print(f"sheet: {len(sheet)} skins, ewc26: {len(ewc)} skins")

    if not args.skip_images:
        jobs = [(url, slug) for url, slug, _, _ in sheet] + [(url, slug) for url, slug, _ in ewc]
        with ThreadPoolExecutor(max_workers=12) as pool:
            results = list(pool.map(download, jobs))
        failed = [slug for slug, status in results if status not in ("ok", "cached")]
        for slug in failed:
            print(f"  ! could not download {slug}")
        for slug, status in results:
            if status == "ok":
                trim(os.path.join(OUT_DIR, slug + ".png"))

    skins = [
        {"id": slug, "name": name.strip(), "tier": tier, "image": f"{OUT_DIR}/{slug}.png"}
        for _, slug, name, tier in sheet
    ]
    skins += [
        {"id": slug, "name": name, "tier": "ewc26", "image": f"{OUT_DIR}/{slug}.png"}
        for _, slug, name in ewc
    ]
    skins = [skin for skin in skins if os.path.exists(skin["image"])]

    os.makedirs(os.path.dirname(DATA_FILE), exist_ok=True)
    with open(DATA_FILE, "w", encoding="utf-8") as handle:
        json.dump({"game": "Exoracer", "tiers": TIERS, "skins": skins}, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    print(f"wrote {DATA_FILE} with {len(skins)} skins")


if __name__ == "__main__":
    main()
