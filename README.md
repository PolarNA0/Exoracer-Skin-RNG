# Exoracer Skin RNG

A fan-made roll-and-collect game for Exoracer skins.

**Play:** https://polarna0.github.io/exoracer-skin-rng/

211 skins across five rarities (Common, Rare, Epic, Legendary, EWC26). Rolls are
weighted per tier, progress is saved in `localStorage`, and the collection grid
tracks how many of each skin you own.

Static site, no build step: `index.html`, `styles.css`, `app.js`, `data/skins.json`
and `assets/skins/`. `python3 scripts/build_data.py` rebuilds the skin pool from
the source spreadsheet and the EWC26 manifest.

Exoracer and its skins belong to Nyan Studio Games. This is an unofficial fan project.
