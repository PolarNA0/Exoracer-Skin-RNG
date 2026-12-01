# Exoracer Skin RNG

Static site (no build step) that rolls random Exoracer skins, tracks a collection
in `localStorage`, and shows per-tier odds.

## Layout

- `index.html` — markup and control layout
- `styles.css` — all styling, tier colours come from `--tier` / `--tier-glow` custom properties
- `app.js` — ES module: data loading, weighted rolls, reveal animation, save/load, collection UI
- `data/skins.json` — the single source of truth for rarities and skins
- `assets/skins/` — locally stored skin images
- `scripts/fetch_images.py` — downloads any `http(s)` image URLs in `data/skins.json`
  into `assets/skins/` and rewrites the paths to local files
- `scripts/build_data.py` — rebuilds `data/skins.json` and `assets/skins/` from the
  upstream sheet and the EWC26 manifest (see Sources)

## Data schema

```json
{
  "game": "Exoracer",
  "tiers": [
    { "id": "common", "name": "Common", "weight": 4800, "color": "#8b93a7", "glow": "rgba(139,147,167,.45)" }
  ],
  "skins": [
    { "id": "red", "name": "Red", "tier": "common", "image": "assets/skins/red.png" }
  ]
}
```

Current pool: 211 skins — Common 16, Rare 121, Epic 19, Legendary 2, EWC26 53.
Tier weights 4800 / 3630 / 400 / 25 / 700 give roughly 50% / 38% / 4.2% / 0.3% /
7.3% of rolls, or 1 in 32 / 318 / 454 / 764 / 723 per skin. `id` is the upstream
slug so it stays stable across rebuilds.

Rules enforced at boot: every `tier` in `skins` must exist in `tiers`, and `id`
must be unique because it is the `localStorage` key for ownership counts. Bump
`SAVE_KEY` in `app.js` whenever ids changed.

Tier weights do not have to total 100 — they are normalised. A skin's chance is
`tier.weight / totalWeight / skinsInTier`, which the UI renders as "1 in N".

## Adding or replacing skins

1. Edit `data/skins.json` (image may be a remote URL).
2. Run `python3 scripts/fetch_images.py` to localise remote images.
3. Trim transparent margins so sprites fill the card and tiles:

```python
from PIL import Image
im = Image.open(path).convert("RGBA")
im.crop(im.getchannel("A").getbbox()).save(path, optimize=True)
```

## Sources

`python3 scripts/build_data.py` pulls both of these and rewrites `data/skins.json`:

1. Google Sheet `1roEPAbp1RKbD0PoqwEt0uaBJTjV2mvgmWFdrL4g0O2U` — every non-EWC
   skin. Columns are `IMAGE()` formula, slug, display name, rarity. Export it as
   xlsx (`/export?format=xlsx`); the CSV export drops column A because the image
   URLs only exist inside `IMAGE()` formulas.
2. `https://exoracer.io/ewc26/skins/manifest.json` — display name to image path for
   the 54 EWC26 team skins, served from `https://exoracer.io/ewc26/skins/<name>.png`.
   Most file names are hyphenated even though the manifest labels use spaces.

`ewc26-fourteen-xs.png` is listed in the manifest but 404s upstream, so the pool
holds 53 EWC26 skins. Re-run the build script if that image ever appears.

## Running

```bash
python3 -m http.server 12000
```

Then open `http://localhost:12000`. Opening `index.html` via `file://` fails
because the skins file is loaded with `fetch`.

## Deployment

Live at https://polarna0.github.io/Exoracer-Skin-RNG/ (repo `PolarNA0/Exoracer-Skin-RNG`).
Pages serves the `gh-pages` branch, which is also the repo's default branch, from `/`.

`master` is the working branch. Publish with:

```bash
git push "https://x-access-token:${GITHUB_TOKEN}@github.com/PolarNA0/Exoracer-Skin-RNG.git" master:gh-pages
```

Paths in `index.html`, `app.js` and `data/skins.json` must stay relative — the site
is served from the `/Exoracer-Skin-RNG/` subpath, so a leading `/` breaks every asset.
The Pages URL is case-sensitive: use the capitalised repo name.
