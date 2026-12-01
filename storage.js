const APP_PREFIX = "exoracer-skin-rng";

/** Bump this to wipe every save, avatar and leaderboard row on all devices. */
export const DATA_VERSION = "v4";

export const ACCOUNTS_KEY = `${APP_PREFIX}:accounts:v1`;
export const SESSION_KEY = `${APP_PREFIX}:session:v1`;

export function key(...parts) {
  return [APP_PREFIX, DATA_VERSION, ...parts].join(":");
}

/** Drops data written by older versions, keeping accounts and the session. */
export function purgeOldData() {
  const current = `${APP_PREFIX}:${DATA_VERSION}:`;
  const stale = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const name = localStorage.key(i);
      if (!name || !name.startsWith(`${APP_PREFIX}:`)) continue;
      if (name === ACCOUNTS_KEY || name === SESSION_KEY) continue;
      if (name.startsWith(current)) continue;
      stale.push(name);
    }
    stale.forEach((name) => localStorage.removeItem(name));
  } catch {
    /* storage unavailable — nothing to purge */
  }
  return stale.length;
}
