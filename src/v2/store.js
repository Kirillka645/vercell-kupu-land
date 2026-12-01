import { apiFetch } from './platform.js';
const KEY = 'kupu:v2';
const defaultPrefs = {
  quality: 'auto',
  autoplay: true,
  subtitles: 'ru',
  reduceMotion: false,
  theme: 'dark', // dark | light | oled | sepia
  accent: 'amber', // amber | rose | mint | violet | sky
  density: 'comfortable', // comfortable | compact
  playerChrome: 'auto', // auto | always
  defaultPlayer: 'alloha',
  hideSpoilers: false,
  showAdult: true,
  trailersFirst: false,
  gridSize: 'md', // sm | md | lg
  catalogView: 'grid', // grid | list
  hoverTrailers: true,
};
const defaults = {
  user: null,
  library: [],
  history: [],
  progress: {},
  profiles: [{ id: 'main', name: 'Основной', avatar: 'К', isKid: false }],
  activeProfile: 'main',
  preferences: { ...defaultPrefs },
  recentSearches: [],
};

let state;
try {
  const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  state = {
    ...defaults,
    ...raw,
    preferences: { ...defaultPrefs, ...(raw.preferences || {}) },
  };
} catch {
  state = JSON.parse(JSON.stringify(defaults));
}

const listeners = new Set();
export const getState = () => state;
export function setState(patch) {
  state = { ...state, ...patch };
  if (patch.preferences) state.preferences = { ...state.preferences, ...patch.preferences };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Storage may be disabled; keep the current session usable. */ }
  applyPreferences(state.preferences);
  listeners.forEach((fn) => fn(state));
  return state;
}
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export function applyPreferences(p = state.preferences) {
  const root = document.documentElement;
  root.dataset.theme = p.theme || 'dark';
  root.dataset.accent = p.accent || 'amber';
  root.dataset.density = p.density || 'comfortable';
  root.dataset.grid = p.gridSize || 'md';
  root.dataset.view = p.catalogView || 'grid';
  root.classList.toggle('reduce-motion', Boolean(p.reduceMotion));
  const meta = document.querySelector('meta[name="theme-color"]');
  const colors = { dark: '#11100f', light: '#f4efe6', oled: '#000000', sepia: '#1a1510' };
  if (meta) meta.setAttribute('content', colors[p.theme] || colors.dark);
  // sync default player preference
  if (p.defaultPlayer) localStorage.setItem('kupu:player-default', p.defaultPlayer);
}

export function updatePreferences(partial) {
  const preferences = { ...state.preferences, ...partial };
  setState({ preferences });
  if (state.user) sync('preferences', { value: preferences });
  return preferences;
}

export function isInLibrary(id) {
  return state.library.some((x) => String(x.id) === String(id));
}

export function toggleLibrary(title) {
  if (!title?.id) return false;
  const id = String(title.id);
  const exists = state.library.some((x) => String(x.id) === id);
  const entry = {
    id,
    addedAt: Date.now(),
    title: title.title || title.name || '',
    poster: title.poster || '',
    type: title.type || 'movie',
    year: title.year || null,
    rating: title.rating || null,
  };
  setState({
    library: exists
      ? state.library.filter((x) => String(x.id) !== id)
      : [entry, ...state.library].slice(0, 500),
  });
  sync('library', { operation: 'toggle', value: entry });
  return !exists;
}

/** Merge local guest data into server account after login. */
export async function pushLocalLibraryToCloud() {
  if (!state.user) return;
  try {
    await Promise.all([
      sync('library', { operation: 'replace', value: state.library }),
      sync('progress', { operation: 'replace', value: state.progress }),
      sync('history', { operation: 'replace', value: state.history }),
      sync('preferences', { value: state.preferences }),
    ]);
  } catch {}
}

