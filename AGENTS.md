# Exoracer Skin RNG

Static site (no build step) that rolls random Exoracer skins, tracks a collection
in `localStorage`, and shows per-tier odds.

## Layout

- `index.html` — markup and control layout
- `styles.css` — all styling, tier colours come from `--tier` / `--tier-glow` custom properties
- `app.js` — ES module: data loading, weighted rolls, reveal animation, save/load, collection UI,
  account/leaderboard dialogs and the avatar picker
- `account.js` — local accounts: PBKDF2-SHA256 password hashing, session, per-user save keys, avatars
- `storage.js` — `DATA_VERSION`, key prefixing (`key(...)`) and purge of older-version keys
- `admin.js` — admin PIN, rarity overrides (`exoracer-skin-rng:v4:rarity`) and export
- `leaderboard.js` — daily/all-time board, one row per player per day (rarest pull wins)
- `data/skins.json` — skins, tier membership and weights
- `data/rarities.json` — published per-skin `oneIn` overrides, loaded by every visitor
- `scripts/build_rarities.py` — regenerates `data/rarities.json` from tier ranges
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

Tier order is `common, rare, ewc26, epic, legendary` — EWC26 sits between Rare and
Epic on purpose. It drives chip order, admin sorting and `tierIndexById`; saves carry
`tierOrder` so a reorder remaps the stored `rarest` index instead of corrupting it.

Current pool: 211 skins — Common 16, Rare 121, Epic 19, Legendary 2, EWC26 53.
Tier weights 4800 / 3630 / 400 / 25 / 700 give roughly 50% / 38% / 4.2% / 0.3% /
7.3% of rolls, or 1 in 32 / 318 / 454 / 764 / 723 per skin. `id` is the upstream
slug so it stays stable across rebuilds.

Rules enforced at boot: every `tier` in `skins` must exist in `tiers`, and `id`
must be unique because it is the `localStorage` key for ownership counts. Bump the
save key version in `account.js` (`stateKeyFor`) whenever ids changed.

Tier weights do not have to total 100 — they are normalised. By default a skin's
chance is `tier.weight / totalWeight / skinsInTier`, which the UI renders as "1 in N".

`data/rarities.json` holds `{ skins: { id: { oneIn, displayOneIn? } } }`. `oneIn` is
the number players are shown; `displayOneIn` (used by the two legendaries) shows a
different number than the odds. Because the authored numbers do not sum to 1, the
engine scales the whole table by a single factor, so the displayed numbers keep their
relative rarity but are slightly optimistic — e.g. Blue is shown as 1 in 2 and lands
about 37% of the time.

`buildPools()` builds a flat per-skin table (`skinPool`, `oddsBySkin`) rather than
picking a tier first. Skins with a pinned `oneIn` keep exactly that chance; the rest
split `1 - pinnedMass` in proportion to their tier share, so the table always sums to
1. Pins above 90% of the roll mass are scaled down (`PINNED_MASS_CAP`) instead of
starving everything else. With no pins the result is identical to the old formula.

## Accounts, avatars and the leaderboard
Everything is client-side and per-device; there is no backend.

- All keys are built with `key(...)` from `storage.js` and carry `DATA_VERSION`
  (`exoracer-skin-rng:v4:*`). Accounts (`exoracer-skin-rng:accounts:v1`) and the
  session (`exoracer-skin-rng:session:v1`) are version-free so a bump keeps logins.
- Bumping `DATA_VERSION` in `storage.js` wipes every collection, avatar and
  leaderboard row; `purgeOldData()` removes stale keys on boot. That is the reset
  mechanism — do not hand-delete keys.
- Accounts are `{ users: { <lowercased name>: { salt, hash } } }`. The password hash
  is PBKDF2-SHA256, 150k iterations, 16-byte random salt, so `crypto.subtle`
  (https or localhost) is required. This is a profile lock, not real security —
  anyone with devtools can read or edit the store.
- Each profile has its own save at `...:v4:state:<name>`; guests use `...:state:guest`.
  Signing up copies the guest save across once so nobody loses progress.
- Avatars are a skin id at `...:v4:avatar:<name>`. Only unlocked skins can be chosen.
- The board at `...:v4:leaderboard` keeps one row per player per day, scored by the
  1-in-N denominator (bigger = rarer). A later, commoner roll never replaces a better
  one; it only refreshes the avatar. Rows older than 30 days are pruned. It is written
  through an async `submit()` / `top()` API so it can be swapped for a backend.

## Admin

`Admin` is only mounted when the URL has `?dev=1` (`DEV_MODE` in `app.js`); otherwise
the button is removed from the DOM. Do not treat it as access control — `ADMIN_PIN`
ships in `admin.js` and the panel only writes localStorage. It opens a PIN gate, then a
searchable list of all 211 skins. Each row has a tier dropdown and a `1 in N` field.

- The field is prefilled with the skin's *effective* odds, so it doubles as a readout.
  Typing a number pins that chance (`{ oneIn }`); clearing it unpins.
- Changing the tier sets `{ tier }` and clears any pin, since the pin would otherwise
  shadow the new tier's odds.
- Either edit calls `buildPools()` + `refreshOddsDrivenUi()` and rewrites the other
  rows' readouts, because pinning one skin shifts every other skin slightly.

`Export` downloads a full `data/rarities.json` (published entries merged with local
edits) — commit it to change the game for everyone; there is no runtime write path
because Pages is static. `Reset all` clears local edits and restores `skin.baseTier`.

Overrides are per-device only — they are not published by `data/skins.json`, so a
rarity that should apply to everyone must be committed to the data file itself.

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

## Gotchas

- Every `ui.<name>` used in `app.js` must be declared in the `ui` map; a missing
  entry throws inside `openAdmin`-style handlers and the dialog silently never
  opens. Check with a quick `ui.`-usage vs map-key diff after editing.
- Controls placed at the very bottom of the page (footer) are unreliable to click
  in the automated browser harness; keep action buttons in the top bar.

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
