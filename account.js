const ACCOUNTS_KEY = "exoracer-skin-rng:accounts:v1";
const SESSION_KEY = "exoracer-skin-rng:session:v1";
const STATE_PREFIX = "exoracer-skin-rng:state:v3:";
const AVATAR_PREFIX = "exoracer-skin-rng:avatar:v1:";
const LEGACY_STATE_KEY = "exoracer-skin-rng:v2";
const ITERATIONS = 150000;
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,16}$/;

const encoder = new TextEncoder();

function readDb() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "null");
    if (parsed && parsed.users && typeof parsed.users === "object") return parsed;
  } catch {
    /* corrupt store falls back to empty */
  }
  return { users: {} };
}

function writeDb(db) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(db));
}

function toBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function derive(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("This browser blocks password hashing — open the site over https");
  }
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    key,
    256
  );
  return toBase64(new Uint8Array(bits));
}

export function normalize(username) {
  return String(username || "").trim().toLowerCase();
}

export function stateKeyFor(username) {
  return STATE_PREFIX + (normalize(username) || "guest");
}

export function getAvatar(username) {
  try {
    return localStorage.getItem(AVATAR_PREFIX + (normalize(username) || "guest"));
  } catch {
    return null;
  }
}

export function setAvatar(username, skinId) {
  const key = AVATAR_PREFIX + (normalize(username) || "guest");
  try {
    if (skinId) localStorage.setItem(key, skinId);
    else localStorage.removeItem(key);
  } catch {
    /* avatar is cosmetic — never block the game */
  }
}

export function currentUser() {
  try {
    const stored = localStorage.getItem(SESSION_KEY);
    if (!stored) return null;
    const record = readDb().users[normalize(stored)];
    return record ? record.username : null;
  } catch {
    return null;
  }
}

export function accountCount() {
  return Object.keys(readDb().users).length;
}

export async function signUp(username, password) {
  const name = String(username || "").trim();
  if (!USERNAME_RE.test(name)) {
    throw new Error("Username needs 3–16 characters: letters, numbers, _ . or -");
  }
  if (String(password || "").length < 6) {
    throw new Error("Password needs at least 6 characters");
  }
  const db = readDb();
  if (db.users[normalize(name)]) throw new Error("That username is already taken");

  const salt = crypto.getRandomValues(new Uint8Array(16));
  db.users[normalize(name)] = {
    username: name,
    salt: toBase64(salt),
    hash: await derive(password, salt),
    createdAt: Date.now(),
  };
  writeDb(db);
  localStorage.setItem(SESSION_KEY, name);
  return name;
}

export async function signIn(username, password) {
  const record = readDb().users[normalize(username)];
  if (!record) throw new Error("No account with that username");
  const hash = await derive(password, fromBase64(record.salt));
  if (hash !== record.hash) throw new Error("Wrong password");
  localStorage.setItem(SESSION_KEY, record.username);
  return record.username;
}

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
}

export function deleteAccount(username) {
  const key = normalize(username);
  const db = readDb();
  delete db.users[key];
  writeDb(db);
  localStorage.removeItem(STATE_PREFIX + key);
  localStorage.removeItem(AVATAR_PREFIX + key);
  if (normalize(currentUser()) === key) signOut();
}

/** Moves pre-accounts progress into the guest profile once, so nobody loses a save. */
export function migrateLegacySave() {
  const guestKey = stateKeyFor(null);
  try {
    const legacy = localStorage.getItem(LEGACY_STATE_KEY);
    if (legacy && !localStorage.getItem(guestKey)) {
      localStorage.setItem(guestKey, legacy);
      localStorage.removeItem(LEGACY_STATE_KEY);
    }
  } catch {
    /* nothing to migrate */
  }
}
