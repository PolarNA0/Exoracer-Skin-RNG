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

## Data schema

```json
{
  "game": "Exoracer",
  "tiers": [
    { "id": "common", "name": "Common", "weight": 44, "color": "#8b93a7", "glow": "rgba(139,147,167,.45)" }
  ],
  "skins": [
    { "id": "skin-001", "name": "Skin 01", "tier": "common", "image": "assets/skins/skin-01.png" }
  ]
}
```

Rules enforced at boot: every `tier` in `skins` must exist in `tiers`, and `id`
must be unique because it is the `localStorage` key for ownership counts.
Tier weights do not have to total 100 — they are normalised. A skin's chance is
`tier.weight / totalWeight / skinsInTier`, which the UI renders as "1 in N".

## Adding or replacing skins

1. Edit `data/skins.json` (image may be a remote URL).
2. Run `python3 scripts/fetch_images.py` to localise remote images.
3. Reload the page. Bump `SAVE_KEY` in `app.js` only if ids change, so old saves
   do not point at missing skins.

## Running

```bash
python3 -m http.server 12000
```

Then open `http://localhost:12000`. Opening `index.html` via `file://` fails
because the skins file is loaded with `fetch`.
