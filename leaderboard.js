import { key } from "./storage.js";

const BOARD_KEY = key("leaderboard");
const KEEP_DAYS = 30;
const MAX_ROWS = 400;

function read() {
  try {
    const parsed = JSON.parse(localStorage.getItem(BOARD_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(rows) {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify(rows));
  } catch {
    /* board is best-effort; a full quota must not break rolling */
  }
}

export function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function prune(rows) {
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  return rows
    .filter((row) => row.at >= cutoff)
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, MAX_ROWS);
}

/**
 * Keeps one row per player per day — only their rarest pull of that day survives.
 * `score` is the 1-in-N denominator, so bigger is rarer.
 */
export async function submit(entry) {
  const at = entry.at || Date.now();
  const row = {
    username: entry.username || "Guest",
    skinId: entry.skinId,
    skinName: entry.skinName,
    tierId: entry.tierId,
    tierName: entry.tierName,
    score: entry.score,
    avatar: entry.avatar || null,
    at,
    day: dayKey(new Date(at)),
  };
  const rows = read();
  const index = rows.findIndex(
    (old) => old.day === row.day && old.username.toLowerCase() === row.username.toLowerCase()
  );
  if (index >= 0) {
    // One row per player per day: keep the rarer pull, but refresh the avatar.
    if (rows[index].score >= row.score) {
      rows[index].avatar = row.avatar;
    } else {
      rows[index] = row;
    }
  } else {
    rows.push(row);
  }
  write(prune(rows));
}

export async function top({ period = "all", limit = 10 } = {}) {
  const rows = prune(read());
  const pool = period === "today" ? rows.filter((row) => row.day === dayKey()) : rows;
  return pool.slice(0, limit);
}

export async function personalBest(username) {
  const rows = prune(read()).filter(
    (row) => row.username.toLowerCase() === String(username || "").toLowerCase()
  );
  return {
    today: rows.find((row) => row.day === dayKey()) || null,
    all: rows[0] || null,
  };
}
