#!/usr/bin/env python3
"""Download remote skin images into assets/skins/ and rewrite data/skins.json.

Usage:
    python3 scripts/fetch_images.py [--data data/skins.json] [--force]

Every skin whose "image" starts with http(s) is downloaded, saved under
assets/skins/<skin id>.<ext>, and the "image" field is replaced with the
local relative path. Already-downloaded files are skipped unless --force.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USER_AGENT = "Mozilla/5.0 (compatible; exoracer-skin-rng/1.0)"


def guess_ext(url: str, content_type: str | None) -> str:
    path = urllib.parse.urlparse(url).path
    ext = os.path.splitext(path)[1].lower()
    if ext in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"}:
        return ext
    if content_type:
        guessed = mimetypes.guess_extension(content_type.split(";")[0].strip())
        if guessed:
            return ".jpg" if guessed == ".jpe" else guessed
    return ".png"


def download(skin: dict, out_dir: str, force: bool) -> tuple[str, str]:
    skin_id = skin["id"]
    url = skin["image"]
    for ext in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"):
        candidate = os.path.join(out_dir, skin_id + ext)
        if os.path.exists(candidate) and not force:
            return skin_id, os.path.relpath(candidate, ROOT)

    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read()
        ext = guess_ext(url, response.headers.get("Content-Type"))

    path = os.path.join(out_dir, skin_id + ext)
    with open(path, "wb") as handle:
        handle.write(body)
    return skin_id, os.path.relpath(path, ROOT)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=os.path.join(ROOT, "data", "skins.json"))
    parser.add_argument("--force", action="store_true", help="re-download existing files")
    parser.add_argument("--workers", type=int, default=8)
    args = parser.parse_args()

    with open(args.data, encoding="utf-8") as handle:
        data = json.load(handle)

    out_dir = os.path.join(ROOT, "assets", "skins")
    os.makedirs(out_dir, exist_ok=True)

    pending = [s for s in data["skins"] if str(s.get("image", "")).startswith("http")]
    if not pending:
        print("Nothing to download: every skin already points at a local file.")
        return 0

    failures = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(download, skin, out_dir, args.force): skin for skin in pending}
        for index, future in enumerate(futures, 1):
            skin = futures[future]
            try:
                skin_id, path = future.result()
            except Exception as error:  # noqa: BLE001 - report and keep going
                failures.append((skin.get("name", "?"), str(error)))
                continue
            skin["image"] = path.replace(os.sep, "/")
            print(f"[{index}/{len(pending)}] {skin['name']} -> {skin['image']}")

    with open(args.data, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    if failures:
        print(f"\n{len(failures)} image(s) failed:", file=sys.stderr)
        for name, error in failures:
            print(f"  - {name}: {error}", file=sys.stderr)
        return 1

    print(f"\nSaved {len(pending)} image(s) to assets/skins/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
