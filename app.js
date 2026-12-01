import { currentUser, signIn, signUp, signOut, deleteAccount, stateKeyFor, getAvatar, setAvatar } from "./account.js";
import { submit as submitScore, top as topScores, personalBest } from "./leaderboard.js";
import { ADMIN_PIN, countOverrides, exportOverrides, loadOverrides, saveOverrides } from "./admin.js";

// The admin panel is a local authoring tool, not a protected feature: the PIN
// ships in admin.js and anyone can read it. It is only mounted with ?dev=1 so
// visitors never see it, and it can only edit this device's copy of the odds.
const DEV_MODE = new URLSearchParams(location.search).has("dev");
import { purgeOldData } from "./storage.js";

const RECENT_MAX = 14;
const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = (id) => document.getElementById(id);

const ui = {
  stage: $("stage"),
  card: $("card"),
  cardIdle: $("cardIdle"),
  img: $("skinImg"),
  tierChip: $("tierChip"),
  skinName: $("skinName"),
  odds: $("odds"),
  badgeNew: $("badgeNew"),
  badgeDupe: $("badgeDupe"),
  dupeCount: $("dupeCount"),
  rollBtn: $("rollBtn"),
  soundBtn: $("soundBtn"),
  statRolls: $("statRolls"),
  statUnique: $("statUnique"),
  statRarest: $("statRarest"),
  statDupes: $("statDupes"),
  recentStrip: $("recentStrip"),
  clearRecent: $("clearRecent"),
  tierFilters: $("tierFilters"),
  search: $("search"),
  unownedOnly: $("unownedOnly"),
  grid: $("grid"),
  collCount: $("collCount"),
  collTotal: $("collTotal"),
  collPct: $("collPct"),
  progressBar: $("progressBar"),
  progressFill: $("progressFill"),
  resetBtn: $("resetBtn"),
  toast: $("toast"),
  accountBtn: $("accountBtn"),
  boardBtn: $("boardBtn"),
  accountDialog: $("accountDialog"),
  accountTitle: $("accountTitle"),
  accountSub: $("accountSub"),
  authTabs: $("authTabs"),
  authForm: $("authForm"),
  authUser: $("authUser"),
  authPass: $("authPass"),
  authError: $("authError"),
  authSubmit: $("authSubmit"),
  accountBox: $("accountBox"),
  accountName: $("accountName"),
  accountBest: $("accountBest"),
  logoutBtn: $("logoutBtn"),
  deleteAccountBtn: $("deleteAccountBtn"),
  boardDialog: $("boardDialog"),
  boardTabs: $("boardTabs"),
  boardList: $("boardList"),
  boardEmpty: $("boardEmpty"),
  accountAvatar: $("accountAvatar"),
  accountLabel: $("accountLabel"),
  profileAvatar: $("profileAvatar"),
  avatarBtn: $("avatarBtn"),
  avatarDialog: $("avatarDialog"),
  avatarGrid: $("avatarGrid"),
  avatarEmpty: $("avatarEmpty"),
  adminBtn: $("adminBtn"),
  adminDialog: $("adminDialog"),
  adminForm: $("adminForm"),
  adminSub: $("adminSub"),
  adminPin: $("adminPin"),
  adminError: $("adminError"),
  adminBox: $("adminBox"),
  adminList: $("adminList"),
  adminSearch: $("adminSearch"),
  adminExport: $("adminExport"),
  adminReset: $("adminReset"),
  adminNote: $("adminNote"),
};

let data = null;
let tierById = new Map();
let tierIndexById = new Map();
let poolByTier = new Map();
const skinById = new Map();
let oddsBySkin = new Map();
let tierChanceById = new Map();
let skinPool = [];
let poolTotal = 0;
let rarityOverrides = {};
let publishedRarities = {};
const adminInputs = new Map();

const state = {
  rolls: 0,
  counts: {},
  recent: [],
  rarest: -1,
  settings: { sound: true },
};

let rolling = false;
let currentSkin = null;
let audioCtx = null;
const tileRefs = new Map();

/* ------------------------------ persistence ------------------------------ */

let activeUser = null;

function load() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(stateKeyFor(activeUser)) || "null");
  } catch {
    saved = null;
  }
  if (!saved) return;
  state.rolls = Number(saved.rolls) || 0;
  state.counts = saved.counts && typeof saved.counts === "object" ? saved.counts : {};
  state.recent = Array.isArray(saved.recent) ? saved.recent.slice(0, RECENT_MAX) : [];
  state.rarest = Number.isInteger(saved.rarest) ? saved.rarest : -1;
  const order = data.tiers.map((tier) => tier.id);
  if (Array.isArray(saved.tierOrder) && saved.tierOrder.join("|") !== order.join("|")) {
    const previousId = saved.tierOrder[state.rarest];
    const moved = previousId ? tierIndexById.get(previousId) : undefined;
    if (typeof moved === "number") state.rarest = moved;
  }
  state.tierOrder = order;
  state.settings = { ...state.settings, ...(saved.settings || {}) };
}