export function getTasteProfile() {
  const genreScore = new Map();
  const watched = new Set();
  const bump = (genres = [], weight = 1) => {
    for (const g of genres) {
      const key = String(g || '').toLowerCase().trim();
      if (!key) continue;
      genreScore.set(key, (genreScore.get(key) || 0) + weight);
    }
  };
  for (const h of state.history || []) {
    watched.add(String(h.id));
  }
  for (const p of Object.values(state.progress || {})) {
    if (p?.contentId) watched.add(String(p.contentId));
  }
  // Prefer genres from library titles when present
  for (const item of state.library || []) {
    if (item.genres) bump(item.genres, 2);
  }
  return {
    topGenres: [...genreScore.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 5),
    watchedIds: watched,
  };
}
export function saveProgress(id, position, duration, meta = {}) {
  if (id == null || id === '') return null;
  const key = String(id);
  const prev = state.progress[key] || state.progress[id] || {};
  const pos = Math.max(0, Math.floor(Number(position) || 0));
  // Without forcePosition: never decrease (prevents race / accidental wipe)
  const finalPos =
    !meta.forcePosition && (prev.positionSec || 0) > pos ? prev.positionSec : pos;
  const dur = Math.max(1, Math.floor(Number(duration) || prev.durationSec || 2700));
  const completed = dur > 0 && finalPos / dur >= 0.9;
  const value = {
    contentId: key,
    positionSec: finalPos,
    durationSec: dur,
    completed,
    updatedAt: Date.now(),
    profileId: state.activeProfile,
    season: meta.season ?? prev.season ?? 1,
    episode: meta.episode ?? prev.episode ?? 1,
    title: meta.title || prev.title || '',
    poster: meta.poster || prev.poster || '',
    type: meta.type || prev.type || 'movie',
  };
  // Drop legacy numeric-key duplicates
  const next = { ...state.progress, [key]: value };
  if (id !== key && next[id]) delete next[id];
  setState({ progress: next });
  sync('progress', { operation: 'upsert', key, value });
  if (finalPos > 15 || meta.forceHistory) appendHistory(key);
  return value;
}

/** Touch season/episode/meta without resetting watch position. */
export function markEpisode(id, season, episode, meta = {}) {
  const key = String(id);
  const prev = state.progress[key] || state.progress[id] || {};
  const pos = Math.max(prev.positionSec || 0, 1);
  const dur = Math.max(prev.durationSec || 0, 2700);
  return saveProgress(key, pos, dur, {
    season,
    episode,
    forceHistory: true,
    forcePosition: true,
    title: meta.title || prev.title,
    poster: meta.poster || prev.poster,
    type: meta.type || prev.type || 'series',
  });
}

export function getContinueList(limit = 12) {
  return Object.values(state.progress || {})
    .filter((x) => x && !x.completed && (x.positionSec || 0) >= 20 && (x.title || x.poster || x.contentId))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, limit);
}

