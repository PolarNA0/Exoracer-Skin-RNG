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

Rarities for every skin live in `data/rarities.json`, which every visitor loads, so
a change there applies to all players. Each entry is `{ "oneIn": N }` — the number
shown on the card — plus an optional `displayOneIn` that overrides what players see.

The numbers are relative: the game normalises the whole table so the chances add up
to 100%. `python3 scripts/build_rarities.py` regenerates the table from the ranges in
that script (commons 1-in-10 to 1-in-100, rares 1-in-100 to 1-in-5000, EWC26 1-in-500
to 1-in-1000, epics 1-in-5000 to 1-in-9000, legendaries 1-in-10000) with Blue/Green/Red
fixed at 1-in-2, 1-in-4 and 1-in-8.

Open the page with `?dev=1` (e.g. `…/Exoracer-Skin-RNG/?dev=1`) to reveal **Admin**
in the top bar, then enter the PIN. The panel is hidden from normal visitors and is a
local authoring tool, not a security boundary — the PIN ships in `admin.js`, and edits
only ever change the browser you are using. Each row shows the
skin's tier and its configured **1 in N**. Typing a number or picking a tier previews
the change on this device only (`exoracer-skin-rng:v4:rarity`); **Export** downloads a
complete `data/rarities.json` including that preview, which is how an edit goes live
for everyone. **Reset all** drops local edits.

Saves live under a versioned prefix (`exoracer-skin-rng:v4:*`). Bumping
`DATA_VERSION` in `storage.js` wipes every collection, avatar and leaderboard
entry while keeping accounts.

Exoracer and its skins belong to Nyan Studio Games. This is an unofficial fan project.