function save() {
  try {
    localStorage.setItem(stateKeyFor(activeUser), JSON.stringify(state));
  } catch {
    /* storage full or blocked — game still works for this session */
  }
}

function resetState() {
  state.rolls = 0;
  state.counts = {};
  state.recent = [];
  state.rarest = -1;
  state.settings = { sound: true };
}

/* --------------------------------- audio --------------------------------- */

function tone(freq, duration = 0.06, type = "triangle", volume = 0.05, delay = 0) {
  if (!state.settings.sound) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  } catch {
    /* audio is a nice-to-have */
  }
}

const REVEAL_CHORDS = [
  [330],
  [392, 494],
  [440, 554, 660],
  [494, 622, 740],
  [523, 659, 784, 1046],
  [587, 740, 880, 1174],
  [659, 830, 988, 1318, 1568],
];

function playReveal(tierIndex) {
  const notes = REVEAL_CHORDS[Math.min(tierIndex, REVEAL_CHORDS.length - 1)];
  notes.forEach((n, i) => tone(n, 0.16 + tierIndex * 0.03, "triangle", 0.045, i * 0.045));
}

/* -------------------------------- helpers -------------------------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function formatOneIn(p) {
  if (!p || p <= 0) return "—";
  return formatOneInValue(1 / p);
}

function formatOneInValue(n) {
  if (!n || n <= 0) return "—";
  return `1 in ${Math.round(n).toLocaleString("en-US")}`;
}

function applyTierVars(node, tier) {
  node.style.setProperty("--tier", tier.color);
  node.style.setProperty("--tier-glow", tier.glow);
}

function pickSkin() {
  if (!skinPool.length) return data.skins[0];
  let roll = Math.random() * poolTotal;
  for (const entry of skinPool) {
    roll -= entry.p;
    if (roll <= 0) return entry.skin;
  }
  return skinPool[skinPool.length - 1].skin;
}

/* --------------------------------- rolling -------------------------------- */

async function cycleReel() {
  ui.card.classList.add("rolling");
  const frames = 10;
  for (let i = 0; i < frames; i++) {
    const random = data.skins[Math.floor(Math.random() * data.skins.length)];
    ui.img.src = random.image;
    tone(240 + i * 26, 0.03, "square", 0.018);
    await sleep(34 + i * 9);
  }
  ui.card.classList.remove("rolling");
}

function burst(tier, count) {
  for (let i = 0; i < count; i++) {
    const spark = document.createElement("span");
    spark.className = "spark";
    spark.style.setProperty("--spark", tier.color);
    spark.style.left = `${50 + (Math.random() - 0.5) * 26}%`;
    spark.style.top = "42%";
    ui.stage.appendChild(spark);
    const dx = (Math.random() - 0.5) * 460;
    const dy = -(Math.random() * 280 + 40);
    const anim = spark.animate(
      [
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.15)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 600, easing: "cubic-bezier(.2,.7,.3,1)" }
    );
    anim.onfinish = () => spark.remove();
  }
}

function showResult(skin, tier, isNew, count, tierIndex, instant) {
  applyTierVars(ui.card, tier);
  applyTierVars(ui.tierChip, tier);
  applyTierVars(ui.stage.querySelector(".stage-ring"), tier);

  ui.card.classList.remove("is-idle", "pop", "shake", "revealed");
  ui.cardIdle.hidden = true;
  ui.img.hidden = false;
  ui.img.src = skin.image;
  ui.img.alt = skin.name;

  ui.tierChip.textContent = tier.name;
  ui.skinName.textContent = skin.name;
  currentSkin = skin;
  ui.odds.textContent = `${formatOneInValue(displayOneIn(skin))} chance · ${count} owned`;

  ui.badgeNew.hidden = !isNew;
  ui.badgeDupe.hidden = isNew;
  ui.dupeCount.textContent = count;

  if (!instant) {
    void ui.card.offsetWidth;
    ui.card.classList.add(tierIndex >= 3 ? "shake" : "pop", "revealed");
    if (tierIndex >= 2) burst(tier, 14 + tierIndex * 8);
  }
  playReveal(tierIndex);
}

async function roll() {
  if (rolling || !data) return;
  rolling = true;
  ui.rollBtn.disabled = true;

  const skin = pickSkin();
  const tier = tierById.get(skin.tier);
  const tierIndex = tierIndexById.get(tier.id);

  const previous = state.counts[skin.id] || 0;
  state.counts[skin.id] = previous + 1;
  state.rolls += 1;
  if (tierIndex > state.rarest) state.rarest = tierIndex;
  state.recent.unshift({ id: skin.id, name: skin.name, tier: tier.id, isNew: previous === 0 });
  state.recent = state.recent.slice(0, RECENT_MAX);

  const instant = prefersReduced;
  if (!instant) await cycleReel();

  showResult(skin, tier, previous === 0, previous + 1, tierIndex, instant);

  if (tierIndex >= 3) toast(`${tier.name} pull: ${skin.name}!`);

  renderStats();
  pushRecent(state.recent[0]);
  refreshCollection(skin.id);
  save();

  submitScore({
    username: activeUser || "Guest",
    avatar: getAvatar(activeUser),
    skinId: skin.id,
    skinName: skin.name,
    tierId: tier.id,
    tierName: tier.name,
    score: displayOneIn(skin),
    at: Date.now(),
  });
  if (ui.boardDialog.open) renderBoard();

  ui.rollBtn.disabled = false;
  rolling = false;
}