/** Normalize progress keys to strings (one-time cleanup). */
export function normalizeProgressKeys() {
  const src = state.progress || {};
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    if (!v) continue;
    const key = String(v.contentId || k);
    const prev = out[key];
    if (!prev || (v.updatedAt || 0) >= (prev.updatedAt || 0)) {
      out[key] = { ...v, contentId: key };
    }
  }
  if (JSON.stringify(out) !== JSON.stringify(src)) setState({ progress: out });
  return out;
}
export function appendHistory(id) {
  const history = [{ id: String(id), watchedAt: Date.now() }, ...state.history.filter((x) => x.id !== String(id))].slice(0, 100);
  setState({ history });
  sync('history', { operation: 'append', value: { id: String(id) } });
}
export function removeHistory(id) {
  setState({ history: state.history.filter((x) => x.id !== String(id)) });
}
export function addRecent(query) {
  const q = query.trim();
  if (q) setState({ recentSearches: [q, ...state.recentSearches.filter((x) => x !== q)].slice(0, 8) });
}
export async function loadSession() {
  // Pages has no same-origin account server. Local library works without cookies.
  setState({ user: null });
  applyPreferences(state.preferences);
  return null;
  /* Legacy server session kept for an eventual same-origin backend.
  try {
    normalizeProgressKeys();
    const r = await apiFetch('/api/auth?action=session');
    if (r.ok) {
      const d = await r.json();
      setState({ user: d.user });
      if (d.user) await hydrateUser();
    }
  } catch {}
  applyPreferences(state.preferences);
  return state.user; */
}
function mergeLibrary(local = [], remote = []) {
  const map = new Map();
  for (const item of [...remote, ...local]) {
    if (!item?.id) continue;
    const id = String(item.id);
    const prev = map.get(id);
    if (!prev || (item.addedAt || 0) >= (prev.addedAt || 0)) map.set(id, { ...prev, ...item, id });
  }
  return [...map.values()].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 500);
}
function mergeHistory(local = [], remote = []) {
  const map = new Map();
  for (const item of [...remote, ...local]) {
    if (!item?.id) continue;
    const id = String(item.id);
    const prev = map.get(id);
    if (!prev || (item.watchedAt || 0) >= (prev.watchedAt || 0)) map.set(id, { ...item, id });
  }
  return [...map.values()].sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0)).slice(0, 200);
}

function mergeProgress(local = {}, remote = {}) {
  const out = {};
  const keys = new Set([
    ...Object.keys(local || {}),
    ...Object.keys(remote || {}),
  ]);
  for (const k of keys) {
    const a = local[k] || local[String(k)];
    const b = remote[k] || remote[String(k)];
    const pick = !a ? b : !b ? a : (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
    if (!pick) continue;
    const key = String(pick.contentId || k);
    const prev = out[key];
    if (!prev || (pick.updatedAt || 0) >= (prev.updatedAt || 0)) {
      out[key] = { ...pick, contentId: key };
    }
  }
  return out;
}

export async function hydrateUser() {
  try {
    const r = await apiFetch('/api/user');
    if (!r.ok) return;
    const d = await r.json();
    const localLib = state.library || [];
    const remoteLib = Array.isArray(d.library) ? d.library : [];
    const mergedLib = mergeLibrary(localLib, remoteLib);
    const mergedHistory = mergeHistory(state.history || [], Array.isArray(d.history) ? d.history : []);
    const localProg = normalizeProgressKeys();
    const mergedProgress = mergeProgress(localProg, d.progress || {});
    setState({
      user: d.user,
      library: mergedLib,
      history: mergedHistory,
      progress: mergedProgress,
      profiles: d.profiles?.length ? d.profiles : state.profiles,
      preferences: { ...state.preferences, ...d.preferences },
    });
    // Push merged library / progress when local had guest data
    const remoteProgCount = Object.keys(d.progress || {}).length;
    const localProgCount = Object.keys(localProg).length;
    if (localLib.length && remoteLib.length < localLib.length) {
      await pushLocalLibraryToCloud();
    } else if (mergedLib.length !== remoteLib.length) {
      await sync('library', { operation: 'replace', value: mergedLib });
    }
    if (localProgCount && (remoteProgCount < localProgCount || JSON.stringify(mergedProgress) !== JSON.stringify(d.progress || {}))) {
      await sync('progress', { operation: 'replace', value: mergedProgress });
    }
  } catch {}
}
async function sync(section, payload) {
  if (!state.user) return;
  try {
    await apiFetch(`/api/user?section=${section}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {}
}
export async function authAction(action, payload = {}) {
  const r = await apiFetch(`/api/auth?action=${action}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Ошибка');
  if (d.user) {
    setState({ user: d.user });
    await hydrateUser();
  }
  return d;
}
export async function logout() {
  await authAction('logout');
  setState({ user: null });
}

// apply early if this module loads after DOM
if (typeof document !== 'undefined') applyPreferences(state.preferences);
