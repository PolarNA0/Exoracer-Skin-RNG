# Exoracer Skin RNG

A fan-made roll-and-collect game for Exoracer skins.

**Play:** https://polarna0.github.io/Exoracer-Skin-RNG/

211 skins across five rarities (Common, Rare, Epic, Legendary, EWC26). Rolls are
weighted per tier, progress is saved in `localStorage`, and the collection grid
tracks how many of each skin you own.

You can also make a local account (username + password) to keep a separate
collection, pick any unlocked skin as your profile picture, and compete on the
leaderboard for the rarest pull of the day and of all time.

Static site, no build step: `index.html`, `styles.css`, `app.js`, `account.js`,
`leaderboard.js`, `admin.js`, `storage.js`, `data/skins.json` and `assets/skins/`.
`python3 scripts/build_data.py` rebuilds the skin pool from the source
spreadsheet and the EWC26 manifest.

Accounts, avatars and the leaderboard are stored in the browser, so they are
per-device. Passwords are hashed with PBKDF2-SHA256 (150k iterations) before
being saved.

## Admin

Open **Admin** in the top bar and enter the PIN to edit any skin. Each row shows
the skin's tier and its live odds as **1 in N**, and you can change either: type a
number to pin that exact chance, or pick a different tier to use that tier's odds.
Pinned odds win over the tier, and the remaining skins are renormalised so the total
is always 100%. Changes apply to rolls on the current device and are saved under
`exoracer-skin-rng:v4:rarity`. **Export** downloads them as `rarity-overrides.json`
for baking into `data/skins.json`, and **Reset all** restores the shipped values.

Saves live under a versioned prefix (`exoracer-skin-rng:v4:*`). Bumping
`DATA_VERSION` in `storage.js` wipes every collection, avatar and leaderboard
entry while keeping accounts.

Exoracer and its skins belong to Nyan Studio Games. This is an unofficial fan project.