/* -------------------------------- rendering ------------------------------- */

function renderStats() {
  const unique = Object.keys(state.counts).length;
  ui.statRolls.textContent = state.rolls.toLocaleString("en-US");
  ui.statUnique.textContent = `${unique}/${data.skins.length}`;
  ui.statDupes.textContent = Math.max(0, state.rolls - unique).toLocaleString("en-US");

  if (state.rarest >= 0) {
    const tier = data.tiers[state.rarest];
    ui.statRarest.textContent = tier.name;
    ui.statRarest.dataset.empty = "false";
    ui.statRarest.style.color = tier.color;
  } else {
    ui.statRarest.textContent = "—";
    ui.statRarest.dataset.empty = "true";
    ui.statRarest.style.color = "";
  }
}

function makePull(entry, animate) {
  const skin = data.skins.find((s) => s.id === entry.id);
  const tier = tierById.get(entry.tier);
  const node = document.createElement("div");
  node.className = `pull${entry.isNew ? " is-new" : ""}${animate ? " is-fresh" : ""}`;
  applyTierVars(node, tier);
  node.title = `${entry.name} · ${tier.name}`;
  const img = document.createElement("img");
  img.src = skin.image;
  img.alt = entry.name;
  img.loading = "lazy";
  node.append(img);
  return node;
}

function renderRecent() {
  ui.recentStrip.replaceChildren();
  if (!state.recent.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Nothing yet — your last 14 pulls show up here.";
    ui.recentStrip.append(p);
    return;
  }
  for (const entry of state.recent) ui.recentStrip.append(makePull(entry, false));
}

function pushRecent(entry) {
  if (ui.recentStrip.querySelector(".empty")) ui.recentStrip.replaceChildren();
  ui.recentStrip.prepend(makePull(entry, true));
  while (ui.recentStrip.children.length > RECENT_MAX) ui.recentStrip.lastElementChild.remove();
}

const PINNED_MASS_CAP = 0.9;

function tierShare(skin) {
  return tierById.get(skin.tier).weight / poolByTier.get(skin.tier).length;
}

/**
 * Per-skin probability table. Skins pinned to a "1 in N" value keep that chance;
 * the rest split whatever probability is left in proportion to their tier weight.
 */
function buildPools() {
  poolByTier.clear();
  oddsBySkin.clear();
  tierChanceById.clear();
  skinPool = [];
  poolTotal = 0;

  for (const tier of data.tiers) {
    poolByTier.set(tier.id, []);
    tierChanceById.set(tier.id, 0);
  }
  for (const skin of data.skins) {
    const pool = poolByTier.get(skin.tier);
    if (!pool) throw new Error(`Skin "${skin.name}" references unknown tier "${skin.tier}"`);
    pool.push(skin);
  }

  const pinned = new Map();
  let pinnedMass = 0;
  for (const skin of data.skins) {
    const oneIn = overrideFor(skin.id).oneIn;
    if (!Number.isFinite(oneIn) || oneIn <= 0) continue;
    pinned.set(skin.id, 1 / oneIn);
    pinnedMass += 1 / oneIn;
  }
  let shareTotal = 0;
  for (const skin of data.skins) {
    if (!pinned.has(skin.id)) shareTotal += tierShare(skin);
  }

  // With unpinned skins left, keep some mass for them; if every skin is pinned
  // the table just normalises to 1 instead of reserving a share nobody uses.
  const cap = shareTotal > 0 ? PINNED_MASS_CAP : 1;
  const scale = pinnedMass > cap ? cap / pinnedMass : 1;
  const remaining = Math.max(0, 1 - pinnedMass * scale);

  for (const skin of data.skins) {
    const p = pinned.has(skin.id)
      ? pinned.get(skin.id) * scale
      : shareTotal > 0
        ? (remaining * tierShare(skin)) / shareTotal
        : 0;
    if (!(p > 0)) continue;
    oddsBySkin.set(skin.id, p);
    skinPool.push({ skin, p });
    poolTotal += p;
    tierChanceById.set(skin.tier, tierChanceById.get(skin.tier) + p);
  }
}

function renderFilters() {
  ui.tierFilters.replaceChildren();
  buildFilters();
  updateFilterCounts();
}

