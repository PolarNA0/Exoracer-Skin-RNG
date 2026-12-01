import { key } from "./storage.js";

export const ADMIN_PIN = "6741";

const OVERRIDES_KEY = key("rarity");

export function loadOverrides() {
  try {
    const parsed = JSON.parse(localStorage.getItem(OVERRIDES_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeOverrides(map) {
  try {
    if (Object.keys(map).length) localStorage.setItem(OVERRIDES_KEY, JSON.stringify(map));
    else localStorage.removeItem(OVERRIDES_KEY);
  } catch {
    /* storage blocked — overrides last for this session only */
  }
}

/** Stores a rarity change, dropping it when it matches the skin's shipped tier. */
export function setOverride(skinId, tierId, baseTierId) {
  const map = loadOverrides();
  if (tierId === baseTierId) delete map[skinId];
  else map[skinId] = tierId;
  writeOverrides(map);
  return map;
}

export function clearOverrides() {
  writeOverrides({});
}

/** Rewrites `skin.tier` from stored overrides; unknown tiers are ignored. */
export function applyOverrides(skins, tierIds) {
  const map = loadOverrides();
  let applied = 0;
  for (const skin of skins) {
    const override = map[skin.id];
    if (!override || !tierIds.has(override)) continue;
    skin.tier = override;
    applied += 1;
  }
  return applied;
}

export function overrideCount() {
  return Object.keys(loadOverrides()).length;
}

export function exportOverrides() {
  return JSON.stringify(loadOverrides(), null, 2);
}
