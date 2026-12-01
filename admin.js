import { key } from "./storage.js";

export const ADMIN_PIN = "6741";

const OVERRIDES_KEY = key("rarity");

/** Overrides are `{ [skinId]: { tier?: string, oneIn?: number } }`. */
export function loadOverrides() {
  try {
    const parsed = JSON.parse(localStorage.getItem(OVERRIDES_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveOverrides(map) {
  const clean = {};
  for (const [id, entry] of Object.entries(map)) {
    if (!entry || typeof entry !== "object") continue;
    const next = {};
    if (typeof entry.tier === "string") next.tier = entry.tier;
    if (Number.isFinite(entry.oneIn) && entry.oneIn > 0) next.oneIn = Math.round(entry.oneIn);
    if (Object.keys(next).length) clean[id] = next;
  }
  try {
    if (Object.keys(clean).length) localStorage.setItem(OVERRIDES_KEY, JSON.stringify(clean));
    else localStorage.removeItem(OVERRIDES_KEY);
  } catch {
    /* storage blocked — overrides last for this session only */
  }
  return clean;
}

export function countOverrides(map) {
  return Object.keys(map).length;
}

export function exportOverrides(map) {
  return JSON.stringify(map, null, 2);
}