function buildFilters() {
  const makeChip = (label, value, tier) => {
    const chip = document.createElement("button");
    chip.className = "chip";
    chip.type = "button";
    chip.dataset.filter = value;
    chip.setAttribute("aria-pressed", value === "all" ? "true" : "false");
    if (tier) {
      applyTierVars(chip, tier);
      const dot = document.createElement("span");
      dot.className = "dot";
      chip.append(dot);
      const pool = poolByTier.get(tier.id);
      const tierChance = tierChanceById.get(tier.id) || 0;
      chip.title = `${tier.name}: ${(tierChance * 100).toFixed(2)}% of rolls · ${formatOneIn(tierChance / pool.length)} per skin`;
    }
    const text = document.createElement("span");
    text.textContent = label;
    chip.append(text);
    const count = document.createElement("span");
    count.className = "count";
    count.dataset.countFor = value;
    chip.append(count);
    chip.addEventListener("click", () => {
      ui.tierFilters.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      rebuildGrid();
    });
    return chip;
  };

  ui.tierFilters.append(makeChip("All", "all", null));
  for (const tier of data.tiers) ui.tierFilters.append(makeChip(tier.name, tier.id, tier));
}

function updateFilterCounts() {
  const unique = Object.keys(state.counts).length;
  const allCount = ui.tierFilters.querySelector('[data-count-for="all"]');
  if (allCount) allCount.textContent = `${unique}/${data.skins.length}`;
  for (const tier of data.tiers) {
    const pool = poolByTier.get(tier.id);
    const found = pool.filter((s) => state.counts[s.id]).length;
    const node = ui.tierFilters.querySelector(`[data-count-for="${tier.id}"]`);
    if (node) node.textContent = `${found}/${pool.length}`;
  }
}

function activeTierFilter() {
  const chip = ui.tierFilters.querySelector('.chip[aria-pressed="true"]');
  return chip ? chip.dataset.filter : "all";
}

function makeTile(skin) {
  const tier = tierById.get(skin.tier);
  const count = state.counts[skin.id] || 0;
  const tile = document.createElement("div");
  tile.className = `tile ${count ? "is-found" : "is-locked"}`;
  tile.dataset.skin = skin.id;
  applyTierVars(tile, tier);

  const img = document.createElement("img");
  img.src = skin.image;
  img.alt = count ? skin.name : "Undiscovered skin";
  img.loading = "lazy";
  tile.append(img);

  const name = document.createElement("span");
  name.className = "name";
  name.textContent = skin.name;
  tile.append(name);

  if (count) {
    const badge = document.createElement("span");
    badge.className = "count";
    badge.textContent = `×${count}`;
    tile.append(badge);
  }

  tile.title = count ? `${skin.name} — ${tier.name} · owned ×${count}` : `${tier.name} · not found yet`;
  tileRefs.set(skin.id, tile);
  return tile;
}

function rebuildGrid() {
  tileRefs.clear();
  const query = ui.search.value.trim().toLowerCase();
  const tierFilter = activeTierFilter();
  const onlyUnowned = ui.unownedOnly.checked;
  const fragment = document.createDocumentFragment();
  let shown = 0;

  for (const skin of data.skins) {
    if (tierFilter !== "all" && skin.tier !== tierFilter) continue;
    if (onlyUnowned && state.counts[skin.id]) continue;
    if (query && !skin.name.toLowerCase().includes(query)) continue;
    fragment.append(makeTile(skin));
    shown += 1;
  }

  if (!shown) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No skins match those filters.";
    ui.grid.replaceChildren(empty);
    return;
  }
  ui.grid.replaceChildren(fragment);
}

function refreshCollection(changedSkinId) {
  const unique = Object.keys(state.counts).length;
  const total = data.skins.length;
  const pct = Math.round((unique / total) * 100);
  ui.collCount.textContent = unique;
  ui.collTotal.textContent = total;
  ui.collPct.textContent = `${pct}%`;
  ui.progressFill.style.width = `${pct}%`;
  ui.progressBar.setAttribute("aria-valuenow", String(pct));
  updateFilterCounts();

  const filtersActive = ui.search.value.trim() || ui.unownedOnly.checked || activeTierFilter() !== "all";
  if (filtersActive) {
    rebuildGrid();
    return;
  }

  const tile = tileRefs.get(changedSkinId);
  if (!tile) return;
  const skin = data.skins.find((s) => s.id === changedSkinId);
  const count = state.counts[changedSkinId];
  tile.classList.toggle("is-found", count > 0);
  tile.classList.toggle("is-locked", !count);
  tile.classList.add("just-found");
  setTimeout(() => tile.classList.remove("just-found"), 900);
  const existing = tile.querySelector(".count");
  if (existing) existing.textContent = `×${count}`;
  else {
    const badge = document.createElement("span");
    badge.className = "count";
    badge.textContent = `×${count}`;
    tile.append(badge);
  }
  tile.title = `${skin.name} — ${tierById.get(skin.tier).name} · owned ×${count}`;
}

/* --------------------------------- toasts --------------------------------- */

let toastTimer = null;
function toast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove("show"), 2200);
}

/* -------------------------------- controls -------------------------------- */

function setToggle(button, on, key) {
  button.setAttribute("aria-pressed", String(on));
  state.settings[key] = on;
  save();
}

function resetCard() {
  ui.card.classList.add("is-idle");
  ui.card.classList.remove("pop", "shake", "revealed");
  ui.img.hidden = true;
  ui.cardIdle.hidden = false;
  ui.tierChip.textContent = "Ready";
  ui.skinName.textContent = "Hit roll to start";
  ui.odds.textContent = `${data.skins.length} skins across ${data.tiers.length} rarities`;
  ui.badgeNew.hidden = true;
  ui.badgeDupe.hidden = true;
}

function showLastRoll() {
  if (state.rolls === 0 || !state.recent.length) {
    resetCard();
    return;
  }
  const last = state.recent[0];
  const skin = data.skins.find((entry) => entry.id === last.id);
  const tier = tierById.get(last.tier);
  if (!skin || !tier) {
    resetCard();
    return;
  }
  showResult(skin, tier, last.isNew, state.counts[skin.id] || 1, tierIndexById.get(tier.id), true);
}

/* --------------------------- accounts & board UI --------------------------- */

let authMode = "login";
let boardPeriod = "today";

function avatarSkin(username) {
  const id = getAvatar(username);
  return id ? data.skins.find((skin) => skin.id === id) || null : null;
}

function paintAvatar(img, skin) {
  if (!skin) {
    img.hidden = true;
    img.removeAttribute("src");
    return;
  }
  img.src = skin.image;
  img.alt = "";
  img.hidden = false;
  img.style.setProperty("--tier", tierById.get(skin.tier)?.color || "#2c3448");
}

function renderAccountButton() {
  ui.accountLabel.textContent = activeUser || "Log in";
  ui.accountBtn.classList.toggle("is-in", Boolean(activeUser));
  paintAvatar(ui.accountAvatar, avatarSkin(activeUser));
  paintAvatar(ui.profileAvatar, avatarSkin(activeUser));
}

function openAvatarPicker() {
  const owned = data.skins
    .filter((skin) => state.counts[skin.id])
    .sort((a, b) => tierIndexById.get(b.tier) - tierIndexById.get(a.tier) || a.name.localeCompare(b.name));
  const chosen = getAvatar(activeUser);

  ui.avatarGrid.replaceChildren(
    ...owned.map((skin) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "avatar-option";
      button.title = skin.name;
      button.style.setProperty("--tier", tierById.get(skin.tier)?.color || "#2c3448");
      if (skin.id === chosen) button.classList.add("is-active");
      const img = document.createElement("img");
      img.src = skin.image;
      img.alt = skin.name;
      img.loading = "lazy";
      button.append(img);
      button.addEventListener("click", () => {
        setAvatar(activeUser, skin.id);
        renderAccountButton();
        ui.avatarDialog.close();
        toast(`Avatar set to ${skin.name}`);
      });
      return button;
    })
  );

  ui.avatarEmpty.hidden = owned.length > 0;
  ui.avatarDialog.showModal();
}

function setAuthMode(mode) {
  authMode = mode;
  for (const tab of ui.authTabs.querySelectorAll(".tab")) {
    const on = tab.dataset.mode === mode;
    tab.classList.toggle("is-active", on);
    tab.setAttribute("aria-selected", String(on));
  }
  ui.accountTitle.textContent = mode === "login" ? "Log in" : "Create account";
  ui.authSubmit.textContent = mode === "login" ? "Log in" : "Create account";
  ui.authPass.autocomplete = mode === "login" ? "current-password" : "new-password";
  ui.authError.hidden = true;
}

async function renderAccountBest() {
  if (!activeUser) {
    ui.accountBest.textContent = "";
    return;
  }
  const best = await personalBest(activeUser);
  const parts = [];
  if (best.today) parts.push(`Today: ${best.today.skinName} (1 in ${best.today.score.toLocaleString("en-US")})`);
  if (best.all) parts.push(`All time: ${best.all.skinName} (1 in ${best.all.score.toLocaleString("en-US")})`);
  ui.accountBest.textContent = parts.length ? parts.join(" · ") : "No rolls on the board yet.";
}

function openAccountDialog() {
  const signedIn = Boolean(activeUser);
  renderAccountButton();
  ui.accountBox.hidden = !signedIn;
  ui.authForm.hidden = signedIn;
  ui.authTabs.hidden = signedIn;
  ui.accountSub.hidden = signedIn;
  if (signedIn) {
    ui.accountTitle.textContent = "Your profile";
    ui.accountName.textContent = activeUser;
    renderAccountBest();
  } else {
    setAuthMode("login");
    ui.authForm.reset();
    ui.authUser.value = "";
  }
  ui.accountDialog.showModal();
  if (!signedIn) ui.authUser.focus();
}

function boardTimeLabel(row) {
  const date = new Date(row.at);
  if (boardPeriod === "today") {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function makeBoardRow(row, index) {
  const skin = data.skins.find((entry) => entry.id === row.skinId);
  const tier = tierById.get(row.tierId);
  const li = document.createElement("li");
  li.className = "board-row";
  if (index < 3) li.classList.add("is-podium");
  if (row.username.toLowerCase() === String(activeUser || "guest").toLowerCase()) li.classList.add("is-me");
  if (tier) applyTierVars(li, tier);

  const rank = document.createElement("span");
  rank.className = "board-rank";
  rank.textContent = String(index + 1);

  const thumb = document.createElement("span");
  thumb.className = "board-thumb";
  if (skin) {
    const img = document.createElement("img");
    img.src = skin.image;
    img.alt = row.skinName;
    img.loading = "lazy";
    thumb.append(img);
  }

  const meta = document.createElement("span");
  meta.className = "board-meta";
  const name = document.createElement("span");
  name.className = "board-skin";
  name.textContent = row.skinName;
  const sub = document.createElement("span");
  sub.className = "board-sub";
  const rowAvatar = row.avatar ? data.skins.find((entry) => entry.id === row.avatar) : null;
  if (rowAvatar) {
    const face = document.createElement("img");
    face.className = "board-avatar";
    face.src = rowAvatar.image;
    face.alt = "";
    face.loading = "lazy";
    sub.append(face);
  }
  sub.append(`${row.username} · ${row.tierName} · ${boardTimeLabel(row)}`);
  meta.append(name, sub);

  const score = document.createElement("span");
  score.className = "board-score";
  score.textContent = `1 in ${Number(row.score).toLocaleString("en-US")}`;

  li.append(rank, thumb, meta, score);
  return li;
}

async function renderBoard() {
  const rows = await topScores({ period: boardPeriod, limit: 10 });
  ui.boardList.replaceChildren(...rows.map(makeBoardRow));
  ui.boardEmpty.hidden = rows.length > 0;
  ui.boardEmpty.textContent =
    boardPeriod === "today" ? "Nothing rolled today yet — be the first." : "Nothing here yet — go roll something.";
}

function setBoardPeriod(period) {
  boardPeriod = period;
  for (const tab of ui.boardTabs.querySelectorAll(".tab")) {
    const on = tab.dataset.period === period;
    tab.classList.toggle("is-active", on);
    tab.setAttribute("aria-selected", String(on));
  }
  renderBoard();
}

function adoptGuestSave(username) {
  try {
    const target = stateKeyFor(username);
    if (localStorage.getItem(target)) return;
    const guest = localStorage.getItem(stateKeyFor(null));
    if (guest) localStorage.setItem(target, guest);
  } catch {
    /* nothing to carry over */
  }
}

function applyUser(user) {
  activeUser = user;
  resetState();
  load();
  renderAccountButton();
  renderStats();
  renderRecent();
  rebuildGrid();
  refreshCollection(null);
  showLastRoll();
  ui.soundBtn.setAttribute("aria-pressed", String(state.settings.sound));
}

/* --------------------------------- admin ---------------------------------- */

const ADMIN_FLAG = "exoracer-skin-rng:admin-ok";

function adminUnlocked() {
  try {
    return sessionStorage.getItem(ADMIN_FLAG) === "1";
  } catch {
    return false;
  }
}

function adminNote() {
  const local = countOverrides(rarityOverrides);
  const published = Object.keys(publishedRarities).length;
  if (local) {
    ui.adminNote.textContent = `${local} unpublished change${local === 1 ? "" : "s"} on this device — export data/rarities.json and commit it to apply them for everyone.`;
  } else if (published) {
    ui.adminNote.textContent = `${published} skin${published === 1 ? "" : "s"} set in the published config (data/rarities.json) — these apply to all players.`;
  } else {
    ui.adminNote.textContent = "No published overrides. Type a 1-in-N number or pick a tier.";
  }
}

function refreshOddsDrivenUi() {
  buildPools();
  renderFilters();
  renderStats();
  rebuildGrid();
  refreshCollection(null);
  if (currentSkin) {
    const owned = state.counts[currentSkin.id] || 0;
    ui.odds.textContent = `${formatOneInValue(displayOneIn(currentSkin))} chance · ${owned} owned`;
  }
}

function overrideFor(skinId) {
  const local = rarityOverrides[skinId];
  if (local && Object.keys(local).length) return local;
  return publishedRarities[skinId] || {};
}

function realOneIn(skin) {
  const p = oddsBySkin.get(skin.id);
  return p > 0 ? Math.round(1 / p) : 0;
}

/** What players are shown: the authored number, or the exact odds if unauthored. */
function displayOneIn(skin) {
  const entry = overrideFor(skin.id);
  const shown = entry.displayOneIn || entry.oneIn;
  return Number.isFinite(shown) && shown > 0 ? shown : realOneIn(skin);
}

async function loadPublishedRarities() {
  try {
    const response = await fetch("data/rarities.json", { cache: "no-store" });
    if (!response.ok) return {};
    const parsed = await response.json();
    return parsed && typeof parsed.skins === "object" && parsed.skins ? parsed.skins : {};
  } catch {
    return {};
  }
}

function applyTierOverrides() {
  for (const skin of data.skins) {
    const tierId = overrideFor(skin.id).tier;
    skin.tier = tierId && tierById.has(tierId) ? tierId : skin.baseTier;
  }
}

function effectiveOneIn(skin) {
  const configured = overrideFor(skin.id).oneIn;
  return Number.isFinite(configured) && configured > 0 ? configured : realOneIn(skin);
}

function paintTierSelect(select, skin) {
  select.style.setProperty("--tier", tierById.get(skin.tier).color);
}

function paintOddsInput(input, skin) {
  input.classList.toggle("is-pinned", Boolean(rarityOverrides[skin.id]?.oneIn));
}

function refreshAdminValues() {
  for (const [skinId, input] of adminInputs) {
    if (document.activeElement === input) continue;
    const value = effectiveOneIn(skinById.get(skinId));
    input.value = value ? String(value) : "";
    input.classList.toggle("is-pinned", Boolean(rarityOverrides[skinId]?.oneIn));
  }
}

function commitOverrides(skinId, patch) {
  const next = { ...(rarityOverrides[skinId] || {}), ...patch };
  for (const [field, value] of Object.entries(patch)) {
    if (value === null || value === undefined) delete next[field];
  }
  rarityOverrides = saveOverrides({ ...rarityOverrides, [skinId]: next });
  refreshOddsDrivenUi();
  adminNote();
  refreshAdminValues();
}

function setSkinTier(skin, tierId) {
  skin.tier = tierId;
  commitOverrides(skin.id, { tier: tierId === skin.baseTier ? null : tierId, oneIn: null });
}

function setSkinOdds(skin, oneIn) {
  commitOverrides(skin.id, { oneIn: Number.isFinite(oneIn) && oneIn > 0 ? oneIn : null });
}

function renderAdminList() {
  const query = ui.adminSearch.value.trim().toLowerCase();
  const rows = data.skins
    .filter((skin) => !query || skin.name.toLowerCase().includes(query))
    .slice()
    .sort((a, b) => tierIndexById.get(a.tier) - tierIndexById.get(b.tier) || a.name.localeCompare(b.name));

  adminInputs.clear();

  ui.adminList.replaceChildren(
    ...rows.map((skin) => {
      const row = document.createElement("div");
      row.className = "admin-row";

      const img = document.createElement("img");
      img.src = skin.image;
      img.alt = "";
      img.loading = "lazy";

      const name = document.createElement("span");
      name.className = "admin-name";
      name.textContent = skin.name;

      const select = document.createElement("select");
      select.className = "admin-tier";
      select.setAttribute("aria-label", `${skin.name} tier`);
      for (const tier of data.tiers) {
        const option = document.createElement("option");
        option.value = tier.id;
        option.textContent = tier.name;
        select.append(option);
      }
      select.value = skin.tier;
      paintTierSelect(select, skin);
      select.addEventListener("change", () => {
        setSkinTier(skin, select.value);
        paintTierSelect(select, skin);
      });

      const odds = document.createElement("input");
      odds.type = "number";
      odds.min = "1";
      odds.step = "1";
      odds.className = "admin-odds";
      odds.setAttribute("aria-label", `${skin.name} odds, 1 in N`);
      odds.title = "1 in N — leave empty to use the tier odds";
      paintOddsInput(odds, skin);
      const real = realOneIn(skin);
      if (real && Math.abs(real - effectiveOneIn(skin)) / real > 0.02) {
        odds.title = `Rolls at 1 in ${real.toLocaleString("en-US")} after normalising ${data.skins.length} skins; players see 1 in ${displayOneIn(skin).toLocaleString("en-US")}`;
      }
      odds.addEventListener("change", () => {
        const value = Math.round(Number(odds.value));
        setSkinOdds(skin, Number.isFinite(value) && value > 0 ? value : null);
        paintOddsInput(odds, skin);
      });

      const oddsWrap = document.createElement("label");
      oddsWrap.className = "admin-odds-wrap";
      const oddsPrefix = document.createElement("span");
      oddsPrefix.textContent = "1 in";
      oddsWrap.append(oddsPrefix, odds);

      adminInputs.set(skin.id, odds);
      row.append(img, name, select, oddsWrap);
      return row;
    })
  );

  refreshAdminValues();
}

function showAdmin() {
  ui.adminForm.hidden = true;
  ui.adminSub.textContent = "Rarity edits apply to rolls on this device.";
  ui.adminBox.hidden = false;
  adminNote();
  renderAdminList();
}

function openAdmin() {
  ui.adminError.hidden = true;
  ui.adminPin.value = "";
  if (adminUnlocked()) {
    showAdmin();
  } else {
    ui.adminForm.hidden = false;
    ui.adminBox.hidden = true;
    ui.adminSub.textContent = "Enter the PIN to edit skin rarities.";
  }
  ui.adminDialog.showModal();
  if (!adminUnlocked()) ui.adminPin.focus();
}

function downloadOverrides() {
  const ids = new Set([...Object.keys(publishedRarities), ...Object.keys(rarityOverrides)]);
  const skins = {};
  for (const id of ids) {
    const entry = overrideFor(id);
    if (Object.keys(entry).length) skins[id] = entry;
  }
  const payload = { note: "Published rarity config. Every visitor loads this file.", skins };
  const blob = new Blob([exportOverrides(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "rarity-overrides.json";
  link.click();
  URL.revokeObjectURL(url);
  toast("Overrides exported");
}

function bindEvents() {
  ui.rollBtn.addEventListener("click", () => roll());

  if (DEV_MODE) ui.adminBtn.addEventListener("click", openAdmin);
  else ui.adminBtn.remove();
  ui.adminForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (ui.adminPin.value.trim() !== ADMIN_PIN) {
      ui.adminError.textContent = "Wrong PIN.";
      ui.adminError.hidden = false;
      ui.adminPin.select();
      return;
    }
    try {
      sessionStorage.setItem(ADMIN_FLAG, "1");
    } catch {
      /* session flag is a convenience only */
    }
    showAdmin();
  });
  ui.adminSearch.addEventListener("input", renderAdminList);
  ui.adminReset.addEventListener("click", () => {
    rarityOverrides = saveOverrides({});
    applyTierOverrides();
    refreshOddsDrivenUi();
    renderAdminList();
    adminNote();
    toast("Rarities restored");
  });
  ui.adminExport.addEventListener("click", downloadOverrides);

  ui.soundBtn.addEventListener("click", () => {
    setToggle(ui.soundBtn, !state.settings.sound, "sound");
    if (state.settings.sound) tone(660, 0.08, "triangle", 0.05);
  });

  ui.clearRecent.addEventListener("click", () => {
    state.recent = [];
    renderRecent();
    save();
  });

  ui.search.addEventListener("input", rebuildGrid);
  ui.unownedOnly.addEventListener("change", rebuildGrid);

  ui.resetBtn.addEventListener("click", () => {
    const who = activeUser ? `${activeUser}'s collection` : "your collection";
    if (!window.confirm(`Reset ${who}, rolls and stats? This cannot be undone.`)) return;
    const settings = { ...state.settings };
    resetState();
    state.settings = settings;
    save();
    renderStats();
    renderRecent();
    rebuildGrid();
    refreshCollection(null);
    resetCard();
    toast("Save reset");
  });

  ui.accountBtn.addEventListener("click", openAccountDialog);
  ui.avatarBtn.addEventListener("click", openAvatarPicker);
  ui.boardBtn.addEventListener("click", () => {
    ui.boardDialog.showModal();
    renderBoard();
  });

  for (const tab of ui.authTabs.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.mode));
  }
  for (const tab of ui.boardTabs.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => setBoardPeriod(tab.dataset.period));
  }

  ui.authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    ui.authError.hidden = true;
    ui.authSubmit.disabled = true;
    try {
      let user;
      if (authMode === "signup") {
        user = await signUp(ui.authUser.value, ui.authPass.value);
        adoptGuestSave(user);
      } else {
        user = await signIn(ui.authUser.value, ui.authPass.value);
      }
      applyUser(user);
      ui.accountDialog.close();
      toast(`Signed in as ${user}`);
    } catch (error) {
      ui.authError.textContent = error.message;
      ui.authError.hidden = false;
    } finally {
      ui.authSubmit.disabled = false;
    }
  });

  ui.logoutBtn.addEventListener("click", () => {
    signOut();
    applyUser(null);
    ui.accountDialog.close();
    toast("Logged out — back to guest save");
  });

  ui.deleteAccountBtn.addEventListener("click", () => {
    if (!activeUser) return;
    if (!window.confirm(`Delete "${activeUser}" and their collection? This cannot be undone.`)) return;
    deleteAccount(activeUser);
    applyUser(null);
    ui.accountDialog.close();
    toast("Account deleted");
  });

  window.addEventListener("keydown", (event) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    if (ui.accountDialog.open || ui.boardDialog.open || ui.avatarDialog.open || ui.adminDialog.open) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "BUTTON" || target.tagName === "TEXTAREA")) return;
    event.preventDefault();
    roll();
  });
}

/* ---------------------------------- boot ---------------------------------- */

function preloadImages() {
  const warm = () => {
    for (const skin of data.skins) {
      const img = new Image();
      img.src = skin.image;
    }
  };
  if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 3000 });
  else setTimeout(warm, 800);
}

async function boot() {
  const response = await fetch("data/skins.json");
  if (!response.ok) throw new Error(`Could not load skins.json (${response.status})`);
  data = await response.json();

  for (const tier of data.tiers) {
    tierById.set(tier.id, tier);
    tierIndexById.set(tier.id, data.tiers.indexOf(tier));
  }
  for (const skin of data.skins) {
    skin.baseTier = skin.tier;
    skinById.set(skin.id, skin);
  }
  rarityOverrides = loadOverrides();
  publishedRarities = await loadPublishedRarities();
  applyTierOverrides();
  buildPools();

  purgeOldData();
  activeUser = currentUser();
  load();
  buildFilters();
  renderStats();
  renderRecent();
  rebuildGrid();
  refreshCollection(null);
  bindEvents();


  ui.collTotal.textContent = data.skins.length;
  ui.odds.textContent = `${data.skins.length} skins across ${data.tiers.length} rarities`;

  ui.soundBtn.setAttribute("aria-pressed", String(state.settings.sound));

  renderAccountButton();
  showLastRoll();
  preloadImages();
}

boot().catch((error) => {
  console.error(error);
  ui.skinName.textContent = "Failed to load skins";
  ui.odds.textContent = error.message;
});
