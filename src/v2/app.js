import { titles, collections, genresList, KP_GENRES, getTitle, getCollection, rememberTitle, rememberTitles } from './data.js';
import { catalogAdapter, playerSourcesAdapter, analytics, isPlaceholderOverview, asItems, normalizeTrailerEmbed } from './adapters.js';
import { PLAYER_NAMES } from './player-sources.js';
import {
  TV_GENRES_FALLBACK,
  fetchTvList,
  fetchTvGrouped,
  fetchTvChannel,
  proxiedStreamUrl,
  genreLabel,
} from './tv-channels.js';
import {
  getState,
  setState,
  toggleLibrary,
  isInLibrary,
  saveProgress,
  markEpisode,
  getContinueList,
  addRecent,
  loadSession,
  authAction,
  logout,
  updatePreferences,
  applyPreferences,
} from './store.js';
import { adminRoute, bindAdmin, isAdminClient, loadPublicSiteFlags } from './admin-ui.js';

const YEAR_NOW = new Date().getFullYear();
const YEAR_CHIPS = [
  { v: '', l: 'Все годы' },
  { v: `${YEAR_NOW}-${YEAR_NOW}`, l: String(YEAR_NOW) },
  { v: `${YEAR_NOW - 1}-${YEAR_NOW}`, l: `${YEAR_NOW - 1}–${YEAR_NOW}` },
  { v: '2020-2029', l: '2020-е' },
  { v: '2010-2019', l: '2010-е' },
  { v: '2000-2009', l: '2000-е' },
  { v: '1990-1999', l: '90-е' },
  { v: '1980-1989', l: '80-е' },
  { v: '1970-1979', l: '70-е' },
  { v: '1900-1969', l: 'до 70-х' },
];
const COUNTRY_CHIPS = [
  { v: '', l: 'Все страны' },
  { v: 'Россия', l: 'Россия' },
  { v: 'США', l: 'США' },
  { v: 'Великобритания', l: 'Великобритания' },
  { v: 'Франция', l: 'Франция' },
  { v: 'Корея Южная', l: 'Корея' },
  { v: 'Япония', l: 'Япония' },
  { v: 'Индия', l: 'Индия' },
];
const AGE_CHIPS = [
  { v: '', l: 'Любой возраст' },
  { v: '0-6', l: '0+' },
  { v: '0-12', l: 'до 12' },
  { v: '12-16', l: '12–16' },
  { v: '16-18', l: '16+' },
  { v: '18-21', l: '18+' },
];
const DURATION_CHIPS = [
  { v: '', l: 'Любая длина' },
  { v: '0-90', l: 'до 90 мин' },
  { v: '90-120', l: '1.5–2 ч' },
  { v: '120-999', l: '2 ч+' },
];
const MOOD_PRESETS = [
  { v: 'company', l: 'Для компании', icon: 'users', hint: 'Лёгкое и весёлое' },
  { v: 'alone', l: 'Один', icon: 'moon', hint: 'Драмы и настроение' },
  { v: 'kids', l: 'С детьми', icon: 'sparkles', hint: 'Мульты 0–12' },
];
const RATING_CHIPS = [
  { v: '', l: 'Любой рейтинг' },
  { v: '7', l: 'от 7.0' },
  { v: '7.5', l: 'от 7.5' },
  { v: '8', l: 'от 8.0' },
  { v: '8.5', l: 'от 8.5' },
];
const GRID_SIZE_META = {
  sm: { label: 'Компакт', title: 'Маленькие карточки — больше на экране' },
  md: { label: 'Комфорт', title: 'Средний размер карточек' },
  lg: { label: 'Крупно', title: 'Крупные постеры' },
};

const app = document.querySelector('#app');
const toastEl = document.querySelector('#toast');
let playerTimer = null;
let heroTimer = null;
let heroProgressRaf = null;
let routeToken = 0;
let navDepth = Number(sessionStorage.getItem('kupu:depth') || 0) || 0;
let filtersOpen = false;
let infiniteIO = null;
let infiniteCtrl = null;
const PAGE_SIZE = 24;

/** Inline SVG icon set (stroke, 24 viewBox) */
const SVG_ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="7" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/><rect x="13" y="13" width="7" height="7" rx="1.2"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="5" cy="7" r="1.2" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1.2" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.5L6 20V5a1 1 0 0 1 1-1z"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 19.5c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>',
  users: '<circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.4"/><path d="M3.5 18.5c1.2-3 3.3-4.5 5.5-4.5s4.3 1.5 5.5 4.5"/><path d="M15 18.5c.6-1.8 1.9-3 3.5-3 1.2 0 2.2.5 3 1.6"/>',
  play: '<path d="M9 7.5v9l8-4.5z" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  star: '<path d="m12 3.5 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.8 7.2 18.4l.9-5.4L4.2 9.2l5.4-.8z"/>',
  back: '<path d="M14 6 8 12l6 6"/><path d="M8 12h10"/>',
  chevronLeft: '<path d="M14 6 8 12l6 6"/>',
  chevronRight: '<path d="M10 6l6 6-6 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M4.9 6.5l1.6 1.6M17.5 15.9l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.9 17.5l1.6-1.6M17.5 8.1l1.6-1.6"/>',
  history: '<path d="M4.5 12a7.5 7.5 0 1 0 2-5.1"/><path d="M4.5 5.5v4h4"/><path d="M12 8v4.5l3 1.8"/>',
  close: '<path d="M7 7l10 10M17 7 7 17"/>',
  filter: '<path d="M4 6h16l-6 7.2V19l-4-1.5v-4.3z"/>',
  share: '<circle cx="18" cy="6" r="2.2"/><circle cx="6" cy="12" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 12.8 16 16.6M16 7.4 8 11.2"/>',
  check: '<path d="m5.5 12.5 4 4 9-9.5"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7.5 7.5 6 7.5-6"/>',
  pause: '<path d="M8 6v12M16 6v12" stroke-width="2.4"/>',
  volume: '<path d="M5 10h3l4-3.5v11L8 14H5z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M17.8 7.2a6 6 0 0 1 0 9.6"/>',
  full: '<path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"/>',
  moon: '<path d="M16.5 3.8A8.2 8.2 0 1 0 20.2 15 6.5 6.5 0 0 1 16.5 3.8z"/>',
  sparkles: '<path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2z"/><path d="m18.5 13 .7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7z"/><path d="m5.5 14 .6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6z"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.2" fill="currentColor" stroke="none"/>',
  cloud: '<path d="M7.5 17.5h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-1.5A3.8 3.8 0 0 0 7.5 17.5z"/>',
  film: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9h17M3.5 15h17M8 5v4M12 5v4M16 5v4M8 15v4M12 15v4M16 15v4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
  all: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, cls = '') => {
  const path = SVG_ICONS[n];
  if (!path) return `<span class="i ${cls}" aria-hidden="true"></span>`;
  return `<span class="i i-svg i-${n} ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>`;
};
function showToast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => (toastEl.hidden = true), 2500);
}

/** Smart parent path for the current route (used by Esc / back button). */
function parentPath(path = location.pathname) {
  const seg = path.split('/').filter(Boolean);
  const q = location.search;
  if (path.startsWith('/tv/watch/')) return '/tv';
  if (path.startsWith('/watch/')) {
    const id = seg[1];
    const t = getTitle(id);
    return `/${t?.type === 'series' ? 'series' : 'movie'}/${id}`;
  }
  if (['movie', 'series'].includes(seg[0])) return '/catalog';
  if (seg[0] === 'collection') return '/catalog';
  if (seg[0] === 'settings') {
    if (seg[1] && seg[1] !== 'appearance') return '/settings/appearance';
    return getState().user ? '/profile' : '/';
  }
  if (['login', 'register', 'forgot-password', 'reset-password', 'verify-email'].includes(seg[0]) || path.startsWith('/auth/'))
    return '/';
  if (path === '/search' && q.includes('q=')) return '/search';
  if (path === '/search') return '/';
  if (path === '/catalog' && q) return '/catalog';
  if (['/catalog', '/top', '/new', '/watchlist', '/favorites', '/history', '/continue', '/profile', '/profiles', '/about'].includes(path))
    return '/';
  if (seg[0] === 'legal') return '/about';
  if (path !== '/') return '/';
  return null;
}

function go(path, { replace = false } = {}) {
  closeCmdk();
  filtersOpen = false;
  if (replace) {
    history.replaceState({ kupu: true }, '', path);
  } else {
    history.pushState({ kupu: true }, '', path);
    navDepth += 1;
    sessionStorage.setItem('kupu:depth', String(navDepth));
  }
  sessionStorage.setItem('kupu:nav', '1');
  render({ soft: true });
  scrollTo({ top: 0, behavior: getState().preferences?.reduceMotion ? 'auto' : 'instant' });
}

function goBack() {
  closeCmdk();
  // Close mobile filters first
  const filters = document.querySelector('#filters');
  if (filters?.classList.contains('is-open') || filtersOpen) {
    filters?.classList.remove('is-open');
    document.querySelector('#filtersBackdrop')?.classList.remove('is-open');
    const bd = document.querySelector('#filtersBackdrop');
    if (bd) bd.hidden = true;
    document.querySelector('#filterToggle')?.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('filters-open');
    filtersOpen = false;
    return;
  }
  // Exit fullscreen
  if (document.fullscreenElement) {
    document.exitFullscreen?.();
    return;
  }
  const parent = parentPath();
  if (parent === null) {
    // already home
    return;
  }
  // Prefer real history when we navigated inside the app (popstate adjusts depth)
  if (navDepth > 0 && sessionStorage.getItem('kupu:nav') === '1') {
    history.back();
    return;
  }
  go(parent, { replace: true });
}

function backChip(cinema = false) {
  if (location.pathname === '/' && !location.search) return '';
  return `<button type="button" class="back-chip ${cinema ? 'is-cinema' : ''}" id="goBackBtn" title="Назад (Esc)" aria-label="Назад"><span class="i" aria-hidden="true">←</span><span>Назад</span><kbd>Esc</kbd></button>`;
}

function link(path, label, active = '') {
  return `<a href="${path}" data-link class="${active}">${label}</a>`;
}
function shell(content, { minimal = false, cinema = false, admin = false } = {}) {
  const s = getState();
  // force-clear cinema when leaving player / tv-watch so /tv is never blank
  document.body.classList.toggle('is-cinema', Boolean(cinema));
  if (!cinema) document.body.classList.remove('is-cinema');
  document.body.classList.toggle('is-admin', Boolean(admin));
  document.body.classList.toggle('has-back', location.pathname !== '/' || Boolean(location.search));
  const banners = siteBannersHtml();
  let header = '';
  if (admin) {
    return `${banners}<main id="main" class="admin-shell page-enter">${content}</main>`;
  }
  if (minimal) header = `<header class="minimal-header">${brand()}${backChip(false)}</header>`;
  else if (!cinema)
    header = `<header class="topbar is-scrolled">${brand()}<nav class="desktop-nav" aria-label="Основная">${link('/', 'Главная', location.pathname === '/' ? 'is-active' : '')}${link('/catalog', 'Каталог', location.pathname.startsWith('/catalog') ? 'is-active' : '')}${link('/tv', 'ТВ', location.pathname.startsWith('/tv') ? 'is-active' : '')}${link('/collection/late-night', 'Подборки', location.pathname.startsWith('/collection') ? 'is-active' : '')}${link('/top', 'Топ', location.pathname === '/top' ? 'is-active' : '')}</nav><div class="nav-actions"><button class="search-trigger" id="openCmdk" type="button" aria-label="Поиск (Ctrl+K или ⌘K)">${icon('search')}<span>Поиск</span><kbd class="search-kbd" data-kbd-search>Ctrl+K</kbd></button><button class="icon-button small" data-go="/settings/appearance" aria-label="Настройки" title="Настройки">${icon('settings')}</button>${isAdminClient(s.user) ? `<button class="button button-ghost compact admin-chip" data-go="/admin" title="Админ-панель">Admin</button>` : ''}${s.user ? `<button class="avatar-button" data-go="/profile" aria-label="Профиль">${esc((s.user.displayName || 'К')[0])}</button>` : `<button class="button button-ghost compact" data-go="/login">Войти</button>`}</div></header>`;
  return `${banners}${header}<main id="main" class="${cinema ? 'cinema-main' : 'page-enter'}">${content}</main>${cinema || minimal ? '' : backChip(false)}${minimal || cinema ? '' : footer()}${minimal || cinema ? '' : mobileNav()}`;
}

let __siteFlags = null;
function siteBannersHtml() {
  const f = __siteFlags;
  if (!f) return '';
  let html = '';
  if (f.announcementActive && f.announcement) {
    html += `<div class="site-banner site-banner-announce" role="status"><span>${esc(f.announcement)}</span><button type="button" class="site-banner-x" data-dismiss-banner aria-label="Скрыть">×</button></div>`;
  }
  return html;
}

function applySiteFlags(flags) {
  __siteFlags = flags;
  document.body.classList.toggle('has-site-banner', Boolean(flags?.announcementActive && flags?.announcement));
  // Maintenance: block browsing for non-admins
  if (flags?.maintenance && !isAdminClient(getState().user)) {
    document.body.classList.add('is-maintenance');
  } else {
    document.body.classList.remove('is-maintenance');
  }
}
function brand() {
  return `<a class="brand" href="/" data-link aria-label="KupuLand"><svg class="brand-mark" viewBox="0 0 40 40"><path d="M6 24c4-10 12-16 28-13-2 14-11 22-25 20"/><path d="M10 27c7-1 12-5 18-12"/></svg><span>Kupu<span>Land</span></span></a>`;
}
function footer() {
  return `<footer><div>${brand()}<p>Кино, к которому хочется вернуться.</p></div><nav>${link('/legal/privacy', 'Конфиденциальность')}${link('/legal/terms', 'Условия')}${link('/legal/dmca', 'Контент')}${link('/about', 'О продукте')}<a href="https://t.me/kupuland" target="_blank" rel="noopener noreferrer">@kupuland</a>${link('/legacy/', 'Классика')}</nav><small>© 2026 KupuLand · Telegram <a href="https://t.me/kupuland" target="_blank" rel="noopener noreferrer">@kupuland</a></small></footer>`;
}
function mobileNav() {
  const p = location.pathname;
  return `<nav class="mobile-nav" aria-label="Мобильная навигация">${link('/', `${icon('home')}<small>Главная</small>`, p === '/' ? 'is-active' : '')}${link('/catalog', `${icon('grid')}<small>Каталог</small>`, p.startsWith('/catalog') ? 'is-active' : '')}${link('/tv', `${icon('tv')}<small>ТВ</small>`, p.startsWith('/tv') ? 'is-active' : '')}<a href="/search" data-link class="${p === '/search' ? 'is-active' : ''}"><span class="search-fab">${icon('search')}</span><small>Поиск</small></a>${link('/profile', `${icon('user')}<small>Профиль</small>`, p.startsWith('/profile') || p.startsWith('/settings') ? 'is-active' : '')}</nav>`;
}

function posterStyle(t) {
  if (t.poster) return `style="background-image:url('${esc(t.poster)}');background-size:cover;background-position:center"`;
  return '';
}
function poster(t, { progress = false } = {}) {
  if (!t?.id) return '';
  const saved = isInLibrary(t.id);
  const pr = getState().progress[String(t.id)];
  const rating = t.rating && t.rating !== '—' ? String(t.rating) : '';
  const hoverOn = getState().preferences.hoverTrailers !== false;
  const age = t.age || '';
  const dur = t.duration ? `${t.duration} мин` : '';
  const metaParts = [t.year, t.genres?.[0], age, dur].filter(Boolean);
  const metaLine = metaParts.join(' · ');
  const ov = t.overview && t.overview !== 'Описание скоро появится.' && t.overview !== '—' ? String(t.overview) : '';
  // line-clamp via CSS; truncate on word boundary for title attr / list meta
  const ovShort = ov
    ? ov.length > 100
      ? ov.slice(0, 100).replace(/\s+\S*$/, '') + '…'
      : ov
    : '';
  const subParts = [t.country, ovShort].filter(Boolean);
  return `<article class="movie-card" tabindex="0" role="link" data-title="${t.id}" data-hover-trailer="${hoverOn ? '1' : '0'}" aria-label="${esc(t.title)}">
    <div class="poster ${t.art || 'art-noir'}" ${posterStyle(t)} data-poster-url="${esc(t.poster || '')}">
      ${t.isNew ? '<span class="badge badge-accent">Премьера</span>' : t.isTop ? '<span class="badge">Топ</span>' : ''}
      <button class="heart ${saved ? 'is-favorite' : ''}" data-favorite="${t.id}" aria-label="${saved ? 'Убрать из «Смотреть позже»' : 'Смотреть позже'} ${esc(t.title)}" title="${saved ? 'Убрать из списка' : 'Смотреть позже'}">${icon('bookmark')}</button>
      ${t.poster ? '' : `<div class="poster-title">${esc(t.title)}</div>`}
      <button type="button" class="card-play-hint" data-watch="${t.id}" aria-label="Смотреть ${esc(t.title)}">${icon('play')}</button>
      <button type="button" class="card-trailer-touch" data-trailer-open="${t.id}" aria-label="Трейлер ${esc(t.title)}" title="Трейлер">${icon('play')}<span>Трейлер</span></button>
      <div class="card-trailer-layer" hidden>
        <div class="card-trailer-frame"></div>
        <button type="button" class="card-trailer-btn" data-trailer-open="${t.id}">${icon('play')}<span>Трейлер</span></button>
      </div>
      ${progress && pr ? `<div class="poster-progress"><i style="width:${Math.min(100, (pr.positionSec / Math.max(1, pr.durationSec)) * 100)}%"></i></div>` : ''}
    </div>
    <div class="card-meta">
      <h3 title="${esc(t.title)}">${esc(t.title)}</h3>
      <p>${esc(metaLine)}${rating ? `<span class="rating">★ ${esc(rating)}</span>` : ''}</p>
      ${subParts.length ? `<p class="card-sub muted">${esc(subParts.join(' · '))}</p>` : ''}
    </div>
  </article>`;
}
function rail(title, list, href = '/catalog', limit = 12) {
  if (!list?.length) return '';
  const items = list.slice(0, limit);
  return `<section class="section"><div class="section-heading"><h2>${esc(title)}</h2>${link(href, 'Смотреть все →')}</div><div class="poster-rail">${items.map((t) => poster(t)).join('')}</div></section>`;
}
function dedupeTitles(list = [], exclude = new Set()) {
  const seen = new Set(exclude);
  const out = [];
  for (const t of list) {
    if (!t?.id) continue;
    const id = String(t.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(t);
  }
  return out;
}
function moodBar(active = '') {
  return `<div class="mood-bar" role="navigation" aria-label="Настроение">
    ${MOOD_PRESETS.map(
      (m) =>
        `<a href="/catalog?mood=${m.v}" data-link class="mood-chip ${active === m.v ? 'is-active' : ''}" title="${esc(m.hint)}"><span class="mood-icon mood-icon-${m.v}">${icon(m.icon)}</span><span class="mood-text"><b>${esc(m.l)}</b><small>${esc(m.hint)}</small></span></a>`
    ).join('')}
  </div>`;
}
function loadingBlock(label = 'Открываем кинозал', { inline = false } = {}) {
  if (inline) {
    return `<div class="boot-inline" aria-busy="true" aria-label="${esc(label)}">
      <div class="boot-bar"><i></i></div>
      <p class="boot-label">${esc(label)}</p>
    </div>`;
  }
  return `<div class="boot-splash" aria-busy="true" aria-label="${esc(label)}">
    <div class="boot-glow" aria-hidden="true"></div>
    <div class="boot-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 24c4-10 12-16 28-13-2 14-11 22-25 20"/>
        <path d="M10 27c7-1 12-5 18-12"/>
      </svg>
    </div>
    <div class="boot-word">Kupu<span>Land</span></div>
    <div class="boot-bar" aria-hidden="true"><i></i></div>
    <p class="boot-label">${esc(label)}</p>
  </div>`;
}
function continueCard(pr, t) {
  if (!t && !pr) return '';
  const title = t?.title || pr.title || 'Тайтл';
  const poster = t?.poster || pr.poster || '';
  const id = t?.id || pr.contentId;
  const type = t?.type || pr.type || 'movie';
  const pct = pr.durationSec ? Math.min(100, (pr.positionSec / pr.durationSec) * 100) : 8;
  const ep =
    type === 'series' || pr.season
      ? `С${pr.season || 1} · Э${pr.episode || 1}`
      : t?.year || '';
  const left = pr.durationSec ? Math.max(1, Math.round((pr.durationSec - pr.positionSec) / 60)) : null;
  const art = poster
    ? `style="background-image:url('${esc(poster)}');background-size:cover;background-position:center"`
    : '';
  return `<a class="continue-card" href="/watch/${id}${pr.season ? `?s=${pr.season}&e=${pr.episode || 1}` : ''}" data-link>
    <div class="continue-art ${t?.art || 'art-noir'}" ${art}>
      <span class="continue-play">${icon('play')}</span>
      <div class="continue-bar"><i style="width:${pct}%"></i></div>
    </div>
    <div class="continue-meta">
      <h3 title="${esc(title)}">${esc(title)}</h3>
      <p>${esc(ep)}${left ? ` · ещё ~${left} мин` : ''}</p>
    </div>
  </a>`;
}
function empty(title, copy, action, path) {
  return `<div class="empty-state"><div class="empty-mark">◇</div><h2>${title}</h2><p>${copy}</p>${action ? `<button class="button button-secondary" data-go="${path}">${action}</button>` : ''}</div>`;
}
function notFound() {
  return shell(
    `<div class="not-found"><span>404</span><p class="eyebrow">Этот кадр вырезали из проката</p><h1>Страница не найдена</h1><p>Вернёмся туда, где всё начинается.</p><div><button class="button button-primary" data-go="/">На главную</button><button class="button button-ghost" data-go="/catalog">В каталог</button></div></div>`
  );
}

function guestPrompt() {
  return `<section class="guest-prompt"><div><p class="eyebrow">Твоё пространство</p><h2>Хорошее кино остаётся с тобой</h2><p>Сохраняй находки в список. Библиотека и настройки доступны без регистрации в этом браузере.</p></div><button class="button button-secondary" data-go="/watchlist">Мой список →</button></section>`;
}

function buildHeroCarousel(slides = []) {
  if (!slides.length) {
    return `<section class="hero home-hero"><div class="hero-art art-ember"></div><div class="hero-scrim"></div><div class="hero-content"><p class="overline">● Популярное</p><h1>KupuLand</h1><p class="hero-copy">Кино для долгого вечера.</p></div></section>`;
  }
  const n = slides.length;
  const slidesHtml = slides
    .map((t, i) => {
      const copy = isPlaceholderOverview(t.overview)
        ? 'Кино для долгого вечера. Красивый поиск, честные рекомендации и прогресс на всех устройствах.'
        : t.overview;
      const bg = t.backdrop || t.poster
        ? `style="background-image:url('${esc(t.backdrop || t.poster)}')"`
        : '';
      const trailerBtn = t.trailers?.[0]?.embedUrl
        ? `<button class="button button-ghost" data-trailer="${esc(t.trailers[0].embedUrl)}" type="button">${icon('play')}Трейлер</button>`
        : '';
      return `<div class="hero-slide ${i === 0 ? 'is-active' : ''}" data-hero-slide="${i}" data-title-id="${esc(t.id)}" ${i === 0 ? '' : 'aria-hidden="true"'}>
        <div class="hero-art ${t.art || 'art-ember'}" ${bg}></div>
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <p class="overline">● Популярное · ${i + 1}/${n}</p>
          <h1>${esc(t.title)}</h1>
          ${t.originalTitle ? `<p class="hero-original">${esc(t.originalTitle)}</p>` : ''}
          <p class="hero-copy">${esc(copy)}</p>
          <div class="meta-row">${t.rating && t.rating !== '—' ? `<span class="rating">★ ${esc(t.rating)}</span>` : ''}${t.year ? `<span>${esc(t.year)}</span>` : ''}${t.age ? `<span>${esc(t.age)}</span>` : ''}${(t.genres || []).length ? `<span>${esc((t.genres || []).slice(0, 3).join(' · '))}</span>` : ''}</div>
          <div class="hero-actions">
            <button class="button button-primary" data-watch="${esc(t.id)}">${icon('play')}Смотреть</button>
            <button class="button button-secondary" data-go="/${esc(t.type || 'movie')}/${esc(t.id)}">Подробнее</button>
            ${trailerBtn}
            <button class="button button-ghost icon-only" data-favorite="${esc(t.id)}" aria-label="Смотреть позже">${icon('plus')}</button>
          </div>
        </div>
      </div>`;
    })
    .join('');
  const dots = slides
    .map((_, i) => `<button type="button" class="hero-dot ${i === 0 ? 'is-active' : ''}" data-hero-to="${i}" aria-label="Слайд ${i + 1}"></button>`)
    .join('');
  return `<section class="hero home-hero hero-carousel" id="heroCarousel" data-hero-count="${n}" aria-roledescription="carousel" aria-label="Популярное">
    <div class="hero-slides">${slidesHtml}</div>
    ${
      n > 1
        ? `<div class="hero-controls">
      <button type="button" class="hero-nav hero-prev" data-hero-nav="-1" aria-label="Предыдущий">${icon('chevronLeft')}</button>
      <button type="button" class="hero-nav hero-next" data-hero-nav="1" aria-label="Следующий">${icon('chevronRight')}</button>
    </div>
    <div class="hero-dots" role="tablist" aria-label="Слайды">${dots}</div>
    <div class="hero-progress" aria-hidden="true"><i id="heroProgressBar"></i></div>`
        : ''
    }
  </section>`;
}

function stopHeroCarousel() {
  if (heroTimer) {
    clearInterval(heroTimer);
    heroTimer = null;
  }
  if (heroProgressRaf) {
    cancelAnimationFrame(heroProgressRaf);
    heroProgressRaf = null;
  }
}

function initHeroCarousel() {
  stopHeroCarousel();
  const root = document.querySelector('#heroCarousel');
  if (!root) return;
  const slides = [...root.querySelectorAll('[data-hero-slide]')];
  if (slides.length < 2) return;
  let index = 0;
  const bar = root.querySelector('#heroProgressBar');
  const reduce = getState().preferences?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = false;
  let startedAt = performance.now();
  const INTERVAL = 5000;

  const setSlide = (next) => {
    index = ((next % slides.length) + slides.length) % slides.length;
    slides.forEach((el, i) => {
      const on = i === index;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    root.querySelectorAll('.hero-dot').forEach((d, i) => d.classList.toggle('is-active', i === index));
    startedAt = performance.now();
    if (bar) bar.style.transform = 'scaleX(0)';
    // Enrich synopsis for active slide (non-blocking)
    const id = slides[index]?.dataset?.titleId;
    if (id && /^\d+$/.test(id)) {
      catalogAdapter
        .detail(id)
        .then((full) => {
          if (!full || location.pathname !== '/') return;
          const active = root.querySelector('.hero-slide.is-active');
          if (!active || active.dataset.titleId !== String(id)) return;
          rememberTitle(full);
          const copy = active.querySelector('.hero-copy');
          if (copy && !isPlaceholderOverview(full.overview) && isPlaceholderOverview(copy.textContent)) {
            copy.textContent = full.overview;
          }
          const actions = active.querySelector('.hero-actions');
          if (actions && full.trailers?.[0]?.embedUrl && !actions.querySelector('[data-trailer]')) {
            const btn = document.createElement('button');
            btn.className = 'button button-ghost';
            btn.type = 'button';
            btn.dataset.trailer = full.trailers[0].embedUrl;
            btn.innerHTML = `${icon('play')}Трейлер`;
            const fav = actions.querySelector('[data-favorite]');
            actions.insertBefore(btn, fav || null);
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              openTrailerModal(full.trailers[0].embedUrl || full.trailers[0].url);
            });
          }
        })
        .catch(() => {});
    }
  };

  root.querySelectorAll('[data-hero-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSlide(index + Number(btn.dataset.heroNav || 1));
    });
  });
  root.querySelectorAll('[data-hero-to]').forEach((btn) => {
    btn.addEventListener('click', () => setSlide(Number(btn.dataset.heroTo)));
  });

  root.addEventListener('mouseenter', () => {
    paused = true;
  });
  root.addEventListener('mouseleave', () => {
    paused = false;
    startedAt = performance.now();
  });
  root.addEventListener('focusin', () => {
    paused = true;
  });
  root.addEventListener('focusout', (e) => {
    if (!root.contains(e.relatedTarget)) {
      paused = false;
      startedAt = performance.now();
    }
  });

  // Touch swipe
  let touchX = null;
  root.addEventListener(
    'touchstart',
    (e) => {
      touchX = e.changedTouches[0]?.clientX ?? null;
    },
    { passive: true }
  );
  root.addEventListener(
    'touchend',
    (e) => {
      if (touchX == null) return;
      const dx = (e.changedTouches[0]?.clientX ?? touchX) - touchX;
      if (Math.abs(dx) > 48) setSlide(index + (dx < 0 ? 1 : -1));
      touchX = null;
    },
    { passive: true }
  );

  if (!reduce) {
    const tick = (now) => {
      if (!document.contains(root) || location.pathname !== '/') {
        stopHeroCarousel();
        return;
      }
      if (!paused) {
        const elapsed = now - startedAt;
        const p = Math.min(1, elapsed / INTERVAL);
        if (bar) bar.style.transform = `scaleX(${p})`;
        if (elapsed >= INTERVAL) {
          setSlide(index + 1);
        }
      } else if (bar) {
        // freeze bar while hovered
      }
      heroProgressRaf = requestAnimationFrame(tick);
    };
    heroProgressRaf = requestAnimationFrame(tick);
  }

  // First slide enrichment
  setSlide(0);
}

async function home() {
  // Compact home: hero → continue → for you → trends → TV → genres/collections
  let top = [];
  let loadError = '';
  try {
    const topPage = await catalogAdapter.top({ time: 'all', limit: 24 });
    top = dedupeTitles(asItems(topPage));
    rememberTitles(top);
  } catch (e) {
    loadError = e.message || 'Не удалось загрузить каталог';
    top = [];
  }

  const usedIds = new Set();

  // Continue: only when history exists
  const contProg = getContinueList(10);
  const contCards = contProg
    .map((pr) => {
      if (pr?.contentId) usedIds.add(String(pr.contentId));
      return continueCard(pr, getTitle(pr.contentId));
    })
    .filter(Boolean)
    .join('');

  // "For you": personal mix only if user has watch signal
  const s = getState();
  const watched = new Set(usedIds);
  for (const h of s.history || []) watched.add(String(h.id));
  for (const p of Object.values(s.progress || {})) if (p?.contentId) watched.add(String(p.contentId));
  const hasPersonal = watched.size > 0 || (s.library || []).length > 0;
  let forYou = [];
  if (hasPersonal && top.length) {
    forYou = dedupeTitles(top.filter((t) => t?.id && !watched.has(String(t.id))), usedIds).slice(0, 12);
    forYou.forEach((t) => usedIds.add(String(t.id)));
  }

  // Trends: exclude already shown in continue / for-you
  const trends = dedupeTitles(top, usedIds).slice(0, 12);
  trends.forEach((t) => usedIds.add(String(t.id)));

  // Hero from top with art (stable brand title via setPageMeta — not hero film as document title forever)
  const heroSlides = top
    .filter((t) => t?.id && (t.backdrop || t.poster))
    .slice(0, 5);
  const heroHtml = buildHeroCarousel(heroSlides.length ? heroSlides : top.slice(0, 1));

  const pool = top;
  const moodGenres = KP_GENRES.slice(0, 8);
  const genrePreviews = {};
  for (const t of pool) {
    for (const raw of t.genres || []) {
      const key = String(raw).toLowerCase();
      if (moodGenres.includes(key) && !genrePreviews[key] && (t.backdrop || t.poster)) {
        genrePreviews[key] = t;
      }
    }
  }

  const genreTiles = moodGenres
    .map((g, i) => {
      const hit = genrePreviews[g];
      const img = hit?.backdrop || hit?.poster || '';
      const label = g[0].toUpperCase() + g.slice(1);
      const sub = hit
        ? `${hit.title}${hit.rating ? ` · ★ ${hit.rating}` : ''}`
        : 'Открыть в каталоге';
      const cover = img ? `style="background-image:url('${esc(img)}')"` : '';
      return `<a href="/catalog?genre=${encodeURIComponent(g)}" data-link class="genre-tile has-cover tone-${i % 4}">
        <div class="genre-cover" ${cover}></div>
        <div class="genre-scrim"></div>
        <div class="genre-copy">
          <span>0${i + 1}</span>
          <h3>${esc(label)}</h3>
          <p title="${esc(sub)}">${esc(sub)}</p>
        </div>
      </a>`;
    })
    .join('');

  const usedPreviewIds = new Set(Object.values(genrePreviews).map((t) => String(t?.id || '')));
  const collectionTiles = collections
    .map((c, i) => {
      const genreKey = (c.genre || '').toLowerCase();
      let hit =
        pool.find(
          (t) =>
            (t.backdrop || t.poster) &&
            !usedPreviewIds.has(String(t.id)) &&
            (t.genres || []).some((g) => String(g).toLowerCase() === genreKey)
        ) || null;
      if (!hit) {
        hit = pool.find((t) => (t.backdrop || t.poster) && !usedPreviewIds.has(String(t.id))) || pool[i % Math.max(1, pool.length)];
      }
      if (hit) usedPreviewIds.add(String(hit.id));
      const img = hit?.backdrop || hit?.poster || '';
      const cover = img ? `style="background-image:url('${esc(img)}')"` : '';
      const sub = hit ? `${hit.title}${hit.rating ? ` · ★ ${hit.rating}` : ''}` : c.description;
      return `<a href="/collection/${c.slug}" data-link class="collection-card has-cover tone-${i % 4}">
        <div class="collection-cover" ${cover}></div>
        <div class="collection-scrim"></div>
        <div class="collection-copy">
          <span>Подборка</span>
          <h3>${esc(c.title)}</h3>
          <p title="${esc(sub)}">${esc(sub)}</p>
        </div>
      </a>`;
    })
    .join('');

  const emptyHome = !top.length
    ? `<section class="section">${empty(
        loadError ? 'Каталог временно недоступен' : 'Пока пусто',
        loadError || 'Обновите страницу или откройте каталог позже.',
        'В каталог',
        '/catalog'
      )}</section>`
    : '';

  return shell(`${heroHtml}<div class="page-content"><section class="discovery-strip" aria-label="Быстрый выбор"><div><p class="eyebrow">Твой вечер начинается здесь</p><h2>Что посмотрим?</h2></div><div class="discovery-links">${link('/catalog?type=movie', `${icon('film')} Фильмы`)}${link('/catalog?type=series', `${icon('tv')} Сериалы`)}${link('/top', `${icon('star')} Высокий рейтинг`)}${link('/watchlist', `${icon('bookmark')} Мой список`)}</div></section>
  ${
    contCards
      ? `<section class="section"><div class="section-heading"><h2>Продолжить просмотр</h2>${link('/continue', 'Смотреть все →')}</div><div class="continue-rail">${contCards}</div></section>`
      : ''
  }
  ${forYou.length ? rail('Для тебя', forYou, '/catalog', 12) : ''}
  ${trends.length ? rail('Выбор зрителей', trends, '/top', 12) : emptyHome}
  <section class="section tv-section" id="homeTvPopular">
    <div class="section-heading"><h2>${icon('tv', 'i-inline')} Популярные телеканалы</h2>${link('/tv', 'Смотреть все →')}</div>
    <div class="tv-rail" id="homeTvPopularRail">
      <div class="boot-inline" style="padding:24px" aria-busy="true"><div class="boot-bar"><i></i></div><p class="boot-label">Загружаем каналы…</p></div>
    </div>
  </section>
  <section class="section">
    <div class="section-heading"><h2>Жанры</h2>${link('/catalog', 'Смотреть все →')}</div>
    <div class="genre-grid">${genreTiles}</div>
  </section>
  <section class="section">
    <div class="section-heading"><h2>Подборки редакции</h2></div>
    <div class="collection-grid">${collectionTiles}</div>
  </section>
</div>`);
}

async function catalog(mode = 'catalog') {
  const q = new URLSearchParams(location.search);
  const query = (q.get('q') || '').trim();
  const genre = q.get('genre') || '';
  const type = q.get('type') || 'all';
  const sort = q.get('sort') || (mode === 'new' ? 'year' : mode === 'top' ? 'rating' : 'popular');
  const year = q.get('year') || '';
  const country = q.get('country') || '';
  const age = q.get('age') || '';
  const duration = q.get('duration') || '';
  const mood = q.get('mood') || '';
  const ratingMin = q.get('rating') || '';
  let list = [];
  let error = '';
  let pageMeta = { page: 1, pages: 1, total: 0, hasMore: false, limit: PAGE_SIZE };
  const prefs = getState().preferences;

  const yearForApi =
    mode === 'new' && !year ? `${YEAR_NOW - 1}-${YEAR_NOW}` : year;

  const topOpts = {
    type,
    genre: mood ? '' : genre,
    year: yearForApi,
    sort,
    page: 1,
    limit: PAGE_SIZE,
    country,
    age,
    duration,
    mood,
    rating: ratingMin,
  };

  try {
    if (mode === 'search' && query) {
      pageMeta = await catalogAdapter.search(query, { page: 1, limit: PAGE_SIZE });
      list = asItems(pageMeta);
      analytics.track('search', { query });
    } else if (mode === 'search' && !query) {
      list = [];
      pageMeta = { page: 1, pages: 0, total: 0, hasMore: false, limit: PAGE_SIZE };
    } else if (mode === 'new') {
      pageMeta = await catalogAdapter.top({
        ...topOpts,
        time: '30d',
        sort: sort || 'year',
      });
      list = asItems(pageMeta);
    } else {
      pageMeta = await catalogAdapter.top({
        ...topOpts,
        time: 'all',
        year: year || '',
      });
      list = asItems(pageMeta);
    }
    // Client-side rating floor when API does not filter
    if (ratingMin && list.length) {
      const min = Number(ratingMin);
      list = list.filter((t) => Number(t.rating) >= min);
    }
    list = dedupeTitles(list);
    rememberTitles(list);
  } catch (e) {
    error = e.message || 'Каталог временно недоступен';
    list = [];
    pageMeta = { page: 1, pages: 0, total: 0, hasMore: false, limit: PAGE_SIZE };
  }

  if (error && sort === 'rating') list = [...list].sort((a, b) => Number(b.rating) - Number(a.rating));
  if (error && (sort === 'year' || sort === 'new')) list = [...list].sort((a, b) => Number(b.year) - Number(a.year));
  if (error && (sort === 'year_asc' || sort === 'old')) list = [...list].sort((a, b) => Number(a.year) - Number(b.year));
  if (error && sort === 'az') list = [...list].sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru'));

  const heading =
    mode === 'search'
      ? 'Поиск'
      : mode === 'top'
        ? 'Топ рейтинга'
        : mode === 'new'
          ? 'Новинки'
          : mood
            ? MOOD_PRESETS.find((m) => m.v === mood)?.l || 'Каталог'
            : 'Каталог';
  const density = prefs.density === 'compact' ? ' is-compact' : '';
  const view = prefs.catalogView === 'list' ? ' is-list' : '';
  const filterActive = Boolean(genre || year || type !== 'all' || country || age || duration || mood || ratingMin);
  const filterCount = [genre, year, type !== 'all' ? type : '', country, age, duration, mood, ratingMin].filter(Boolean).length;
  const total = pageMeta.total || list.length;
  const totalFmt = total >= 10000 ? '10 000+' : String(total).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const totalLabel = total
    ? `Показано ${list.length} из ${totalFmt}${pageMeta.hasMore && total < 10000 ? '+' : ''}`
    : list.length
      ? `Показано ${list.length}`
      : 'Ничего не найдено';
  const canInfinite = Boolean(list.length) && (mode !== 'search' || Boolean(query)) && !error;
  const infiniteAttrs = canInfinite
    ? `data-infinite="1" data-mode="${esc(mode)}" data-query="${esc(query)}" data-genre="${esc(genre)}" data-type="${esc(type)}" data-sort="${esc(sort)}" data-year="${esc(yearForApi)}" data-country="${esc(country)}" data-age="${esc(age)}" data-duration="${esc(duration)}" data-mood="${esc(mood)}" data-rating="${esc(ratingMin)}" data-page="${pageMeta.page || 1}" data-has-more="${pageMeta.hasMore ? '1' : '0'}" data-total="${pageMeta.total || 0}" data-limit="${PAGE_SIZE}"`
    : '';

  const modeHint =
    mode === 'search'
      ? 'Быстрый поиск: Ctrl+K (Windows) или ⌘K (Mac). Фильтры сохраняются в адресе.'
      : 'Листайте вниз — подгрузим ещё. На телефоне откройте трейлер кнопкой на карточке. Закладка — «Смотреть позже».';

  const activePills = [
    mood ? { k: 'mood', v: '', l: MOOD_PRESETS.find((m) => m.v === mood)?.l || mood } : null,
    genre ? { k: 'genre', v: '', l: genre[0].toUpperCase() + genre.slice(1) } : null,
    year ? { k: 'year', v: '', l: YEAR_CHIPS.find((y) => y.v === year)?.l || year } : null,
    type !== 'all' ? { k: 'type', v: 'all', l: type === 'movie' ? 'Фильмы' : 'Сериалы' } : null,
    country ? { k: 'country', v: '', l: country } : null,
    age ? { k: 'age', v: '', l: AGE_CHIPS.find((a) => a.v === age)?.l || age } : null,
    duration ? { k: 'duration', v: '', l: DURATION_CHIPS.find((d) => d.v === duration)?.l || duration } : null,
    ratingMin ? { k: 'rating', v: '', l: RATING_CHIPS.find((r) => r.v === ratingMin)?.l || `★ ${ratingMin}+` } : null,
  ].filter(Boolean);

  const gridSize = prefs.gridSize || 'md';
  const catalogView = prefs.catalogView || 'grid';
  const resetPath = mode === 'search' ? '/search' : mode === 'top' ? '/top' : mode === 'new' ? '/new' : '/catalog';

  return shell(`<div class="route-page catalog-page${density}${view}" ${infiniteAttrs} id="catalogRoot" data-grid="${esc(gridSize)}" data-view="${esc(catalogView)}">
  <header class="page-head catalog-head">
    <div class="catalog-head-top">
      <p class="eyebrow" id="catalogCount">${totalLabel}${error ? ' · офлайн' : ''}</p>
      ${filterActive ? `<span class="catalog-live-pill">Фильтры: ${filterCount}</span>` : ''}
      ${getState().user
        ? `<span class="catalog-sync-pill" title="Список и прогресс синхронизируются с аккаунтом">${icon('cloud')}<span>Синхронизация</span></span>`
        : `<a class="catalog-sync-pill is-guest" href="/login" data-link title="Прогресс и список сейчас только в этом браузере. Войдите, чтобы синхронизировать.">${icon('cloud')}<span>Только в браузере</span></a>`}
    </div>
    <h1>${heading}</h1>
    <p>${modeHint}</p>
  </header>

  <div class="mood-bar catalog-mood" role="navigation" aria-label="Настроение">${MOOD_PRESETS.map((m) => `<a href="/catalog?mood=${m.v}" data-link class="mood-chip ${mood === m.v ? 'is-active' : ''}"><span class="mood-icon mood-icon-${m.v}">${icon(m.icon)}</span><b>${esc(m.l)}</b></a>`).join('')}<a href="/catalog" data-link class="mood-chip ${!mood ? 'is-active' : ''}"><span class="mood-icon mood-icon-all">${icon('all')}</span><b>Все</b></a></div>

  <div class="catalog-control" id="catalogControl">
    <div class="catalog-search-row">
      <label class="search-box catalog-search">
        <span class="search-box-icon" aria-hidden="true">${icon('search')}</span>
        <input id="catalogSearch" value="${esc(q.get('q') || '')}" placeholder="Название фильма или сериала" aria-label="Поиск в каталоге" autocomplete="off">
        ${query ? `<button type="button" class="search-clear" data-go="${mode === 'search' ? '/search' : '/catalog'}" aria-label="Очистить поиск">×</button>` : ''}
      </label>
    </div>
    <div class="catalog-actions">
      <button type="button" class="button button-ghost catalog-filter-btn ${filterActive || filtersOpen ? 'is-active' : ''}" id="filterToggle" aria-expanded="${filtersOpen ? 'true' : 'false'}" aria-controls="filters">
        ${icon('filter')}<span>Фильтры</span>${filterCount ? `<span class="filter-count" aria-label="Применено фильтров: ${filterCount}">${filterCount}</span>` : ''}
      </button>
      <label class="sort-wrap">
        <span class="sr-only">Сортировка</span>
        <select id="sortSelect" aria-label="Сортировка">
          <option value="popular" ${sort === 'popular' ? 'selected' : ''}>Популярные</option>
          <option value="rating" ${sort === 'rating' ? 'selected' : ''}>По рейтингу</option>
          <option value="year" ${sort === 'year' || sort === 'new' ? 'selected' : ''}>Сначала новые</option>
          <option value="year_asc" ${sort === 'year_asc' || sort === 'old' ? 'selected' : ''}>Сначала старые</option>
          <option value="az" ${sort === 'az' ? 'selected' : ''}>А → Я</option>
        </select>
      </label>
      <div class="view-seg segmented" id="viewSeg" role="group" aria-label="Вид списка">
        <button type="button" data-pref="catalogView" data-value="grid" class="${catalogView !== 'list' ? 'is-active' : ''}" title="Сетка" aria-label="Сетка">${icon('grid')}</button>
        <button type="button" data-pref="catalogView" data-value="list" class="${catalogView === 'list' ? 'is-active' : ''}" title="Список" aria-label="Список">${icon('list')}</button>
      </div>
      <div class="view-seg segmented grid-size-seg" id="gridSizeSeg" role="group" aria-label="Размер карточек">
        ${['sm', 'md', 'lg']
          .map(
            (g) =>
              `<button type="button" data-pref="gridSize" data-value="${g}" class="${gridSize === g ? 'is-active' : ''}" title="${esc(GRID_SIZE_META[g].title)}" aria-label="${esc(GRID_SIZE_META[g].label)}"><span class="grid-size-icon grid-size-${g}" aria-hidden="true"></span><span class="grid-size-label">${esc(GRID_SIZE_META[g].label)}</span></button>`
          )
          .join('')}
      </div>
      <button class="button button-ghost catalog-random" id="randomTitle" type="button" title="Случайный фильм" aria-label="Случайный фильм">${icon('dice')}</button>
    </div>
    <div class="year-rail" role="listbox" aria-label="Год">${YEAR_CHIPS.map((y) => `<button type="button" class="year-chip ${year === y.v ? 'is-active' : ''}" data-filter="year" data-value="${esc(y.v)}">${esc(y.l)}</button>`).join('')}</div>
  </div>

  ${mode === 'search' && !query ? recentSearches() : ''}
  <div class="filters-backdrop" id="filtersBackdrop" hidden></div>
  <div class="catalog-layout">
    <aside class="filters ${filtersOpen ? 'is-open' : ''}" id="filters" role="dialog" aria-modal="true" aria-label="Фильтры каталога">
      <div class="filters-panel">
        <div class="filters-panel-head">
          <strong>Фильтры${filterCount ? ` · ${filterCount}` : ''}</strong>
          <button type="button" class="filters-close" id="filtersClose" aria-label="Закрыть фильтры">×</button>
        </div>
        <div class="filters-block">
          <h3>Тип</h3>
          <div class="filter-chips">${['all', 'movie', 'series']
            .map((v) => filterButton('type', v, { all: 'Все', movie: 'Фильмы', series: 'Сериалы' }[v], type === v))
            .join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Рейтинг</h3>
          <div class="filter-chips filter-chips-wrap">${RATING_CHIPS.map((r) => filterButton('rating', r.v, r.l, ratingMin === r.v)).join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Страна</h3>
          <div class="filter-chips filter-chips-wrap">${COUNTRY_CHIPS.map((c) => filterButton('country', c.v, c.l, country === c.v)).join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Возраст</h3>
          <div class="filter-chips filter-chips-wrap">${AGE_CHIPS.map((a) => filterButton('age', a.v, a.l, age === a.v)).join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Длительность</h3>
          <div class="filter-chips filter-chips-wrap">${DURATION_CHIPS.map((d) => filterButton('duration', d.v, d.l, duration === d.v)).join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Год</h3>
          <div class="filter-chips filter-chips-wrap">${YEAR_CHIPS.map((y) => filterButton('year', y.v, y.l, year === y.v)).join('')}</div>
        </div>
        <div class="filters-block">
          <h3>Жанр</h3>
          <div class="filter-chips filter-chips-wrap">${KP_GENRES.map((g) => filterButton('genre', g, g[0].toUpperCase() + g.slice(1), genre === g && !mood)).join('')}</div>
        </div>
        <div class="filters-footer">
          <button type="button" class="button button-ghost" data-go="${resetPath}">Сбросить всё</button>
          <button type="button" class="button button-primary" id="filtersApply">Показать результаты</button>
        </div>
      </div>
    </aside>
    <section class="catalog-main">
      <div class="active-filters" aria-label="Активные фильтры">${activePills
        .map((p) => `<button type="button" class="filter-chip-active" data-filter="${p.k}" data-value="${esc(p.v)}" aria-label="Убрать фильтр ${esc(p.l)}"><span>${esc(p.l)}</span> ×</button>`)
        .join('')}${filterActive ? `<button type="button" class="reset-all-inline" data-go="${resetPath}">Сбросить всё</button>` : ''}</div>
      ${list.length
        ? `<div class="catalog-grid" id="catalogGrid">${list.map((t) => poster(t)).join('')}</div>
      <div class="infinite-footer" id="infiniteFooter" ${canInfinite && pageMeta.hasMore ? '' : 'hidden'}>
        <div class="infinite-sentinel" id="infiniteSentinel" aria-hidden="true"></div>
        <p class="infinite-status" id="infiniteStatus" hidden><span class="infinite-spinner" aria-hidden="true"></span> Загружаем ещё…</p>
        <p class="infinite-end" id="infiniteEnd" hidden>Это всё · ${pageMeta.total || list.length}</p>
      </div>`
        : empty(
            error ? 'Каталог недоступен' : 'Ничего не нашли',
            error || 'Попробуйте другой фильтр или запрос.',
            'Сбросить фильтры',
            resetPath
          )}
    </section>
  </div>
</div>`);
}

function filterButton(key, value, label, on) {
  return `<button type="button" class="filter-option ${on ? 'is-active' : ''}" data-filter="${key}" data-value="${esc(value)}">${esc(label)}</button>`;
}
function recentSearches() {
  const r = getState().recentSearches;
  return `<div class="recent"><h3>Недавние запросы</h3>${r.length ? r.map((x) => `<button data-search-query="${esc(x)}">${icon('history')}${esc(x)}</button>`).join('') : '<p>Здесь появятся последние запросы.</p>'}</div>`;
}

function isBrokenTitleCache(t) {
  if (!t) return true;
  const title = String(t.title || '').trim();
  if (!title || title === 'Фильм' || title === 'Сериал' || title === 'Без названия') return true;
  if (t.source === 'kp-stub') return true;
  if (/Описание недоступно \(Kinopoisk/i.test(String(t.overview || ''))) return true;
  return false;
}

async function resolveTitle(id, { forceDetail = false } = {}) {
  const key = String(id || '');
  const cached = getTitle(key);
  const isTmdb = /^tmdb-/i.test(key);
  const isKp = /^\d{1,12}$/.test(key);
  const broken = isBrokenTitleCache(cached);
  const needDetail =
    forceDetail ||
    !cached ||
    broken ||
    (isKp && cached.source !== 'kinopoisk' && cached.source !== 'mixed') ||
    isPlaceholderOverview(cached?.overview) ||
    !cached?.hasFullOverview;

  if (!needDetail && cached) return cached;

  if (isKp || isTmdb) {
    try {
      const detail = await catalogAdapter.detail(key, {
        force: forceDetail || broken || isPlaceholderOverview(cached?.overview),
      });
      if (detail && !isBrokenTitleCache(detail)) {
        return rememberTitle({
          ...cached,
          ...detail,
          id: key,
          imdb_id: detail.imdb_id || detail.imdb || cached?.imdb_id || null,
          tmdb_id: detail.tmdb_id || cached?.tmdb_id || null,
          source: detail.source || (isTmdb ? 'tmdb' : 'kinopoisk'),
        });
      }
      if (detail) {
        return rememberTitle({
          ...cached,
          ...detail,
          id: key,
          imdb_id: detail.imdb_id || detail.imdb || cached?.imdb_id || null,
          tmdb_id: detail.tmdb_id || cached?.tmdb_id || null,
          source: detail.source || (isTmdb ? 'tmdb' : 'kinopoisk'),
        });
      }
    } catch {}
  }
  return cached || null;
}

function formatDuration(min) {
  const m = Number(min);
  if (!m || m < 1) return null;
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} ч ${r} мин` : `${h} ч`;
}

async function titlePage(id) {
  const t = await resolveTitle(id, { forceDetail: true });
  if (!t) return notFound();
  analytics.track('title_open', { id: t.id });
  const pr = getState().progress[t.id];
  const saved = getState().library.some((x) => x.id === t.id);
  const similars = t.similars?.length
    ? t.similars
    : titles.filter((x) => x.id !== t.id && x.genres?.some((g) => t.genres?.includes(g))).slice(0, 10);
  const backStyle = t.backdrop || t.poster
    ? `style="background-image:url('${esc(t.backdrop || t.poster)}')"`
    : '';
  const dur = formatDuration(t.duration);
  const overview = isPlaceholderOverview(t.overview)
    ? `${t.title}${t.year ? ` (${t.year})` : ''} — ${(t.genres || []).slice(0, 3).join(', ') || 'кино'}. Открой плеер и выбери удобный источник.`
    : t.overview;
  const long = overview.length > 320;
  const shortText = long ? overview.slice(0, 300).trim() + '…' : overview;
  const watchQs = pr?.season ? `?s=${pr.season}&e=${pr.episode || 1}` : '';
  const trailer = (t.trailers || [])[0];

  return shell(`<section class="title-hero">
    <div class="title-backdrop ${t.art || 'art-noir'}" ${backStyle}></div>
    <div class="title-scrim"></div>
    <div class="title-layout">
      <div class="title-poster-wrap">
        <div class="poster title-poster ${t.art || 'art-noir'}" ${posterStyle(t)}>${t.poster ? '' : `<div class="poster-title">${esc(t.title)}</div>`}</div>
        <div class="title-rating-card"><span>★ ${t.rating}</span><small>Kinopoisk</small></div>
      </div>
      <div class="title-copy">
        <p class="eyebrow">${t.type === 'series' ? 'Сериал' : 'Фильм'}${t.year ? ` · ${t.year}` : ''}</p>
        <h1>${esc(t.title)}</h1>
        ${t.originalTitle ? `<p class="original">${esc(t.originalTitle)}</p>` : ''}
        ${t.slogan ? `<p class="title-slogan">«${esc(t.slogan)}»</p>` : ''}
        <div class="meta-row title-meta">
          <span class="rating">★ ${t.rating}</span>
          ${t.year ? `<span>${t.year}</span>` : ''}
          ${dur ? `<span>${dur}</span>` : ''}
          ${t.age ? `<span class="chip-age">${esc(t.age)}</span>` : ''}
          ${t.quality ? `<span class="chip-hd">${esc(t.quality)}</span>` : ''}
        </div>
        <div class="genre-pills">${(t.genres || []).map((g) => `<a class="genre-pill" href="/catalog?genre=${encodeURIComponent(g)}" data-link>${esc(g)}</a>`).join('')}</div>
        <div class="overview-block">
          <p class="overview" id="overviewText">${esc(shortText)}</p>
          ${long ? `<button type="button" class="overview-more" id="overviewMore" data-full="${esc(overview)}">Читать полностью</button>` : ''}
        </div>
        <div class="hero-actions">
          <button class="button button-primary" data-watch="${t.id}" data-watch-q="${watchQs}">${icon('play')}${pr && !pr.completed ? 'Продолжить' : 'Смотреть'}</button>
          ${trailer ? `<button class="button button-glass" type="button" data-trailer="${esc(trailer.embedUrl)}">${icon('play')}Трейлер</button>` : ''}
          <button class="button button-glass" data-favorite="${t.id}">${icon('bookmark')}${saved ? 'В списке' : 'В список'}</button>
          <button class="button button-ghost" data-share="${t.id}">${icon('share')}</button>
        </div>
        <div class="facts facts-rich">
          <p><b>Страна</b>${esc(t.country || '—')}</p>
          <p><b>Жанры</b>${esc((t.genres || []).join(', ') || '—')}</p>
          <p><b>Режиссёр</b>${esc((t.directors || []).join(', ') || '—')}</p>
          <p><b>В ролях</b>${esc((t.cast || []).join(', ') || '—')}</p>
        </div>
      </div>
    </div>
  </section>
  ${t.type === 'series' ? episodes(t, pr) : ''}
  <div class="page-content title-below">${rail('Похожее', similars)}</div>
  <div id="trailerModal" class="trailer-modal" hidden>
    <div class="trailer-scrim" data-trailer-close></div>
    <div class="trailer-panel" role="dialog" aria-label="Трейлер">
      <button type="button" class="trailer-close" data-trailer-close aria-label="Закрыть">×</button>
      <div class="trailer-frame" id="trailerFrame"></div>
    </div>
  </div>`);
}

function episodes(t, pr = null) {
  const seasons = Array.isArray(t.seasons) && t.seasons.length ? t.seasons : [{ number: 1, episodesCount: 8 }];
  const activeSeason = Number(pr?.season) || seasons[0].number || 1;
  const current = seasons.find((s) => s.number === activeSeason) || seasons[0];
  const count = Math.min(40, current.episodesCount || 8);
  const epProgress = pr?.episode || 0;

  return `<section class="episode-section" data-series="${t.id}">
    <div class="section-heading">
      <h2>Серии</h2>
      <select id="seasonSelect" aria-label="Сезон" data-title-id="${t.id}">
        ${seasons.map((s) => `<option value="${s.number}" ${s.number === activeSeason ? 'selected' : ''}>Сезон ${s.number} · ${s.episodesCount || '?'} эп.</option>`).join('')}
      </select>
    </div>
    <div class="episode-list" id="episodeList">
      ${Array.from({ length: count }, (_, i) => {
        const n = i + 1;
        const seen = epProgress === n && Number(pr?.season) === activeSeason;
        return `<button type="button" class="episode-row ${seen ? 'is-current' : ''}" data-watch="${t.id}" data-watch-q="?s=${activeSeason}&e=${n}">
          <span>${String(n).padStart(2, '0')}</span>
          <div><h3>Серия ${n}</h3><p>${seen ? 'Продолжить' : `Сезон ${activeSeason}`}</p></div>
          ${icon('play')}
        </button>`;
      }).join('')}
    </div>
  </section>`;
}

async function player(id) {
  const t = await resolveTitle(id, { forceDetail: true });
  if (!t) return notFound();
  const params = new URLSearchParams(location.search);
  const progressKey = String(t.id);
  const season = Number(params.get('s')) || getState().progress[progressKey]?.season || 1;
  const episode = Number(params.get('e')) || getState().progress[progressKey]?.episode || 1;
  const pr = getState().progress[progressKey] || { positionSec: 0, durationSec: (t.duration || 100) * 60 };
  // Player API accepts KP / TMDB / IMDB; pass title id (tmdb-movie-… ok)
  let sources = await playerSourcesAdapter.sources(t.id, {
    imdb: t.imdb_id || t.imdb || null,
    tmdb: t.tmdb_id || null,
    type: t.type,
    season,
    episode,
  });
  // Prefer trailer source last unless trailersFirst
  if (getState().preferences.trailersFirst) {
    const tr = sources.find((s) => /trailer|трейлер/i.test(s.label || s.id || ''));
    if (tr) {
      sources = [tr, ...sources.filter((s) => s !== tr)];
    }
  }
  const first = sources[0];
  analytics.track('play_start', { id: t.id, season, episode });
  markEpisode(t.id, season, episode, { title: t.title, poster: t.poster, type: t.type });

  const sourceButtons = sources
    .map(
      (s, i) =>
        `<button type="button" class="source-chip ${i === 0 ? 'is-active' : ''} ${s.warning ? 'has-warning' : ''}" ${s.embedUrl ? `data-embed="${esc(s.embedUrl)}"` : 'disabled'} data-source-id="${esc(s.id)}" data-source-label="${esc(s.label)}" data-source-description="${esc(s.description)}" data-source-i="${i}" aria-pressed="${i === 0}" title="${esc(s.description)}">${esc(s.label)}${s.qualityLabel ? `<span class="source-badge">${esc(s.qualityLabel)}</span>` : ''}${s.warning ? `<span class="source-warning">${esc(s.warning)}</span>` : ''}</button>`
    )
    .join('');

  const epLabel = t.type === 'series' ? ` · С${season}Э${episode}` : '';
  const chrome = getState().preferences.playerChrome === 'always' ? ' chrome-always' : ' chrome-auto';
  const seasons = Array.isArray(t.seasons) ? t.seasons : [];
  const maxEp = seasons.find((s) => s.number === season)?.episodesCount || 20;
  const nextEp = episode < maxEp ? episode + 1 : null;
  const nextSeason = !nextEp && seasons.find((s) => s.number === season + 1);

  // Toolbar is OUTSIDE the video (no overlay on embed UI)
  return shell(
    `<div class="player-page${chrome}" data-player="${t.id}" data-duration="${(t.duration || 45) * 60}" data-position="${pr.positionSec || 0}" data-title-type="${t.type || 'movie'}" data-season="${season}" data-episode="${episode}" data-title-name="${esc(t.title)}" data-poster="${esc(t.poster || '')}">
      <header class="player-bar" id="playerBar">
        <button class="player-bar-btn" type="button" id="playerBack" aria-label="Назад (Esc)" title="Esc">${icon('back')}</button>
        <div class="player-bar-meta">
          <strong>${esc(t.title)}</strong>
          <span>${t.type === 'series' ? 'Сериал' : 'Фильм'}${epLabel}${t.rating && t.rating !== '—' ? ` · ★ ${t.rating}` : ''}${t.year ? ` · ${t.year}` : ''}</span>
        </div>
        <button class="player-bar-btn" type="button" id="playerFs" aria-label="На весь экран" title="F">${icon('full')}</button>
      </header>
      <div class="player-stage">
        <div class="player-screen ${t.art || 'art-noir'}" id="playerScreen">
          <div class="player-frame-wrap">
            ${
              first
                ? `<div class="player-loading" id="playerLoading"><div class="skeleton-pulse"></div><p id="playerLoadingText">Подключаем ${esc(first.label)}…</p><small>Если не грузит — выберите другой источник ниже</small></div><iframe id="playerFrame" class="player-iframe" src="${esc(first.embedUrl)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="${esc(t.title)} — ${esc(first.label)}"></iframe>`
                : `<div class="player-fallback"><p>Источники для этого тайтла не найдены</p><p class="muted" style="margin:8px 0 16px;max-width:360px;text-align:center">TMDB/IMDB ещё не сопоставлены с Kinopoisk, либо фильм слишком новый для плееров.</p><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="button button-primary" data-go="/${t.type || 'movie'}/${t.id}">К карточке</button>${(t.trailers && t.trailers[0]) ? `<button class="button button-secondary" type="button" data-trailer="${esc(t.trailers[0].embedUrl || t.trailers[0].url || '')}">Трейлер</button>` : ''}<button class="button button-ghost" data-go="/catalog">В каталог</button></div></div>`
            }
          </div>
        </div>
      </div>
      <div class="player-dock" id="playerDock">
        <div class="player-sources-head"><span>Источники</span><small id="sourceStatus">1–9 · Esc назад</small></div>
        <div class="player-sources" role="group" aria-label="Плееры">${sourceButtons || '<p class="muted">Источники не найдены</p>'}</div>
        <p class="source-detail" id="sourceDetail" role="status">${esc(first?.description || 'Выберите доступный источник.')}</p>
        <div class="player-source-actions">
          <button type="button" class="button button-secondary compact" id="nextSource">Не работает? Другой плеер →</button>
          <button type="button" class="soft-login" id="refreshSources">Обновить источники</button>
          <details class="quality-help"><summary>Как включить 4K?</summary><p>Откройте шестерёнку внутри выбранного плеера → «Качество» → 2160p / 4K, если такой вариант доступен. Метка «4K · каталог» означает, что провайдер указал 2160p для этого фильма, а не что воспроизведение проверено. Разрешение зависит от фильма, озвучки, устройства и доступности провайдера.</p></details>
        </div>
        <div class="player-below">
          <button type="button" class="soft-login" id="playerBackLink">← К карточке</button>
          ${
            t.type === 'series'
              ? `${episode > 1 ? `<button type="button" class="soft-login" data-go="/watch/${t.id}?s=${season}&e=${episode - 1}">← Пред. серия</button>` : ''}
                 ${nextEp ? `<button type="button" class="button button-primary compact" data-go="/watch/${t.id}?s=${season}&e=${nextEp}">След. серия →</button>` : ''}
                 ${nextSeason ? `<button type="button" class="soft-login" data-go="/watch/${t.id}?s=${season + 1}&e=1">Сезон ${season + 1} →</button>` : ''}`
              : ''
          }
          ${!getState().user ? '<button class="soft-login" data-go="/login">Войди, чтобы синхронизировать</button>' : '<span class="soft-ok">Прогресс сохраняется</span>'}
        </div>
      </div>
    </div>`,
    { cinema: true }
  );
}

function formatTime(s) {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function library(kind = 'watchlist') {
  const s = getState();
  let ids = [];
  if (kind === 'history') ids = s.history.map((x) => x.id);
  else if (kind === 'continue')
    ids = Object.values(s.progress)
      .filter((x) => !x.completed)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((x) => x.contentId);
  else ids = s.library.map((x) => x.id);

  const list = [];
  for (const id of ids.slice(0, 40)) {
    let t = getTitle(id);
    if (!t && /^\d{1,12}$/.test(String(id))) {
      try {
        t = await resolveTitle(id);
      } catch {}
    }
    if (t) list.push(t);
  }

  const title = {
    watchlist: 'Смотреть позже',
    favorites: 'Смотреть позже',
    history: 'История',
    continue: 'Продолжить просмотр',
  }[kind];
  const synced = Boolean(s.user);
  return shell(
    `<div class="route-page library-page"><header class="page-head"><p class="eyebrow">Личное пространство ${synced ? `· ${icon('cloud', 'i-inline')} синхронизируется` : '· только на этом устройстве'}</p><h1>${title}</h1><p>${synced ? 'Список и прогресс сохраняются в облаке и доступны на других устройствах после входа.' : 'Войди в аккаунт — перенесём список и прогресс на все устройства.'}</p></header>${
      kind !== 'history'
        ? `<div class="library-tabs">${link('/watchlist', 'Смотреть позже', kind === 'watchlist' || kind === 'favorites' ? 'is-active' : '')}${link('/continue', 'Продолжить', kind === 'continue' ? 'is-active' : '')}${link('/history', 'История', kind === 'history' ? 'is-active' : '')}</div>`
        : `<div class="library-tabs">${link('/watchlist', 'Смотреть позже')}${link('/continue', 'Продолжить')}${link('/history', 'История', 'is-active')}</div>`
    }${!synced ? `<div class="sync-banner"><div><b>Синхронизация выключена</b><p>Гостевой список хранится локально. После входа объединим с облаком.</p></div><button class="button button-secondary compact" data-go="/login">Войти</button></div>` : ''}
    ${list.length ? `<div class="catalog-grid">${list.map((t) => poster(t, { progress: kind === 'continue' })).join('')}</div>` : empty(kind === 'history' ? 'История пуста' : 'Список пока пуст', kind === 'history' ? 'Самое время что-то посмотреть.' : 'Жми закладку на карточке — тайтл попадёт в «Смотреть позже».', 'В каталог', '/catalog')}</div>`
  );
}

function profile() {
  const s = getState();
  if (!s.user) return authGate();
  return shell(
    `<div class="route-page narrow"><header class="profile-head"><div class="profile-avatar">${esc((s.user.displayName || 'К')[0])}</div><div><p class="eyebrow">Профиль · ${icon('cloud', 'i-inline')} синк${isAdminClient(s.user) ? ' · admin' : ''}</p><h1>${esc(s.user.displayName)}</h1><p>${esc(s.user.email)}</p></div></header><div class="settings-grid"><a href="/watchlist" data-link class="settings-card">${icon('bookmark')}<div><h3>Смотреть позже</h3><p>${s.library.length} тайтлов</p></div></a><a href="/history" data-link class="settings-card">${icon('history')}<div><h3>История</h3><p>${s.history.length} записей</p></div></a><a href="/profiles" data-link class="settings-card">${icon('user')}<div><h3>Профили</h3><p>${s.profiles.length} профиль</p></div></a><a href="/settings" data-link class="settings-card">${icon('settings')}<div><h3>Настройки</h3><p>Сетка, трейлеры, темы</p></div></a>${
      isAdminClient(s.user)
        ? `<a href="/admin" data-link class="settings-card admin-card-link">${icon('settings')}<div><h3>Админ-панель</h3><p>Пользователи, сайт, аудит</p></div></a>`
        : ''
    }</div><button class="button button-ghost" id="logout">Выйти</button></div>`
  );
}

function settings(section = 'appearance') {
  const s = getState();
  const p = s.preferences;
  const needsAuth = ['account', 'security'].includes(section);
  if (needsAuth && !s.user) return authGate();
  return shell(
    `<div class="route-page settings-page"><header class="page-head"><p class="eyebrow">Персонализация</p><h1>Настройки</h1></header><div class="settings-layout"><nav>
      ${link('/settings/appearance', 'Внешний вид', section === 'appearance' ? 'is-active' : '')}
      ${link('/settings/playback', 'Просмотр', section === 'playback' ? 'is-active' : '')}
      ${link('/settings/hotkeys', 'Горячие клавиши', section === 'hotkeys' ? 'is-active' : '')}
      ${link('/settings/account', 'Аккаунт', section === 'account' ? 'is-active' : '')}
      ${link('/settings/security', 'Безопасность', section === 'security' ? 'is-active' : '')}
    </nav><section class="surface settings-panel">${settingsContent(section, s, p)}</section></div></div>`
  );
}
function settingsContent(section, s, p) {
  if (section === 'appearance') {
    return `<h2>Внешний вид</h2>
      <p class="settings-lead">Тема и акцент сохраняются на этом устройстве.</p>
      <h3 class="settings-sub">Тема</h3>
      <div class="theme-grid" id="themeGrid">
        ${['dark', 'oled', 'light', 'sepia'].map((t) => `<button type="button" class="theme-card ${p.theme === t ? 'is-active' : ''}" data-pref="theme" data-value="${t}"><i class="theme-swatch theme-${t}"></i><b>${{ dark: 'Ночь', oled: 'OLED', light: 'День', sepia: 'Сепия' }[t]}</b></button>`).join('')}
      </div>
      <h3 class="settings-sub">Акцент</h3>
      <div class="accent-row" id="accentRow">
        ${['amber', 'rose', 'mint', 'violet', 'sky'].map((a) => `<button type="button" class="accent-dot accent-${a} ${p.accent === a ? 'is-active' : ''}" data-pref="accent" data-value="${a}" aria-label="${a}"></button>`).join('')}
      </div>
      <h3 class="settings-sub">Плотность</h3>
      <div class="segmented settings-seg" id="densitySeg">
        <button type="button" data-pref="density" data-value="comfortable" class="${p.density !== 'compact' ? 'is-active' : ''}">Комфорт</button>
        <button type="button" data-pref="density" data-value="compact" class="${p.density === 'compact' ? 'is-active' : ''}">Компактно</button>
      </div>
      <h3 class="settings-sub">Каталог: вид</h3>
      <div class="segmented settings-seg">
        <button type="button" data-pref="catalogView" data-value="grid" class="${(p.catalogView || 'grid') !== 'list' ? 'is-active' : ''}">Сетка</button>
        <button type="button" data-pref="catalogView" data-value="list" class="${p.catalogView === 'list' ? 'is-active' : ''}">Список</button>
      </div>
      <h3 class="settings-sub">Размер постеров</h3>
      <div class="segmented settings-seg" id="gridSeg">
        ${['sm', 'md', 'lg'].map((g) => `<button type="button" data-pref="gridSize" data-value="${g}" class="${(p.gridSize || 'md') === g ? 'is-active' : ''}">${{ sm: 'Компакт', md: 'Комфорт', lg: 'Крупно' }[g]}</button>`).join('')}
      </div>
      ${settingSwitch('reduceMotion', 'Уменьшить движение', p.reduceMotion)}`;
  }
  if (section === 'playback') {
    return `<h2>Просмотр</h2>
      ${settingSwitch('autoplay', 'Автопереход (серии)', p.autoplay)}
      ${settingSwitch('hoverTrailers', 'Трейлер при наведении в каталоге', p.hoverTrailers !== false)}
      ${settingSwitch('trailersFirst', 'Сначала предлагать трейлер в плеере', p.trailersFirst)}
      <label class="field">Плеер по умолчанию
        <select id="defaultPlayer">
          ${Object.entries(PLAYER_NAMES).filter(([id]) => id !== 'trailer').map(([id, label]) => `<option value="${id}" ${(p.defaultPlayer || 'auto') === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
      <label class="field">Панель «назад» в плеере
        <select id="playerChrome">
          <option value="auto" ${p.playerChrome !== 'always' ? 'selected' : ''}>Автоскрытие (не мешает)</option>
          <option value="always" ${p.playerChrome === 'always' ? 'selected' : ''}>Всегда видна</option>
        </select>
      </label>
      <p class="source-detail">Качество выбирается шестерёнкой внутри самого плеера. 4K / 2160p появляется только при наличии такого разрешения у выбранного источника и озвучки. Общая настройка сайта не может изменить качество стороннего iframe.</p>
      <button class="button button-primary" id="savePlayback">Сохранить</button>`;
  }
  if (section === 'hotkeys') {
    return `<h2>Горячие клавиши</h2>
      <div class="hotkey-list">
        <div><kbd>Esc</kbd><span>Назад / закрыть (везде)</span></div>
        <div><kbd>Backspace</kbd><span>Назад</span></div>
        <div><kbd>Ctrl</kbd>+<kbd>F</kbd><span>Быстрый поиск</span></div>
        <div><kbd>Ctrl</kbd>+<kbd>K</kbd><span>Командная палитра</span></div>
        <div><kbd>/</kbd><span>Открыть поиск</span></div>
        <div><kbd>R</kbd><span>Случайный фильм</span></div>
        <div><kbd>F</kbd><span>Fullscreen в плеере</span></div>
        <div><kbd>1</kbd>…<kbd>9</kbd><span>Источник плеера</span></div>
      </div>`;
  }
  if (section === 'account')
    return `<h2>Аккаунт</h2><label class="field">Имя<input id="displayName" value="${esc(s.user.displayName)}"></label><label class="field">Почта<input value="${esc(s.user.email)}" disabled></label><button class="button button-primary" id="saveAccount">Сохранить</button>`;
  if (section === 'security')
    return `<h2>Безопасность</h2><p>Сессии защищены httpOnly cookie.</p><button class="button button-danger" id="logoutAll">Выйти везде</button>`;
  return `<h2>Настройки</h2>`;
}
function settingSwitch(id, label, on) {
  return `<label class="switch setting-switch"><input id="${id}" type="checkbox" ${on ? 'checked' : ''}><span></span><b>${label}</b></label>`;
}
function profiles() {
  const s = getState();
  if (!s.user) return authGate();
  return shell(
    `<div class="route-page narrow"><header class="page-head"><p class="eyebrow">До пяти профилей</p><h1>Кто смотрит?</h1></header><div class="profiles-grid">${s.profiles
      .map(
        (p) =>
          `<button class="profile-card ${s.activeProfile === p.id ? 'is-active' : ''}" data-profile="${p.id}"><span>${esc(p.avatar || p.name[0])}</span><b>${esc(p.name)}</b><small>${p.isKid ? 'Детский' : 'Обычный'}</small></button>`
      )
      .join('')}<button class="profile-card add" id="addProfile"><span>＋</span><b>Добавить</b></button></div></div>`
  );
}
function authGate() {
  return authPage('login');
}
function authPage(mode) {
  return shell(`<div class="route-page"><section class="service-card"><p class="eyebrow">Личное пространство</p><h1>Твоё кино.<br>В твоём ритме.</h1><p>Мой список, история просмотра и настройки сохраняются на этом устройстве без регистрации. Скачай резервную копию, чтобы перенести их в другой браузер.</p><div class="service-card-actions"><button class="button button-primary" data-go="/watchlist">Мой список</button><button class="button button-secondary" data-export-library>Скачать библиотеку</button><label class="button button-secondary" for="importLibrary">Восстановить<input type="file" id="importLibrary" accept="application/json" hidden></label></div><p>Аккаунты и облачная библиотека пока работают на прежнем сайте. Данные между сайтами автоматически не синхронизируются.</p><a class="button button-ghost" href="https://kupuland.vercel.app/login" target="_blank" rel="noopener noreferrer">Открыть прежний аккаунт ↗</a></section></div>`);
}
function legacyAuthPage(mode) {
  const data = {
    login: ['С возвращением', 'Продолжите с того же места. Гостевой прогресс в этом браузере объединится с аккаунтом.'],
    register: ['Создайте аккаунт', 'Список, история и прогресс синхронизируются на всех устройствах. Гостевые данные из браузера тоже подтянутся.'],
    forgot: ['Восстановить пароль', 'Отправим одноразовую ссылку на почту. Мы не сообщим, зарегистрирован ли адрес.'],
    reset: ['Новый пароль', 'Ссылка действует ограниченное время и сработает один раз.'],
  }[mode];
  const passAttrs =
    mode === 'login'
      ? 'autocomplete="current-password" required'
      : 'autocomplete="new-password" minlength="8" required';
  const passHint =
    mode === 'register' || mode === 'reset'
      ? '<small class="field-hint">Минимум 8 символов</small>'
      : '';
  return shell(
    `<div class="auth-layout">
      <div class="auth-art"><div>${brand()}<p>Твой вечер.<br>Твоя история.</p></div></div>
      <section class="auth-card">
        <p class="eyebrow">KupuLand ID</p>
        <h1>${data[0]}</h1>
        <p>${data[1]}</p>
        <form id="authForm" data-mode="${mode}" novalidate>
          ${mode === 'register' ? `<label class="field">Имя<input name="name" autocomplete="name" required aria-describedby="err-name"><span class="field-error" id="err-name" role="alert" hidden></span></label>` : ''}
          <label class="field">Электронная почта
            <input name="email" type="email" autocomplete="email" inputmode="email" required aria-describedby="err-email">
            <span class="field-error" id="err-email" role="alert" hidden></span>
          </label>
          ${
            !['forgot'].includes(mode)
              ? `<label class="field">Пароль
                  <span class="password-row">
                    <input name="password" type="password" ${passAttrs} aria-describedby="err-password">
                    <button type="button" id="showPassword" aria-label="Показать пароль" aria-pressed="false">Показать</button>
                  </span>
                  ${passHint}
                  <span class="field-error" id="err-password" role="alert" hidden></span>
                </label>`
              : ''
          }
          ${
            mode === 'register'
              ? `<label class="accept"><input name="terms" type="checkbox" required> Принимаю <a href="/legal/terms" data-link>условия</a> и <a href="/legal/privacy" data-link>политику конфиденциальности</a></label>`
              : ''
          }
          <button class="button button-primary auth-submit" type="submit">
            ${mode === 'login' ? 'Войти' : mode === 'register' ? 'Создать аккаунт' : mode === 'forgot' ? 'Отправить ссылку' : 'Обновить пароль'}
          </button>
        </form>
        ${
          mode === 'login'
            ? `<button class="magic-button" id="magic" type="button">Войти по ссылке из почты</button>
               <p class="auth-magic-hint muted" id="magicHint" hidden></p>
               <div class="auth-links">${link('/forgot-password', 'Забыли пароль?')}${link('/register', 'Создать аккаунт')}</div>`
            : mode === 'register'
              ? `<div class="auth-links">${link('/login', 'Уже есть аккаунт? Войти')}</div>`
              : mode === 'forgot'
                ? `<div class="auth-links">${link('/login', '← Назад ко входу')}</div>`
                : ''
        }
        <div class="auth-legal muted">
          <a href="/legal/privacy" data-link>Конфиденциальность</a>
          <span>·</span>
          <a href="/legal/terms" data-link>Условия</a>
        </div>
        <div id="authMessage" class="auth-message" role="status" aria-live="polite" hidden></div>
      </section>
    </div>`,
    { minimal: true }
  );
}
function tokenPage(type) {
  return shell(
    `<div class="status-page"><div class="status-mark">${icon('mail')}</div><p class="eyebrow">Безопасный вход</p><h1>${type === 'verify' ? 'Подтверждаем почту' : 'Входим в KupuLand'}</h1><p id="tokenStatus">Проверяем одноразовую ссылку…</p></div>`,
    { minimal: true }
  );
}
async function collectionPage(c) {
  if (!c) return notFound();
  let list = c.ids.map(getTitle).filter(Boolean);
  if (list.length < 4) {
    try {
      const remote = asItems(
        await catalogAdapter.top({
          genre: c.genre || '',
          sort: c.sort || 'rating',
          time: 'all',
          limit: 24,
        })
      );
      rememberTitles(remote);
      list = remote.slice(0, 18);
    } catch {}
  }
  const heroImg = list[0]?.backdrop || list[0]?.poster || '';
  const heroStyle = heroImg ? `style="background-image:url('${esc(heroImg)}')"` : '';
  return shell(
    `<div class="collection-hero tone-1 has-cover" ${heroStyle}><div class="collection-hero-scrim"></div><div class="collection-hero-copy"><p class="eyebrow">Подборка редакции</p><h1>${esc(c.title)}</h1><p>${esc(c.description)}</p></div></div><div class="route-page"><div class="catalog-grid">${list.length ? list.map((t) => poster(t)).join('') : empty('Пусто', 'Не удалось загрузить подборку', 'В каталог', '/catalog')}</div></div>`
  );
}
function legal(type) {
  const text = {
    privacy: [
      'Конфиденциальность',
      'Мы храним только данные, необходимые для аккаунта, списка и прогресса. Пароли сохраняются только в виде стойкого хеша. Сессии используют защищённые httpOnly cookie.',
    ],
    terms: [
      'Условия использования',
      'KupuLand предоставляет интерфейс каталога и просмотра. Пользователь обязан соблюдать применимое законодательство и права правообладателей.',
    ],
    dmca: [
      'Политика контента',
      'Источники воспроизведения подключаются через независимые адаптеры. Для обращения правообладателя укажи тайтл, подтверждение прав и напиши в Telegram @kupuland.',
    ],
    about: [
      'О KupuLand',
      'Ночной кинематографичный портал, где красиво искать, удобно смотреть и невозможно потерять прогресс. Каталог — Kinopoisk.dev.',
    ],
  }[type];
  return shell(
    `<article class="legal-page"><p class="eyebrow">KupuLand</p><h1>${text[0]}</h1><p>${text[1]}</p><h2>Главное</h2><p>Мы используем принцип минимизации данных, ограничиваем доступ и не продаём персональную информацию.</p><h2>Контакты</h2><p><a href="https://t.me/kupuland" target="_blank" rel="noopener noreferrer">Telegram @kupuland</a></p></article>`
  );
}

function qualityBadge(q) {
  const qn = normalizeTvQuality(q);
  if (!qn) return '';
  const map = { '4K': 'uhd', FHD: 'fhd', HD: 'hd', SD: 'sd' };
  const cls = map[qn] || 'hd';
  return `<span class="tv-q tv-q-${cls}">${esc(qn)}</span>`;
}

function normalizeTvQuality(q) {
  const s = String(q || '').trim();
  if (!s) return '';
  const n = s.toLowerCase().replace(/\s+/g, '');
  if (/576|480|360|240|sd|pal/.test(n)) return 'SD';
  if (/2160|4k|uhd|ultra/.test(n)) return '4K';
  if (/1080|fhd|fullhd|full-hd/.test(n)) return 'FHD';
  if (/720/.test(n)) return 'HD';
  if (n === 'hd' || s === 'HD') return 'HD';
  if (s === '4K' || s === 'FHD' || s === 'SD') return s;
  return '';
}

function dedupeTvChannels(list = []) {
  const byId = new Map();
  const byKey = new Map();
  for (const c of list) {
    if (!c?.id || !c?.name) continue;
    const q = normalizeTvQuality(c.quality);
    const ch = { ...c, quality: q };
    if (byId.has(ch.id)) continue;
    const key = `${String(ch.name).toLowerCase().replace(/\s+/g, ' ').trim()}|${ch.url || ''}`;
    if (byKey.has(key)) continue;
    byId.set(ch.id, ch);
    byKey.set(key, ch);
  }
  return [...byId.values()];
}

function getTvFavs() {
  try {
    return JSON.parse(localStorage.getItem('kupu:tv-favs') || '[]');
  } catch {
    return [];
  }
}
function setTvFavs(ids) {
  try {
    localStorage.setItem('kupu:tv-favs', JSON.stringify(ids.slice(0, 80)));
  } catch {}
}
function toggleTvFav(id) {
  const ids = getTvFavs();
  const i = ids.indexOf(id);
  if (i >= 0) ids.splice(i, 1);
  else ids.unshift(id);
  setTvFavs(ids);
  return ids.includes(id);
}
function getTvRecent() {
  try {
    return JSON.parse(localStorage.getItem('kupu:tv-recent') || '[]');
  } catch {
    return [];
  }
}
function pushTvRecent(ch) {
  if (!ch?.id) return;
  const list = getTvRecent().filter((x) => x.id !== ch.id);
  list.unshift({ id: ch.id, name: ch.name, logo: ch.logo || '', quality: ch.quality || '', genre: ch.genre || '' });
  try {
    localStorage.setItem('kupu:tv-recent', JSON.stringify(list.slice(0, 24)));
  } catch {}
}

function tvChannelCard(ch, genres = TV_GENRES_FALLBACK) {
  const logo = ch.logo
    ? `<img class="tv-logo" src="${esc(ch.logo)}" alt="${esc(ch.name || 'Канал')}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
    : `<span class="tv-logo-fallback" aria-hidden="true">${esc((ch.name || '?')[0])}</span>`;
  const qBadge = qualityBadge(ch.quality);
  const fav = getTvFavs().includes(ch.id);
  return `<a class="tv-card" href="/tv/watch/${esc(ch.id)}" data-link>
    <div class="tv-card-art">${logo}${qBadge}${fav ? '<span class="tv-fav-mark" title="В избранном">★</span>' : ''}</div>
    <div class="tv-card-meta">
      <h3 title="${esc(ch.name)}">${esc(ch.name)}</h3>
      <p>${esc(genreLabel(genres, ch.genre))}${ch.country ? ` · ${esc(ch.country)}` : ''}${ch.language ? ` · ${esc(ch.language)}` : ''}</p>
    </div>
  </a>`;
}

async function loadHomeTvRails() {
  const popRail = document.querySelector('#homeTvPopularRail');
  if (!popRail) return;
  try {
    const pop = await fetchTvList({ genre: 'popular', limit: 10 });
    const genres = pop.genres || TV_GENRES_FALLBACK;
    const items = dedupeTvChannels(pop.channels || []).slice(0, 10);
    popRail.innerHTML = items.length
      ? items.map((c) => tvChannelCard(c, genres)).join('')
      : `<p class="muted">Нет каналов · <a href="/tv" data-link>открыть ТВ</a></p>`;
    bindMinimal();
  } catch (e) {
    popRail.innerHTML = `<p class="muted">ТВ недоступно: ${esc(e.message || 'ошибка')} · <button type="button" class="linkish" id="homeTvRetry">Повторить</button></p>`;
    document.querySelector('#homeTvRetry')?.addEventListener('click', () => loadHomeTvRails());
    bindMinimal();
  }
}

async function tvPage() {
  const params = new URLSearchParams(location.search);
  const genre = params.get('genre') || 'popular';
  const quality = params.get('quality') || '';
  const country = params.get('country') || '';
  const q = (params.get('q') || '').trim();
  const PER_CAT = 10;

  let data;
  let genres = TV_GENRES_FALLBACK;
  let showList = [];
  let rails = '';
  let catalogTotal = 0;
  let uhdCount = 0;
  let err = '';
  let source = '';

  const applyLocalFilters = (list) => {
    let out = dedupeTvChannels(list).map((c) => ({ ...c, quality: normalizeTvQuality(c.quality) }));
    if (quality) out = out.filter((c) => c.quality === quality);
    if (country) out = out.filter((c) => String(c.country || '').toUpperCase() === country.toUpperCase());
    return out;
  };

  try {
    if (genre === 'favorites') {
      const favIds = new Set(getTvFavs());
      const pack = await fetchTvList({ genre: 'popular', limit: 400 });
      genres = pack.genres || TV_GENRES_FALLBACK;
      showList = applyLocalFilters((pack.channels || []).filter((c) => favIds.has(c.id)));
      // preserve fav order
      const order = getTvFavs();
      showList.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      catalogTotal = showList.length;
      source = pack.source || '';
    } else if (genre === 'recent') {
      const recent = getTvRecent();
      showList = recent.map((r) => ({ ...r, quality: normalizeTvQuality(r.quality) }));
      if (quality) showList = showList.filter((c) => c.quality === quality);
      catalogTotal = showList.length;
      source = 'local';
    } else if (genre === 'popular' && !q && !quality && !country) {
      data = await fetchTvGrouped();
      genres = Array.isArray(data.genres) && data.genres.length ? data.genres : TV_GENRES_FALLBACK;
      showList = applyLocalFilters(data.groups?.popular || []).slice(0, PER_CAT);
      catalogTotal = data.total || showList.length;
      uhdCount = (data.groups?.uhd || []).length;
      source = data.source || '';
      if (!showList.length) {
        const list = await fetchTvList({ genre: 'popular', limit: 40 });
        showList = applyLocalFilters(list.channels || []).slice(0, PER_CAT);
        catalogTotal = list.catalogTotal || showList.length;
        genres = list.genres || genres;
        source = list.source || source;
      }
      rails = genres
        .filter((g) => g.id !== 'popular')
        .map((g) => {
          const items = applyLocalFilters(data.groups?.[g.id] || []).slice(0, PER_CAT);
          if (!items.length) return '';
          const more = (data.groups?.[g.id] || []).length > PER_CAT;
          return `<section class="section tv-section">
            <div class="section-heading"><h2>${g.icon || ''} ${esc(g.label)}</h2>${link(`/tv?genre=${g.id}`, more ? 'Все →' : 'Все →')}</div>
            <div class="tv-rail">${items.map((c) => tvChannelCard(c, genres)).join('')}</div>
          </section>`;
        })
        .join('');
    } else {
      data = await fetchTvList({
        genre: genre === 'favorites' || genre === 'recent' ? 'popular' : genre,
        quality,
        q,
        limit: 200,
      });
      genres = Array.isArray(data.genres) && data.genres.length ? data.genres : TV_GENRES_FALLBACK;
      showList = applyLocalFilters(data.channels || []);
      catalogTotal = data.catalogTotal || data.total || showList.length;
      uhdCount = data.uhdCount || 0;
      source = data.source || '';
    }
  } catch (e) {
    err = e.message || 'Ошибка загрузки';
  }

  const baseQs = (extra = {}) => {
    const p = new URLSearchParams();
    const g = extra.genre ?? genre;
    const qq = extra.quality ?? quality;
    const cc = extra.country ?? country;
    const sq = extra.q ?? q;
    if (g && g !== 'popular') p.set('genre', g);
    if (qq) p.set('quality', qq);
    if (cc) p.set('country', cc);
    if (sq) p.set('q', sq);
    const s = p.toString();
    return s ? `?${s}` : '';
  };

  const extraGenres = [
    { id: 'favorites', label: 'Избранное', icon: '★' },
    { id: 'recent', label: 'Недавние', icon: '◷' },
    ...genres,
  ];
  const genreChips = extraGenres
    .map(
      (g) =>
        `<a href="/tv${baseQs({ genre: g.id === 'popular' ? 'popular' : g.id })}" data-link class="tv-genre-chip ${genre === g.id ? 'is-active' : ''}"><span>${g.icon || ''}</span>${esc(g.label)}${g.id === 'uhd' && uhdCount ? ` · ${uhdCount}` : ''}</a>`
    )
    .join('');
  const qualityChips = ['', '4K', 'FHD', 'HD', 'SD']
    .map((qq) => {
      const label = qq || 'Все качества';
      return `<a href="/tv${baseQs({ quality: qq })}" data-link class="tv-q-chip ${quality === qq ? 'is-active' : ''}">${esc(label)}</a>`;
    })
    .join('');
  const countryChips = ['', 'RU', 'US', 'GB', 'DE', 'FR', 'TR']
    .map((cc) => {
      const labels = { '': 'Все страны', RU: 'Россия', US: 'США', GB: 'UK', DE: 'Германия', FR: 'Франция', TR: 'Турция' };
      return `<a href="/tv${baseQs({ country: cc })}" data-link class="tv-q-chip ${country === cc ? 'is-active' : ''}">${esc(labels[cc] || cc)}</a>`;
    })
    .join('');

  const gridHtml = showList.length
    ? showList.map((c) => tvChannelCard(c, genres)).join('')
    : empty(
        genre === 'favorites' ? 'Нет избранных каналов' : genre === 'recent' ? 'Пока нет недавних' : 'Каналы не загрузились',
        err || (genre === 'favorites' ? 'Откройте канал и добавьте в избранное.' : 'Обновите страницу или смените фильтр.'),
        'Популярные',
        '/tv'
      );

  return shell(`
    <div class="route-page tv-page">
      <header class="page-head tv-head">
        <p class="eyebrow">${icon('tv', 'i-inline')} Онлайн-ТВ · ${esc(source || 'iptv-org')}</p>
        <h1>ТВ</h1>
        <p>Поиск, категории и избранное. В подборках — до ${PER_CAT} каналов, остальные по кнопке «Все».</p>
        ${err ? `<p class="error-text" role="alert" style="margin-top:10px">${esc(err)}</p>` : ''}
      </header>
      <form class="tv-search" id="tvSearchForm" action="/tv" method="get">
        <input type="search" name="q" value="${esc(q)}" placeholder="Название канала…" autocomplete="off" aria-label="Поиск телеканалов">
        ${genre !== 'popular' ? `<input type="hidden" name="genre" value="${esc(genre)}">` : ''}
        ${quality ? `<input type="hidden" name="quality" value="${esc(quality)}">` : ''}
        ${country ? `<input type="hidden" name="country" value="${esc(country)}">` : ''}
        <button class="button button-primary compact" type="submit">Найти</button>
      </form>
      <div class="tv-genre-bar" role="navigation" aria-label="Категории ТВ">${genreChips}</div>
      <div class="tv-q-bar" role="navigation" aria-label="Качество">${qualityChips}</div>
      <div class="tv-q-bar" role="navigation" aria-label="Страна">${countryChips}</div>
      ${
        genre === 'popular' && !q && !quality && !country
          ? `<section class="section tv-section">
              <div class="section-heading"><h2>★ Популярные</h2><span class="muted">${showList.length} · всего ~${catalogTotal || '…'}</span></div>
              <div class="tv-grid">${gridHtml}</div>
            </section>${rails}`
          : `<section class="section tv-section">
              <div class="section-heading"><h2>${esc(genreLabel(genres, genre) || (genre === 'favorites' ? 'Избранное' : genre === 'recent' ? 'Недавние' : genre))}${quality ? ` · ${esc(quality)}` : ''}${country ? ` · ${esc(country)}` : ''}${q ? ` · «${esc(q)}»` : ''}</h2><span class="muted">${showList.length}</span></div>
              <div class="tv-grid">${gridHtml}</div>
            </section>`
      }
    </div>`);
}

async function tvWatch(id) {
  let ch = await fetchTvChannel(id);
  // fallback: search in popular/uhd lists
  if (!ch) {
    try {
      const pack = await fetchTvList({ genre: 'popular', limit: 500 });
      ch = (pack.channels || []).find((c) => c.id === id) || null;
      if (!ch) {
        const uhd = await fetchTvList({ genre: 'uhd', limit: 300 });
        ch = (uhd.channels || []).find((c) => c.id === id) || null;
      }
    } catch {}
  }
  if (!ch) {
    return shell(
      `<div class="route-page"><div class="empty-state"><h2>Канал не найден</h2><p>Поток мог устареть. Выберите другой.</p><button class="button button-primary" data-go="/tv">К каналам</button></div></div>`
    );
  }

  ch = { ...ch, quality: normalizeTvQuality(ch.quality) };
  pushTvRecent(ch);
  const isFav = getTvFavs().includes(ch.id);

  let related = [];
  let popular = [];
  try {
    const [rel, pop] = await Promise.all([
      fetchTvList({ genre: ch.genre === 'uhd' ? 'uhd' : ch.genre || 'popular', limit: 16 }),
      fetchTvList({ genre: 'popular', limit: 12 }),
    ]);
    related = dedupeTvChannels(rel.channels || []).filter((c) => c.id !== ch.id).slice(0, 10);
    popular = dedupeTvChannels(pop.channels || []).filter((c) => c.id !== ch.id).slice(0, 10);
  } catch {}

  // Always use video + HLS (proxy for CORS). No YouTube embeds.
  const streamUrl = proxiedStreamUrl(ch.url, { ua: ch.ua || '' });
  const alts = [ch.url, ...(Array.isArray(ch.alts) ? ch.alts : [])].filter(Boolean);
  let altsB64 = '';
  try {
    altsB64 = btoa(unescape(encodeURIComponent(JSON.stringify(alts))));
  } catch {
    altsB64 = btoa('[]');
  }
  return shell(
    `<div class="tv-watch-page" data-tv-id="${esc(ch.id)}" data-tv-type="hls" data-tv-url="${esc(streamUrl)}" data-tv-raw="${esc(ch.url)}" data-tv-ua="${esc(ch.ua || '')}" data-tv-alts-b64="${altsB64}">
      <div class="tv-watch-stage">
        <div class="tv-watch-screen">
          <video class="tv-player-video" id="tvVideo" controls playsinline autoplay controlslist="nodownload"></video>
          <div class="tv-watch-loading" id="tvLoading"><div class="skeleton-pulse"></div><p>Подключаем поток…</p></div>
          <div class="tv-watch-error" id="tvError" hidden role="alert">
            <p>Канал недоступен</p>
            <button type="button" class="button button-primary compact" id="tvErrorRetry">Повторить</button>
            <button type="button" class="button button-ghost compact" data-go="/tv">К списку</button>
          </div>
        </div>
      </div>
      <div class="tv-watch-dock">
        <div class="tv-watch-info">
          <button type="button" class="player-bar-btn" data-go="/tv" aria-label="К списку ТВ">${icon('back')}</button>
          <div>
            <h1>${esc(ch.name)}</h1>
            <p>${qualityBadge(ch.quality)} <span class="muted">${esc(genreLabel(null, ch.genre))}${ch.country ? ` · ${esc(ch.country)}` : ''} · IPTV</span></p>
          </div>
        </div>
        <div class="tv-watch-actions">
          <button type="button" class="button button-ghost compact ${isFav ? 'is-active' : ''}" id="tvFav" aria-pressed="${isFav ? 'true' : 'false'}" aria-label="${isFav ? 'Убрать из избранного' : 'В избранное'}">${isFav ? '★ В избранном' : '☆ Избранное'}</button>
          <button type="button" class="button button-ghost compact" id="tvRetry">Переподключить</button>
          <button type="button" class="button button-ghost compact" id="tvAlt" ${alts.length < 2 ? 'hidden' : ''}>Другой поток</button>
          <a class="button button-secondary compact" href="/tv" data-link>Все каналы</a>
        </div>
      </div>
      <div class="route-page tv-watch-more">
        <section class="section">
          <div class="section-heading"><h2>Похожие</h2></div>
          <div class="tv-rail">${(related.length ? related : popular).map((c) => tvChannelCard(c)).join('') || '<p class="muted">—</p>'}</div>
        </section>
        <section class="section">
          <div class="section-heading"><h2>★ Популярные</h2></div>
          <div class="tv-rail">${popular.map((c) => tvChannelCard(c)).join('') || '<p class="muted">—</p>'}</div>
        </section>
      </div>
    </div>`,
    { cinema: true }
  );
}

function ensureHls(cb) {
  if (window.Hls) return cb();
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
  s.onload = () => cb();
  s.onerror = () => cb(new Error('hls load failed'));
  document.head.appendChild(s);
}

function destroyTvHls() {
  try {
    if (window.__kupuHls) {
      window.__kupuHls.destroy();
      window.__kupuHls = null;
    }
  } catch {}
}

function initTvPlayer() {
  const root = document.querySelector('.tv-watch-page');
  if (!root) return;
  destroyTvHls();
  const ua = root.dataset.tvUa || '';
  let alts = [];
  try {
    if (root.dataset.tvAltsB64) {
      alts = JSON.parse(decodeURIComponent(escape(atob(root.dataset.tvAltsB64))));
    }
  } catch {
    alts = [];
  }
  if (!alts.length && root.dataset.tvRaw) alts = [root.dataset.tvRaw];
  let altIndex = 0;
  const loading = document.querySelector('#tvLoading');
  const video = document.querySelector('#tvVideo');
  let triedDirect = false;
  let recoverCount = 0;

  const errBox = document.querySelector('#tvError');
  const hideLoad = () => {
    if (loading) loading.hidden = true;
  };
  const showLoad = (t) => {
    if (errBox) errBox.hidden = true;
    if (loading) {
      loading.hidden = false;
      const p = loading.querySelector('p');
      if (p && t) p.textContent = t;
    }
  };
  const showError = (msg) => {
    hideLoad();
    if (errBox) {
      errBox.hidden = false;
      const p = errBox.querySelector('p');
      if (p) p.textContent = msg || 'Канал недоступен';
    } else {
      showToast(msg || 'Канал недоступен');
    }
  };
  const qualityFromHeight = (h) => {
    if (!h) return '';
    if (h >= 2000) return '4K';
    if (h >= 1000) return 'FHD';
    if (h >= 700) return 'HD';
    if (h > 0) return 'SD';
    return '';
  };
  const applyStreamQuality = (height) => {
    const q = qualityFromHeight(height);
    if (!q) return;
    const badge = document.querySelector('.tv-watch-info .tv-q');
    if (badge) {
      badge.className = `tv-q tv-q-${q === '4K' ? 'uhd' : q.toLowerCase()}`;
      badge.textContent = q;
    }
  };

  const toPlayable = (rawUrl) => {
    if (!rawUrl) return '';
    if (String(rawUrl).includes('/api/tv-proxy')) return rawUrl;
    // CDN with CORS * — play direct (faster, no Edge segment limits)
    try {
      const h = new URL(rawUrl).hostname;
      if (/(^|\.)cinerama\.uz$/i.test(h) || /(^|\.)cdnvideo\.ru$/i.test(h)) return rawUrl;
    } catch {
      /* proxy */
    }
    return proxiedStreamUrl(rawUrl, { ua });
  };

  const tryNextAlt = () => {
    if (altIndex + 1 >= alts.length) return false;
    altIndex += 1;
    showToast(`Запасной поток ${altIndex + 1}/${alts.length}…`);
    destroyTvHls();
    start(toPlayable(alts[altIndex]), alts[altIndex]);
    return true;
  };

  const start = (src, rawOverride) => {
    const raw = rawOverride || alts[altIndex] || root.dataset.tvRaw || src;
    if (!video || !src) {
      hideLoad();
      return;
    }
    showLoad('Подключаем IPTV-поток…');
    // Safari native HLS
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.play?.().catch(() => {});
      video.addEventListener('playing', hideLoad, { once: true });
      video.addEventListener(
        'error',
        () => {
          if (!tryNextAlt()) showError('Поток недоступен. Попробуйте другой канал или повтор.');
        },
        { once: true }
      );
      setTimeout(hideLoad, 6000);
      return;
    }
    ensureHls((err) => {
      if (err || !window.Hls || !window.Hls.isSupported()) {
        video.src = src;
        video.play?.().catch(() => {});
        hideLoad();
        showToast('Попробуй другой канал — браузер без HLS');
        return;
      }
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        manifestLoadingTimeOut: 20000,
        fragLoadingTimeOut: 25000,
        levelLoadingTimeOut: 20000,
        xhrSetup(xhr) {
          xhr.withCredentials = false;
        },
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        // pick highest quality level when available; label from real resolution
        try {
          if (hls.levels?.length) {
            const best = hls.levels.reduce(
              (bestIdx, lvl, i) => (lvl.height > (hls.levels[bestIdx]?.height || 0) ? i : bestIdx),
              0
            );
            hls.currentLevel = best;
            applyStreamQuality(hls.levels[best]?.height);
          }
        } catch {
          /* auto */
        }
        video.play?.().catch(() => {});
        hideLoad();
        recoverCount = 0;
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (!data?.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && recoverCount < 2) {
          recoverCount += 1;
          showLoad('Переподключение…');
          try {
            hls.startLoad();
            return;
          } catch {
            /* fall through */
          }
        }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && recoverCount < 3) {
          recoverCount += 1;
          try {
            hls.recoverMediaError();
            return;
          } catch {
            /* fall through */
          }
        }
        // fallback: try direct URL without proxy once
        if (!triedDirect && src.includes('/api/tv-proxy') && raw && raw !== src) {
          triedDirect = true;
          showToast('Пробуем прямой поток…');
          destroyTvHls();
          start(raw, raw);
          return;
        }
        if (tryNextAlt()) return;
        showError('Поток недоступен. Нажмите «Повторить» или выберите другой канал.');
      });
      window.__kupuHls = hls;
    });
  };

  const retryPlay = () => {
    if (errBox) errBox.hidden = true;
    destroyTvHls();
    triedDirect = false;
    recoverCount = 0;
    start(toPlayable(alts[altIndex] || root.dataset.tvRaw), alts[altIndex]);
  };
  document.querySelector('#tvRetry')?.addEventListener('click', retryPlay);
  document.querySelector('#tvErrorRetry')?.addEventListener('click', retryPlay);
  document.querySelector('#tvAlt')?.addEventListener('click', () => {
    if (!tryNextAlt()) showToast('Других потоков нет');
  });

  start(toPlayable(alts[0] || root.dataset.tvRaw), alts[0]);
}

async function route() {
  const path = location.pathname;
  const seg = path.split('/').filter(Boolean);
  if (path === '/') return home();
  if (path === '/catalog') return catalog();
  if (path === '/search') return catalog('search');
  if (path === '/top') return catalog('top');
  if (path === '/new') return catalog('new');
  if (path === '/tv' || path === '/tv/') return tvPage();
  if (seg[0] === 'tv' && seg[1] === 'watch' && seg[2]) return tvWatch(seg[2]);
  if (['movie', 'series'].includes(seg[0])) return titlePage(seg[1]);
  if (seg[0] === 'watch') return player(seg[1]);
  if (seg[0] === 'collection') return collectionPage(getCollection(seg[1]));
  if (path === '/watchlist' || path === '/favorites') return await library(path.slice(1));
  if (path === '/history') return await library('history');
  if (path === '/continue') return await library('continue');
  if (path === '/profile') return profile();
  if (path === '/profiles' || path === '/profiles/manage') return profiles();
  if (seg[0] === 'settings') return settings(seg[1] || 'appearance');
  if (seg[0] === 'admin') {
    const section = seg[1] || 'overview';
    return adminRoute((html) => shell(html, { admin: true }), section);
  }
  if (path === '/login') return authPage('login');
  if (path === '/register') return authPage('register');
  if (path === '/forgot-password') return authPage('forgot');
  if (path === '/reset-password') return authPage('reset');
  if (path === '/verify-email') return tokenPage('verify');
  if (path === '/auth/magic') return tokenPage('magic');
  if (seg[0] === 'legal') return legal(seg[1]);
  if (path === '/about') return legal('about');
  return notFound();
}

function pageMeta() {
  const h1 = document.querySelector('h1')?.textContent?.trim() || '';
  const path = location.pathname;
  const origin = location.origin || 'https://kupuland.vercel.app';
  const canonicalPath = path === '/' ? '/' : path.replace(/\/$/, '') || '/';
  // Strip filter query from canonical to avoid duplicate index pages
  const hasIndexableQuery = path === '/search' && new URLSearchParams(location.search).get('q');
  const canonical = `${origin}${canonicalPath}${hasIndexableQuery ? location.search : ''}`;

  if (path === '/') {
    return {
      title: 'KupuLand — фильмы, сериалы и онлайн-ТВ',
      description: 'Смотрите фильмы, сериалы и онлайн-ТВ на KupuLand: каталог, поиск, избранное и прогресс на всех устройствах.',
      canonical,
      ogImage: `${origin}/favicon.svg`,
    };
  }
  if (path.startsWith('/watch/')) {
    return {
      title: h1 ? `${h1} — смотреть онлайн | KupuLand` : 'Смотреть онлайн | KupuLand',
      description: h1 ? `Смотрите «${h1}» онлайн на KupuLand.` : 'Онлайн-просмотр на KupuLand.',
      canonical,
      robots: 'noindex,follow',
    };
  }
  if (path.startsWith('/movie/') || path.startsWith('/series/')) {
    return {
      title: h1 ? `${h1} — ${path.startsWith('/series/') ? 'сериал' : 'фильм'} | KupuLand` : 'Карточка | KupuLand',
      description: document.querySelector('.hero-copy, .overview, #overviewText')?.textContent?.trim()?.slice(0, 160) || `Смотрите «${h1}» на KupuLand.`,
      canonical,
    };
  }
  if (path === '/catalog' || path === '/top' || path === '/new') {
    const labels = { '/catalog': 'Каталог', '/top': 'Топ рейтинга', '/new': 'Новинки' };
    return {
      title: `${labels[path] || 'Каталог'} фильмов и сериалов | KupuLand`,
      description: 'Фильтры по жанру, году, стране, рейтингу и типу. Каталог KupuLand.',
      canonical: `${origin}${path}`,
      robots: location.search ? 'noindex,follow' : 'index,follow',
    };
  }
  if (path === '/search') {
    const qq = new URLSearchParams(location.search).get('q') || '';
    return {
      title: qq ? `Поиск: ${qq} | KupuLand` : 'Поиск | KupuLand',
      description: 'Поиск фильмов, сериалов и телеканалов на KupuLand.',
      canonical: qq ? `${origin}/search?q=${encodeURIComponent(qq)}` : `${origin}/search`,
      robots: 'noindex,follow',
    };
  }
  if (path.startsWith('/tv')) {
    return {
      title: path.startsWith('/tv/watch/') && h1 ? `${h1} — ТВ | KupuLand` : 'Онлайн-ТВ | KupuLand',
      description: 'Популярные телеканалы, IPTV, избранное и поиск по каналам на KupuLand.',
      canonical: path.startsWith('/tv/watch/') ? `${origin}${path}` : `${origin}/tv`,
      robots: path === '/tv' && location.search ? 'noindex,follow' : 'index,follow',
    };
  }
  if (path.startsWith('/collection/')) {
    return {
      title: h1 ? `${h1} — подборка | KupuLand` : 'Подборка | KupuLand',
      description: document.querySelector('.collection-hero-copy p:last-child')?.textContent?.trim() || 'Редакционная подборка KupuLand.',
      canonical,
    };
  }
  if (path.startsWith('/login') || path.startsWith('/register') || path.startsWith('/auth') || path.includes('password')) {
    return {
      title: 'Вход | KupuLand',
      description: 'Войдите в KupuLand, чтобы синхронизировать прогресс и список.',
      canonical,
      robots: 'noindex,follow',
    };
  }
  if (path.startsWith('/settings') || path.startsWith('/admin') || path.startsWith('/profile')) {
    return { title: `${h1 || 'Кабинет'} | KupuLand`, description: 'KupuLand', canonical, robots: 'noindex,follow' };
  }
  if (path.startsWith('/legal/')) {
    return { title: `${h1 || 'Документы'} | KupuLand`, description: h1 || 'Юридическая информация KupuLand', canonical };
  }
  return {
    title: h1 ? `${h1} | KupuLand` : 'KupuLand — фильмы, сериалы и онлайн-ТВ',
    description: 'KupuLand — фильмы, сериалы и онлайн-ТВ.',
    canonical,
  };
}

function applyPageMeta() {
  const meta = pageMeta();
  document.title = meta.title;
  const ensure = (sel, attr, create) => {
    let el = document.querySelector(sel);
    if (!el && create) {
      el = document.createElement(create.tag);
      if (create.attrs) Object.entries(create.attrs).forEach(([k, v]) => el.setAttribute(k, v));
      document.head.appendChild(el);
    }
    if (el && attr === 'text') el.textContent = meta[create?.key] || '';
    return el;
  };
  let desc = document.querySelector('meta[name="description"]');
  if (!desc) {
    desc = document.createElement('meta');
    desc.setAttribute('name', 'description');
    document.head.appendChild(desc);
  }
  desc.setAttribute('content', meta.description || '');

  let robots = document.querySelector('meta[name="robots"]');
  if (!robots) {
    robots = document.createElement('meta');
    robots.setAttribute('name', 'robots');
    document.head.appendChild(robots);
  }
  robots.setAttribute('content', meta.robots || 'index,follow');

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', meta.canonical || location.href);

  const og = {
    'og:title': meta.title,
    'og:description': meta.description,
    'og:url': meta.canonical,
    'og:type': 'website',
    'og:site_name': 'KupuLand',
    'og:locale': 'ru_RU',
    'og:image': meta.ogImage || `${location.origin}/favicon.svg`,
    'twitter:card': 'summary_large_image',
    'twitter:title': meta.title,
    'twitter:description': meta.description,
    'twitter:image': meta.ogImage || `${location.origin}/favicon.svg`,
  };
  for (const [key, val] of Object.entries(og)) {
    const isTw = key.startsWith('twitter:');
    const sel = isTw ? `meta[name="${key}"]` : `meta[property="${key}"]`;
    let el = document.querySelector(sel);
    if (!el) {
      el = document.createElement('meta');
      if (isTw) el.setAttribute('name', key);
      else el.setAttribute('property', key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', val || '');
  }

  // JSON-LD for home / content pages
  let ld = document.querySelector('#kupu-jsonld');
  if (!ld) {
    ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.id = 'kupu-jsonld';
    document.head.appendChild(ld);
  }
  const path = location.pathname;
  if (path === '/') {
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'KupuLand',
      url: meta.canonical,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${location.origin}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    });
  } else if (path.startsWith('/movie/') || path.startsWith('/series/')) {
    const h1 = document.querySelector('h1')?.textContent?.trim();
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': path.startsWith('/series/') ? 'TVSeries' : 'Movie',
      name: h1 || 'KupuLand',
      url: meta.canonical,
      description: meta.description,
    });
  } else {
    ld.textContent = '';
  }
}

function pageTitle() {
  return pageMeta().title.replace(/\s*\|\s*KupuLand$/, '').replace(/^KupuLand — /, '');
}

function teardownInfinite() {
  infiniteIO?.disconnect();
  infiniteIO = null;
  infiniteCtrl = null;
}

function bindPosterFallbacks(root = document) {
  root.querySelectorAll('[data-poster-url]').forEach((el) => {
    if (el.dataset.fallbackBound) return;
    el.dataset.fallbackBound = '1';
    const url = el.getAttribute('data-poster-url');
    if (!url) return;
    const img = new Image();
    img.onerror = () => {
      el.style.backgroundImage = '';
      el.classList.add('poster-broken');
      if (!el.querySelector('.poster-title')) {
        const card = el.closest('.movie-card');
        const title = card?.querySelector('h3')?.textContent || '';
        el.insertAdjacentHTML('beforeend', `<div class="poster-title">${esc(title)}</div>`);
      }
    };
    img.src = url;
  });
}

function bindCatalogCardEvents(root = document) {
  root.querySelectorAll('[data-title]').forEach((c) => {
    if (c.dataset.bound) return;
    c.dataset.bound = '1';
    c.addEventListener('click', (e) => {
      if (!e.target.closest('button')) {
        const t = getTitle(c.dataset.title);
        go(`/${t?.type || 'movie'}/${c.dataset.title}`);
      }
    });
  });
  root.querySelectorAll('[data-watch]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = b.dataset.watchQ || '';
      go(`/watch/${b.dataset.watch}${q}`);
    });
  });
  root.querySelectorAll('[data-favorite]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = getTitle(b.dataset.favorite) || { id: b.dataset.favorite, title: 'Тайтл' };
      const on = toggleLibrary(t);
      showToast(on ? 'В «Смотреть позже»' : 'Убрано из списка');
      b.classList.toggle('is-favorite', on);
      b.setAttribute('aria-label', on ? 'Убрать из «Смотреть позже»' : 'Смотреть позже');
    });
  });
  bindPosterFallbacks(root);
  bindHoverTrailers(root);
}

const trailerCache = new Map(); // id -> { streamUrl, embedUrl, poster, kind }
let activeHoverCard = null;

function trailerMediaHtml(info, { preview = false } = {}) {
  if (!info) return '';
  // Native video fills poster and autoplays reliably
  if (info.streamUrl) {
    return `<video
      class="card-trailer-video"
      src="${esc(info.streamUrl)}"
      ${info.poster ? `poster="${esc(info.poster)}"` : ''}
      autoplay
      muted
      playsinline
      loop
      preload="auto"
      ${preview ? '' : 'controls'}
    ></video>`;
  }
  const src = normalizeTrailerEmbed(info.embedUrl || '', { autoplay: true, mute: true });
  if (!src || !src.startsWith('https://')) return '';
  return `<iframe
    class="card-trailer-iframe"
    src="${esc(src)}"
    title="Трейлер"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
    allowfullscreen
    referrerpolicy="strict-origin-when-cross-origin"
    loading="eager"
  ></iframe>`;
}

async function resolveTrailerInfo(id) {
  if (!id) return null;
  if (trailerCache.has(id)) return trailerCache.get(id);

  try {
    // Prefer dedicated resolver (extracts HLS from poiskkino for native <video>)
    const res = await fetch(`/api/trailer?id=${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.streamUrl || data?.embedUrl) {
        const info = {
          streamUrl: data.streamUrl || null,
          embedUrl: data.embedUrl || null,
          poster: data.poster || null,
          kind: data.kind || (data.streamUrl ? 'stream' : 'iframe'),
        };
        trailerCache.set(id, info);
        return info;
      }
    }
  } catch {}

  // Fallback via detail API
  try {
    const detail = await catalogAdapter.detail(id);
    if (detail) rememberTitle(detail);
    const raw = detail?.trailers?.[0]?.embedUrl || detail?.trailers?.[0]?.url || '';
    const embed = normalizeTrailerEmbed(raw, { autoplay: true, mute: true });
    const info = embed ? { streamUrl: null, embedUrl: embed, poster: detail?.backdrop || detail?.poster || null, kind: 'iframe' } : null;
    trailerCache.set(id, info);
    return info;
  } catch {
    trailerCache.set(id, null);
    return null;
  }
}

function openTrailerModal(infoOrUrl) {
  const info =
    typeof infoOrUrl === 'string'
      ? { embedUrl: infoOrUrl, streamUrl: null }
      : infoOrUrl;
  if (!info?.streamUrl && !info?.embedUrl) {
    showToast('Трейлер не найден');
    return;
  }
  const modal = document.querySelector('#trailerModal') || ensureTrailerModal();
  const f = modal.querySelector('#trailerFrame');
  // Modal: video with controls when we have stream
  if (info.streamUrl) {
    f.innerHTML = `<video class="trailer-modal-video" src="${esc(info.streamUrl)}" ${info.poster ? `poster="${esc(info.poster)}"` : ''} autoplay playsinline controls></video>`;
  } else {
    f.innerHTML = trailerMediaHtml({ ...info, streamUrl: null }, { preview: false });
  }
  modal.hidden = false;
  document.body.classList.add('trailer-open');
}

function bindHoverTrailers(root = document) {
  if (getState().preferences.hoverTrailers === false) return;
  if (getState().preferences.reduceMotion) return;
  root.querySelectorAll('.movie-card[data-hover-trailer="1"]').forEach((card) => {
    if (card.dataset.hoverBound) return;
    card.dataset.hoverBound = '1';
    let timer = null;
    let active = false;
    const layer = card.querySelector('.card-trailer-layer');
    const frame = card.querySelector('.card-trailer-frame');
    const id = card.dataset.title;

    const stop = () => {
      active = false;
      clearTimeout(timer);
      if (activeHoverCard === card) activeHoverCard = null;
      if (layer) {
        layer.hidden = true;
        layer.classList.remove('is-error', 'is-loading', 'is-playing');
      }
      // pause & drop media
      const vid = frame?.querySelector('video');
      if (vid) {
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {}
      }
      if (frame) frame.innerHTML = '';
    };

    const start = async () => {
      if (active || !id || window.matchMedia('(hover: none)').matches) return;
      if (activeHoverCard && activeHoverCard !== card) {
        activeHoverCard.dispatchEvent(new Event('mouseleave'));
      }
      active = true;
      activeHoverCard = card;
      if (layer) {
        layer.hidden = false;
        layer.classList.add('is-loading');
        layer.classList.remove('is-error', 'is-playing');
      }
      const info = await resolveTrailerInfo(id);
      if (!active || activeHoverCard !== card) return;
      // No trailer — keep poster cover, don't flash error overlay
      if (!info || (!info.streamUrl && !info.embedUrl) || !layer || !frame) {
        stop();
        return;
      }
      layer.classList.remove('is-loading');
      frame.innerHTML = trailerMediaHtml(info, { preview: true });
      const vid = frame.querySelector('video');
      if (vid) {
        vid.muted = true;
        const play = () => {
          const p = vid.play();
          if (p && p.then) p.then(() => layer.classList.add('is-playing')).catch(() => {});
        };
        if (vid.readyState >= 2) play();
        else vid.addEventListener('loadeddata', play, { once: true });
        vid.addEventListener('canplay', play, { once: true });
      } else {
        layer.classList.add('is-playing');
      }
    };

    card.addEventListener('mouseenter', () => {
      clearTimeout(timer);
      timer = setTimeout(start, 280);
    });
    card.addEventListener('mouseleave', stop);
    card.querySelector('[data-trailer-open]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();
      const info = await resolveTrailerInfo(id);
      if (info) openTrailerModal(info);
      else showToast('Трейлер не найден');
    });
  });
}

function updateCatalogCount(loaded, total, hasMore) {
  const el = document.querySelector('#catalogCount');
  if (!el) return;
  const offline = /офлайн|offline/i.test(el.textContent) ? ' · офлайн' : '';
  if (total) {
    const totalFmt = total >= 10000 ? '10 000+' : String(total).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    el.textContent = `Показано ${loaded} из ${totalFmt}${hasMore && total < 10000 ? '+' : ''}${offline}`;
  } else {
    el.textContent = `Показано ${loaded}${offline}`;
  }
}

async function loadMoreCatalog() {
  const s = infiniteCtrl;
  if (!s || s.loading || !s.hasMore) return;
  s.loading = true;
  const status = document.querySelector('#infiniteStatus');
  const end = document.querySelector('#infiniteEnd');
  if (status) status.hidden = false;
  if (end) end.hidden = true;

  try {
    const nextPage = s.page + 1;
    let page;
    const common = {
      type: s.type,
      genre: s.mood ? '' : s.genre,
      year: s.year,
      sort: s.sort,
      page: nextPage,
      limit: s.limit,
      country: s.country || '',
      age: s.age || '',
      duration: s.duration || '',
      mood: s.mood || '',
      rating: s.rating || '',
    };
    if (s.mode === 'search' && s.query) {
      page = await catalogAdapter.search(s.query, { page: nextPage, limit: s.limit });
    } else if (s.mode === 'new') {
      page = await catalogAdapter.top({ ...common, time: '30d' });
    } else {
      page = await catalogAdapter.top({ ...common, time: 'all' });
    }

    const items = asItems(page).filter((t) => t?.id && !s.seen.has(String(t.id)));
    items.forEach((t) => {
      s.seen.add(String(t.id));
      rememberTitle(t);
    });
    s.page = page.page || nextPage;
    s.hasMore = Boolean(page.hasMore);
    s.total = page.total || s.total;

    const grid = document.querySelector('#catalogGrid');
    if (grid && items.length) {
      const wrap = document.createElement('div');
      wrap.innerHTML = items.map((t) => poster(t)).join('');
      const nodes = [...wrap.children];
      nodes.forEach((n) => grid.appendChild(n));
      nodes.forEach((n) => bindCatalogCardEvents(n));
    }

    updateCatalogCount(s.seen.size, s.total, s.hasMore);

    if (!s.hasMore) {
      if (status) status.hidden = true;
      if (end) {
        end.hidden = false;
        end.textContent = `Это всё · ${s.total || s.seen.size} тайтлов`;
      }
      const footer = document.querySelector('#infiniteFooter');
      // keep footer visible so user sees "end"
      if (footer) footer.hidden = false;
      infiniteIO?.disconnect();
    }
  } catch (e) {
    if (status) {
      status.hidden = false;
      status.innerHTML = `Не удалось подгрузить. <button type="button" class="linkish" id="infiniteRetry">Повторить</button>`;
      document.querySelector('#infiniteRetry')?.addEventListener('click', () => {
        status.innerHTML = `<span class="infinite-spinner" aria-hidden="true"></span> Загружаем ещё…`;
        s.loading = false;
        loadMoreCatalog();
      });
      s.loading = false;
      return;
    }
  } finally {
    if (s.hasMore) {
      s.loading = false;
      if (status && !status.querySelector('#infiniteRetry')) status.hidden = true;
    } else {
      s.loading = false;
    }
  }
}

function setupInfiniteScroll() {
  teardownInfinite();
  const root = document.querySelector('#catalogRoot[data-infinite="1"]');
  const sentinel = document.querySelector('#infiniteSentinel');
  const grid = document.querySelector('#catalogGrid');
  if (!root || !sentinel || !grid) return;
  if (root.dataset.hasMore !== '1') {
    const end = document.querySelector('#infiniteEnd');
    const footer = document.querySelector('#infiniteFooter');
    if (footer) footer.hidden = false;
    if (end) {
      end.hidden = false;
      end.textContent = `Это всё · ${root.dataset.total || grid.children.length} тайтлов`;
    }
    return;
  }

  const seen = new Set();
  grid.querySelectorAll('[data-title]').forEach((el) => seen.add(String(el.dataset.title)));

  infiniteCtrl = {
    mode: root.dataset.mode || 'catalog',
    query: root.dataset.query || '',
    genre: root.dataset.genre || '',
    type: root.dataset.type || 'all',
    sort: root.dataset.sort || 'popular',
    year: root.dataset.year || '',
    country: root.dataset.country || '',
    age: root.dataset.age || '',
    duration: root.dataset.duration || '',
    mood: root.dataset.mood || '',
    rating: root.dataset.rating || '',
    page: Number(root.dataset.page) || 1,
    hasMore: root.dataset.hasMore === '1',
    total: Number(root.dataset.total) || 0,
    limit: Number(root.dataset.limit) || PAGE_SIZE,
    loading: false,
    seen,
  };

  infiniteIO = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMoreCatalog();
    },
    { root: null, rootMargin: '800px 0px', threshold: 0 }
  );
  infiniteIO.observe(sentinel);
}

async function render({ soft = false } = {}) {
  const token = ++routeToken;
  clearInterval(playerTimer);
  stopHeroCarousel();
  teardownInfinite();
  document.body.classList.add('is-loading');
  // Soft: keep chrome, swap only main — feels faster between pages
  if (soft && document.querySelector('#main') && document.querySelector('.topbar, .minimal-header')) {
    const main = document.querySelector('#main');
    main.innerHTML = loadingBlock(location.pathname === '/' ? 'Собираем подборки' : 'Загружаем', { inline: true });
  } else {
    app.innerHTML = shell(loadingBlock(location.pathname === '/' ? 'Открываем кинозал' : 'Загружаем'));
    bindMinimal();
  }
  let html;
  try {
    html = await route();
  } catch (e) {
    html = shell(empty('Ошибка', e.message || 'Что-то пошло не так', 'На главную', '/'));
  }
  if (token !== routeToken) return;
  app.innerHTML = html;
  bind();
  bindExtras();
  setupInfiniteScroll();
  bindHoverTrailers(document);
  document.body.classList.remove('is-loading');
  applyPageMeta();
  bindPosterFallbacks(document);
  destroyTvHls();
  if (location.pathname === '/') {
    initHeroCarousel();
    loadHomeTvRails();
  }
  if (location.pathname.startsWith('/tv/watch/')) initTvPlayer();
  document.querySelector('#tvSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const qs = new URLSearchParams();
    const qq = String(fd.get('q') || '').trim();
    const g = fd.get('genre');
    const ql = fd.get('quality');
    if (qq) qs.set('q', qq);
    if (g) qs.set('genre', String(g));
    if (ql) qs.set('quality', String(ql));
    go(`/tv${qs.toString() ? `?${qs}` : ''}`);
  });
  if (location.pathname.startsWith('/admin')) {
    bindAdmin(showToast, go);
    // Ensure no leftover modal lock
    document.body.classList.remove('adm-modal-open');
  }
  document.querySelectorAll('[data-dismiss-banner]').forEach((b) =>
    b.addEventListener('click', () => {
      document.querySelectorAll('.site-banner-announce').forEach((el) => el.remove());
      try {
        sessionStorage.setItem('kupu:banner-dismiss', __siteFlags?.announcement || '1');
      } catch {}
    })
  );
  // Maintenance gate for guests / regular users
  if (document.body.classList.contains('is-maintenance') && !location.pathname.startsWith('/admin') && location.pathname !== '/login') {
    const msg = __siteFlags?.maintenanceMessage || 'Сайт на обслуживании.';
    if (!document.querySelector('.maintenance-screen')) {
      const main = document.querySelector('#main');
      if (main) {
        main.innerHTML = `<div class="maintenance-screen"><div class="empty-state"><h2>Техработы</h2><p>${esc(msg)}</p>${
          getState().user ? '' : '<button class="button button-secondary" data-go="/login">Вход для админа</button>'
        }<button class="button button-ghost" data-go="/">Обновить</button></div></div>`;
        bindMinimal();
      }
    }
  }
  if (location.pathname === '/verify-email') consumeToken('verify');
  if (location.pathname === '/auth/magic') consumeToken('consume-magic');
  if (location.pathname.startsWith('/watch/')) initPlayer();
  analytics.track('page_view', { path: location.pathname });
}

function bindMinimal() {
  document.querySelectorAll('[data-link]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (!e.metaKey && !e.ctrlKey && a.getAttribute('href')?.startsWith('/')) {
        e.preventDefault();
        go(a.getAttribute('href'));
      }
    })
  );
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
}

function bind() {
  bindMinimal();
  document.querySelector('[data-export-library]')?.addEventListener('click', () => {
    const s = getState();
    const data = { version: 1, exportedAt: new Date().toISOString(), library: s.library, history: s.history, progress: s.progress, preferences: s.preferences };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'kupuland-library.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Резервная копия готова');
  });
  document.querySelector('#importLibrary')?.addEventListener('change', async (event) => {
    try {
      const file = event.target.files?.[0];
      if (!file || file.size > 5_000_000) throw new Error('Выберите файл библиотеки до 5 МБ');
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.library) || !Array.isArray(data.history)) throw new Error('Это не резервная копия KupuLand');
      const current = getState();
      const merged = new Map(current.library.map((item) => [String(item.id), item]));
      for (const item of data.library) if (item?.id && typeof item.title === 'string') merged.set(String(item.id), item);
      setState({ library: [...merged.values()].slice(0, 500), history: data.history.filter((h) => h?.id).slice(0, 200), progress: data.progress && typeof data.progress === 'object' ? data.progress : current.progress });
      showToast('Библиотека восстановлена');
    } catch (error) { showToast(error.message || 'Не удалось прочитать библиотеку'); }
  });
  document.querySelectorAll('[data-title]').forEach((c) =>
    c.addEventListener('click', (e) => {
      if (!e.target.closest('button')) {
        const t = getTitle(c.dataset.title);
        go(`/${t?.type || 'movie'}/${c.dataset.title}`);
      }
    })
  );
  document.querySelectorAll('[data-watch]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = b.dataset.watchQ || '';
      go(`/watch/${b.dataset.watch}${q}`);
    })
  );
  document.querySelector('#seasonSelect')?.addEventListener('change', (e) => {
    const sel = e.target;
    const id = sel.dataset.titleId;
    const s = sel.value;
    // re-render episodes client-side without full navigation
    const section = document.querySelector(`[data-series="${id}"]`);
    const t = getTitle(id);
    if (!section || !t) return;
    const seasons = t.seasons || [{ number: 1, episodesCount: 8 }];
    const current = seasons.find((x) => String(x.number) === String(s)) || seasons[0];
    const count = Math.min(40, current.episodesCount || 8);
    const pr = getState().progress[id];
    const list = document.querySelector('#episodeList');
    if (!list) return;
    list.innerHTML = Array.from({ length: count }, (_, i) => {
      const n = i + 1;
      const seen = pr?.episode === n && Number(pr?.season) === Number(s);
      return `<button type="button" class="episode-row ${seen ? 'is-current' : ''}" data-watch="${id}" data-watch-q="?s=${s}&e=${n}">
        <span>${String(n).padStart(2, '0')}</span>
        <div><h3>Серия ${n}</h3><p>${seen ? 'Продолжить' : `Сезон ${s}`}</p></div>
        ${icon('play')}
      </button>`;
    }).join('');
    list.querySelectorAll('[data-watch]').forEach((b) =>
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        go(`/watch/${b.dataset.watch}${b.dataset.watchQ || ''}`);
      })
    );
  });
  // Trailer modal
  const closeTrailer = () => {
    const modal = document.querySelector('#trailerModal');
    if (!modal) return;
    modal.hidden = true;
    modal.querySelector('#trailerFrame').innerHTML = '';
    document.body.classList.remove('trailer-open');
  };
  window.__kupuCloseTrailer = closeTrailer;
  document.querySelectorAll('[data-trailer]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      openTrailerModal({ embedUrl: b.dataset.trailer, streamUrl: null });
    })
  );
  document.querySelectorAll('[data-trailer-close]').forEach((b) => b.addEventListener('click', closeTrailer));
  document.querySelectorAll('[data-favorite]').forEach((b) => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = getTitle(b.dataset.favorite) || { id: b.dataset.favorite, title: 'Тайтл' };
      const on = toggleLibrary(t);
      showToast(on ? 'В «Смотреть позже»' : 'Убрано из списка');
      b.classList.toggle('is-favorite', on);
      b.setAttribute('aria-label', on ? 'Убрать из «Смотреть позже»' : 'Смотреть позже');
    });
  });
  document.querySelectorAll('[data-share]').forEach((b) =>
    b.addEventListener('click', async () => {
      const url = location.href;
      if (navigator.share) await navigator.share({ title: document.title, url });
      else {
        await navigator.clipboard.writeText(url);
        showToast('Ссылка скопирована');
      }
    })
  );
  document.querySelectorAll('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      const q = new URLSearchParams(location.search);
      const key = b.dataset.filter;
      if (b.dataset.value === '') q.delete(key);
      else q.set(key, b.dataset.value);
      // genre vs mood are mutually exclusive for cleaner results
      if (key === 'genre' && b.dataset.value) q.delete('mood');
      if (key === 'mood' && b.dataset.value) q.delete('genre');
      const qs = q.toString();
      history.pushState({}, '', qs ? `${location.pathname}?${qs}` : location.pathname);
      render();
    })
  );
  document.querySelectorAll('[data-search-query]').forEach((b) =>
    b.addEventListener('click', () => {
      const q = new URLSearchParams();
      q.set('q', b.dataset.searchQuery);
      history.pushState({}, '', `/search?${q}`);
      render();
    })
  );
  const cs = document.querySelector('#catalogSearch');
  if (cs)
    cs.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        addRecent(cs.value);
        const q = new URLSearchParams(location.search);
        q.set('q', cs.value);
        const base = location.pathname === '/search' || q.get('q') ? '/search' : location.pathname;
        history.pushState({}, '', `${base}?${q}`);
        render();
      }
    });
  const ss = document.querySelector('#sortSelect');
  if (ss)
    ss.addEventListener('change', () => {
      const q = new URLSearchParams(location.search);
      q.set('sort', ss.value);
      history.pushState({}, '', `${location.pathname}?${q}`);
      render();
    });
  const setFiltersOpen = (open) => {
    filtersOpen = Boolean(open);
    const f = document.querySelector('#filters');
    const bd = document.querySelector('#filtersBackdrop');
    const btn = document.querySelector('#filterToggle');
    f?.classList.toggle('is-open', filtersOpen);
    if (bd) {
      bd.hidden = !filtersOpen;
      bd.classList.toggle('is-open', filtersOpen);
    }
    if (btn) {
      btn.setAttribute('aria-expanded', filtersOpen ? 'true' : 'false');
      btn.classList.toggle('is-active', filtersOpen);
    }
    document.body.classList.toggle('filters-open', filtersOpen);
  };
  document.querySelector('#filterToggle')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setFiltersOpen(!filtersOpen);
  });
  document.querySelector('#filtersClose')?.addEventListener('click', () => setFiltersOpen(false));
  document.querySelector('#filtersBackdrop')?.addEventListener('click', () => setFiltersOpen(false));
  document.querySelector('#filtersApply')?.addEventListener('click', () => {
    setFiltersOpen(false);
    const main = document.querySelector('#catalogGrid') || document.querySelector('.catalog-main');
    main?.scrollIntoView?.({ behavior: getState().preferences?.reduceMotion ? 'auto' : 'smooth', block: 'start' });
  });
  document.querySelector('#tvFav')?.addEventListener('click', (e) => {
    const root = document.querySelector('.tv-watch-page');
    const id = root?.dataset?.tvId;
    if (!id) return;
    const on = toggleTvFav(id);
    e.currentTarget.classList.toggle('is-active', on);
    e.currentTarget.setAttribute('aria-pressed', on ? 'true' : 'false');
    e.currentTarget.setAttribute('aria-label', on ? 'Убрать из избранного' : 'В избранное');
    e.currentTarget.textContent = on ? '★ В избранном' : '☆ Избранное';
    showToast(on ? 'В избранном' : 'Убрано из избранного');
  });
  // Touch-friendly trailer controls (not only hover)
  document.querySelectorAll('[data-trailer-open]').forEach((btn) => {
    if (btn.dataset.trailerBound) return;
    btn.dataset.trailerBound = '1';
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();
      const id = btn.dataset.trailerOpen;
      const info = await resolveTrailerInfo(id);
      if (info) openTrailerModal(info);
      else showToast('Трейлер не найден');
    });
  });
  // Platform-aware search shortcut label
  document.querySelectorAll('[data-kbd-search]').forEach((el) => {
    el.textContent = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '') ? '⌘K' : 'Ctrl+K';
  });
  document.querySelector('#logout')?.addEventListener('click', async () => {
    await logout();
    go('/');
  });
  document.querySelector('#logoutAll')?.addEventListener('click', async () => {
    await authAction('logout-all');
    setState({ user: null });
    go('/');
  });
  document.querySelectorAll('[data-profile]').forEach((b) =>
    b.addEventListener('click', () => {
      setState({ activeProfile: b.dataset.profile });
      showToast('Профиль выбран');
      render();
    })
  );
  document.querySelector('#addProfile')?.addEventListener('click', () => {
    const s = getState();
    if (s.profiles.length >= 5) return showToast('Можно создать до пяти профилей');
    const name = prompt('Имя профиля');
    if (name) {
      setState({
        profiles: [...s.profiles, { id: crypto.randomUUID(), name: name.slice(0, 20), avatar: name[0].toUpperCase(), isKid: false }],
      });
      render();
    }
  });
  document.querySelector('#playerFs')?.addEventListener('click', () => {
    const screen = document.querySelector('.player-screen');
    if (!screen) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else screen.requestFullscreen?.();
  });
  document.querySelector('#playerBack')?.addEventListener('click', () => goBack());
  document.querySelector('#playerBackLink')?.addEventListener('click', () => goBack());
  document.querySelector('#goBackBtn')?.addEventListener('click', () => goBack());
  // keyboard enter on cards
  document.querySelectorAll('[data-title]').forEach((c) =>
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        c.click();
      }
    })
  );
  bindAuth();
  bindSettings();
}

function clearFieldErrors(form) {
  form?.querySelectorAll('.field-error').forEach((el) => {
    el.hidden = true;
    el.textContent = '';
  });
  form?.querySelectorAll('.field.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
}
function setFieldError(name, message) {
  const err = document.querySelector(`#err-${name}`);
  const input = document.querySelector(`[name="${name}"]`);
  const field = input?.closest('.field');
  if (err) {
    err.hidden = !message;
    err.textContent = message || '';
  }
  field?.classList.toggle('is-invalid', Boolean(message));
  if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
}
function validateAuthForm(form, mode) {
  clearFieldErrors(form);
  let ok = true;
  const email = String(form.email?.value || '').trim();
  if (!email) {
    setFieldError('email', 'Укажите электронную почту');
    ok = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFieldError('email', 'Некорректный адрес почты');
    ok = false;
  }
  if (mode === 'register') {
    if (!String(form.name?.value || '').trim()) {
      setFieldError('name', 'Укажите имя');
      ok = false;
    }
  }
  if (mode !== 'forgot' && form.password) {
    const pass = String(form.password.value || '');
    if (!pass) {
      setFieldError('password', 'Введите пароль');
      ok = false;
    } else if ((mode === 'register' || mode === 'reset') && pass.length < 8) {
      setFieldError('password', 'Минимум 8 символов');
      ok = false;
    }
  }
  if (mode === 'register' && form.terms && !form.terms.checked) {
    showMessage('Примите условия и политику конфиденциальности.', true);
    ok = false;
  }
  return ok;
}
function bindAuth() {
  const form = document.querySelector('#authForm');
  if (!form) return;
  const showBtn = document.querySelector('#showPassword');
  showBtn?.addEventListener('click', () => {
    const input = form.password;
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    showBtn.textContent = show ? 'Скрыть' : 'Показать';
    showBtn.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
    showBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = form.dataset.mode;
    if (!validateAuthForm(form, mode)) return;
    const fd = Object.fromEntries(new FormData(form));
    const action = { login: 'login', register: 'register', forgot: 'forgot', reset: 'reset' }[mode];
    if (mode === 'reset') fd.token = new URLSearchParams(location.search).get('token');
    await submitAuth(action, fd, mode);
  });
  let magicCooldown = 0;
  let magicTimer = null;
  document.querySelector('#magic')?.addEventListener('click', async () => {
    if (magicCooldown > 0) return;
    const email = String(form.email?.value || '').trim();
    if (!email) {
      setFieldError('email', 'Укажите почту для ссылки');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError('email', 'Некорректный адрес почты');
      return;
    }
    await submitAuth('magic', { email }, 'magic');
    const hint = document.querySelector('#magicHint');
    if (hint) {
      hint.hidden = false;
      hint.textContent = `Если аккаунт с этой почтой есть, мы отправили ссылку. Обычно действует около 15 минут. Проверьте «Входящие» и «Спам».`;
    }
    magicCooldown = 60;
    const btn = document.querySelector('#magic');
    const tick = () => {
      if (!btn) return;
      if (magicCooldown <= 0) {
        btn.disabled = false;
        btn.textContent = 'Войти по ссылке из почты';
        clearInterval(magicTimer);
        return;
      }
      btn.disabled = true;
      btn.textContent = `Отправить снова через ${magicCooldown} с`;
      magicCooldown -= 1;
    };
    tick();
    magicTimer = setInterval(tick, 1000);
  });
}
async function submitAuth(action, data, mode) {
  const button = document.querySelector('.auth-submit');
  if (button) {
    button.disabled = true;
    button.dataset.label = button.textContent;
    button.textContent = 'Отправляем…';
  }
  try {
    const result = await authAction(action, data);
    if (result.devUrl) showMessage(`Служебная ссылка (dev): <a href="${result.devUrl}">${result.devUrl}</a>`);
    else if (mode === 'magic' || mode === 'forgot') {
      showMessage(result.message || 'Если такой адрес есть, мы отправили письмо. Ссылка обычно действует около 15 минут.');
    } else showMessage(result.message || 'Готово.');
    if (mode === 'login') go('/');
    if (mode === 'register') showMessage(result.message || 'Аккаунт создан. Проверьте почту, если нужно подтверждение.');
    if (mode === 'reset') setTimeout(() => go('/login'), 1200);
  } catch (e) {
    const msg = e.message || 'Не удалось выполнить запрос';
    // Avoid account enumeration phrasing for login
    if (mode === 'login') {
      setFieldError('password', '');
      showMessage('Неверная почта или пароль. Проверьте данные и попробуйте снова.', true);
    } else if (mode === 'register' && /email|почт|exists|занят/i.test(msg)) {
      setFieldError('email', 'Не удалось создать аккаунт с этой почтой. Попробуйте войти или другую почту.');
      showMessage('Не удалось зарегистрироваться. Если аккаунт уже есть — войдите.', true);
    } else {
      showMessage(msg, true);
    }
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = button.dataset.label || button.textContent;
    }
  }
}
function showMessage(message, error = false) {
  const el = document.querySelector('#authMessage');
  if (!el) return;
  el.hidden = false;
  el.classList.toggle('is-error', error);
  el.classList.toggle('is-success', !error);
  el.innerHTML = message;
}
async function consumeToken(action) {
  const token = new URLSearchParams(location.search).get('token');
  const el = document.querySelector('#tokenStatus');
  try {
    await authAction(action, { token });
    el.textContent = 'Готово. Перенаправляем…';
    setTimeout(() => go('/'), 800);
  } catch (e) {
    el.textContent = e.message;
    el.classList.add('error-text');
  }
}
function bindSettings() {
  document.querySelectorAll('button[data-pref]').forEach((btn) =>
    btn.addEventListener('click', () => {
      updatePreferences({ [btn.dataset.pref]: btn.dataset.value });
      showToast('Сохранено');
      render();
    })
  );
  document.querySelector('#reduceMotion')?.addEventListener('change', (e) => {
    updatePreferences({ reduceMotion: e.target.checked });
    showToast('Сохранено');
  });
  document.querySelector('#autoplay')?.addEventListener('change', (e) => updatePreferences({ autoplay: e.target.checked }));
  document.querySelector('#trailersFirst')?.addEventListener('change', (e) => updatePreferences({ trailersFirst: e.target.checked }));
  document.querySelector('#hoverTrailers')?.addEventListener('change', (e) => updatePreferences({ hoverTrailers: e.target.checked }));
  document.querySelector('#savePlayback')?.addEventListener('click', () => {
    updatePreferences({
      autoplay: document.querySelector('#autoplay')?.checked ?? true,
      trailersFirst: document.querySelector('#trailersFirst')?.checked ?? false,
      hoverTrailers: document.querySelector('#hoverTrailers')?.checked ?? true,
      defaultPlayer: document.querySelector('#defaultPlayer')?.value || 'auto',
      playerChrome: document.querySelector('#playerChrome')?.value || 'auto',
    });
    localStorage.setItem('kupu:player-default', getState().preferences.defaultPlayer || 'auto');
    localStorage.removeItem('kupu:player');
    showToast('Настройки просмотра сохранены');
  });
  document.querySelector('#saveAccount')?.addEventListener('click', () => showToast('Имя сохранено локально'));
}

function ensureTrailerModal() {
  let modal = document.querySelector('#trailerModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'trailerModal';
  modal.className = 'trailer-modal';
  modal.hidden = true;
  modal.innerHTML = `<div class="trailer-scrim" data-trailer-close></div><div class="trailer-panel" role="dialog" aria-label="Трейлер"><button type="button" class="trailer-close" data-trailer-close aria-label="Закрыть">×</button><div class="trailer-frame" id="trailerFrame"></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-trailer-close]').forEach((b) =>
    b.addEventListener('click', () => {
      modal.hidden = true;
      modal.querySelector('#trailerFrame').innerHTML = '';
      document.body.classList.remove('trailer-open');
    })
  );
  return modal;
}

function initPlayer() {
  const root = document.querySelector('[data-player]');
  if (!root) return;
  const frame = document.querySelector('#playerFrame');
  const loading = document.querySelector('#playerLoading');
  const season = Number(root.dataset.season) || 1;
  const episode = Number(root.dataset.episode) || 1;
  const meta = {
    season,
    episode,
    title: root.dataset.titleName || '',
    poster: root.dataset.poster || '',
    type: root.dataset.titleType || 'movie',
  };
  // Toolbar sits above the video — no overlay chrome to show/hide over iframe

  // An iframe load is not proof of playback; don't interrupt a slow source automatically.
  let sourceIndex = 0;
  let settled = false;
  let fallbackTimer = null;
  const chips = [...document.querySelectorAll('.source-chip[data-embed]')];
  window.__kupuSources = chips;

  const setLoading = (label) => {
    if (!loading) return;
    loading.hidden = false;
    const t = document.querySelector('#playerLoadingText');
    if (t) t.textContent = label;
  };

  const switchTo = (i, reason) => {
    if (i < 0 || i >= chips.length) return;
    sourceIndex = i;
    const chip = chips[i];
    chips.forEach((c) => { c.classList.remove('is-active'); c.setAttribute('aria-pressed', 'false'); });
    chip.classList.add('is-active');
    chip.setAttribute('aria-pressed', 'true');
    const detail = document.querySelector('#sourceDetail');
    if (detail) detail.textContent = chip.dataset.sourceDescription || '';
    if (frame) {
      setLoading(`Подключаем ${chip.dataset.sourceLabel || 'источник'}…`);
      frame.style.opacity = '0.35';
      frame.title = `${root.dataset.titleName} — ${chip.dataset.sourceLabel}`;
      frame.src = chip.dataset.embed;
    }
    if (chip.dataset.sourceId) playerSourcesAdapter.remember(chip.dataset.sourceId);
    const st = document.querySelector('#sourceStatus');
    if (st && reason) st.textContent = reason;
    settled = false;
    scheduleFallback();
  };

  const scheduleFallback = () => {
    clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(() => {
      if (settled || !root.isConnected) return;
      const st = document.querySelector('#sourceStatus');
      if (st) st.textContent = 'Долго загружается — попробуйте другой плеер';
      if (loading) loading.hidden = true;
      if (frame) frame.style.opacity = '1';
    }, 8000);
  };

  if (frame) {
    frame.addEventListener('load', () => {
      // Cross-origin document load only; no playback/quality claim.
      setTimeout(() => {
        if (!root.isConnected) return;
        settled = true;
        frame.style.opacity = '1';
        if (loading) loading.hidden = true;
        clearTimeout(fallbackTimer);
      }, 1200);
    });
    scheduleFallback();
    setTimeout(() => {
      if (!root.isConnected) return;
      if (loading) loading.hidden = true;
      if (frame) frame.style.opacity = '1';
    }, 3500);
  }

  // Manual source switch clears fallback chain index
  window.__kupuSwitchSource = (b) => {
    const i = chips.indexOf(b);
    if (i >= 0) switchTo(i, `Выбран ${b.dataset.sourceLabel} · 1–9 переключить`);
    else if (b?.dataset?.embed && frame) {
      frame.src = b.dataset.embed;
    }
  };
  chips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      window.__kupuSwitchSource(chip);
    });
  });
  document.querySelector('#nextSource')?.addEventListener('click', () => {
    if (chips.length) window.__kupuSwitchSource(chips[(sourceIndex + 1) % chips.length]);
  });
  document.querySelector('#refreshSources')?.addEventListener('click', () => render());
  document.querySelector('.player-sources')?.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const index = chips.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? chips.length - 1 : (index + (event.key === 'ArrowLeft' ? -1 : 1) + chips.length) % chips.length;
    chips[next]?.focus();
  });

  const playerId = String(root.dataset.player || '');
  const stored = getState().progress[playerId];
  let pos = Math.max(Number(root.dataset.position) || 0, stored?.positionSec || 0);
  const duration = Number(root.dataset.duration) || stored?.durationSec || 2700;
  // Seed immediately so continue-watching appears even if user leaves early
  saveProgress(playerId, Math.max(pos, 20), duration, { ...meta, forcePosition: true, forceHistory: true });

  const flush = (force = false) => {
    if (!playerId) return;
    saveProgress(playerId, pos, duration, force ? { ...meta, forcePosition: true } : meta);
  };

  if (playerTimer) clearInterval(playerTimer);
  playerTimer = setInterval(() => {
    // Only advance while tab is visible (user is likely still watching)
    if (document.visibilityState === 'hidden') {
      flush(true);
      return;
    }
    pos = Math.min(duration, pos + 5);
    flush(true);
  }, 5000);

  const onHide = () => flush(true);
  addEventListener('pagehide', onHide);
  addEventListener('beforeunload', onHide);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
  });
  // SPA navigations away from player
  const obs = new MutationObserver(() => {
    if (!document.contains(root)) {
      flush(true);
      clearInterval(playerTimer);
      playerTimer = null;
      clearTimeout(fallbackTimer);
      removeEventListener('pagehide', onHide);
      removeEventListener('beforeunload', onHide);
      obs.disconnect();
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
}

/* —— Global search: Ctrl+K / ⌘K —— */
const cmdk = document.querySelector('#cmdk');
const cmdkInput = document.querySelector('#cmdkInput');
const cmdkResults = document.querySelector('#cmdkResults');
let cmdkIndex = 0;
let cmdkItems = [];
let cmdkDebounce = null;
let cmdkAbort = null;
let cmdkLoading = false;
let cmdkLastFocus = null;

function openCmdk(prefill = '') {
  if (!cmdk) return;
  cmdkLastFocus = document.activeElement;
  cmdk.hidden = false;
  cmdk.classList.add('is-open');
  document.body.classList.add('cmdk-open');
  if (cmdkInput) {
    cmdkInput.value = prefill;
    cmdkInput.setAttribute('aria-expanded', 'true');
  }
  cmdkIndex = 0;
  renderCmdk(prefill);
  setTimeout(() => cmdkInput?.focus(), 10);
}
function closeCmdk() {
  if (!cmdk) return;
  cmdk.hidden = true;
  cmdk.classList.remove('is-open');
  document.body.classList.remove('cmdk-open');
  cmdkInput?.setAttribute('aria-expanded', 'false');
  cmdkInput?.blur();
  if (cmdkAbort) {
    try {
      cmdkAbort.abort();
    } catch {}
    cmdkAbort = null;
  }
  clearTimeout(cmdkDebounce);
  if (cmdkLastFocus && typeof cmdkLastFocus.focus === 'function') {
    try {
      cmdkLastFocus.focus();
    } catch {}
  }
  cmdkLastFocus = null;
}
function cmdkBaseCommands(query = '') {
  const q = query.toLowerCase();
  const commands = [
    { type: 'cmd', label: 'Каталог', path: '/catalog', hint: 'раздел' },
    { type: 'cmd', label: 'Топ', path: '/top', hint: 'раздел' },
    { type: 'cmd', label: 'ТВ · каналы', path: '/tv', hint: 'раздел' },
    { type: 'cmd', label: 'ТВ · 4K', path: '/tv?genre=uhd', hint: 'раздел' },
    { type: 'cmd', label: 'ТВ · избранное', path: '/tv?genre=favorites', hint: 'раздел' },
    { type: 'cmd', label: 'Новинки', path: '/new', hint: 'раздел' },
    { type: 'cmd', label: 'Мой список', path: '/watchlist', hint: 'раздел' },
    { type: 'cmd', label: 'Настройки', path: '/settings/appearance', hint: 'раздел' },
    ...KP_GENRES.slice(0, 8).map((g) => ({
      type: 'genre',
      label: `Жанр: ${g[0].toUpperCase() + g.slice(1)}`,
      path: `/catalog?genre=${encodeURIComponent(g)}`,
      hint: 'жанр',
    })),
    ...(isAdminClient(getState().user)
      ? [
          { type: 'cmd', label: 'Админ-панель', path: '/admin', hint: 'admin' },
          { type: 'cmd', label: 'Админ · пользователи', path: '/admin/users', hint: 'admin' },
        ]
      : []),
    { type: 'cmd', label: 'Случайный фильм', path: null, action: 'random', hint: 'действие' },
  ];
  return commands.filter((c) => !q || c.label.toLowerCase().includes(q));
}
function renderCmdk(q) {
  const query = (q || '').trim();
  const commands = cmdkBaseCommands(query);
  const recent =
    !query
      ? getState()
          .recentSearches.slice(0, 6)
          .map((r) => ({ type: 'recent', label: r, path: `/search?q=${encodeURIComponent(r)}`, hint: 'недавний запрос' }))
      : [];

  cmdkItems = [];
  if (!query) {
    if (recent.length) cmdkItems.push(...recent);
    cmdkItems.push(...commands.slice(0, 10));
    cmdkLoading = false;
    paintCmdk();
    return;
  }

  cmdkItems = [
    { type: 'search', label: `Искать «${query}»`, path: `/search?q=${encodeURIComponent(query)}`, hint: 'поиск', query },
    ...commands.slice(0, 6),
  ];
  if (query.length < 2) {
    cmdkLoading = false;
    paintCmdk();
    return;
  }

  cmdkLoading = true;
  paintCmdk();
  clearTimeout(cmdkDebounce);
  cmdkDebounce = setTimeout(() => liveCmdkSearch(query, commands), 280);
}
async function liveCmdkSearch(query, commands) {
  if (cmdkAbort) {
    try {
      cmdkAbort.abort();
    } catch {}
  }
  cmdkAbort = new AbortController();
  const signal = cmdkAbort.signal;
  try {
    const [res, tvPack] = await Promise.all([
      catalogAdapter.search(query, { page: 1, limit: 10 }),
      fetchTvList({ q: query, limit: 6 }).catch(() => ({ channels: [] })),
    ]);
    if (signal.aborted || cmdkInput?.value.trim() !== query) return;
    const list = asItems(res);
    const hits = list.slice(0, 8).map((t) => {
      const bits = [t.type === 'series' ? 'сериал' : 'фильм', t.year, t.rating ? `★ ${t.rating}` : ''].filter(Boolean);
      return {
        type: 'title',
        label: t.title,
        path: `/${t.type}/${t.id}`,
        hint: bits.join(' · '),
        title: t,
      };
    });
    const people = [];
    for (const t of list) {
      for (const name of t.cast || []) {
        if (String(name).toLowerCase().includes(query.toLowerCase()) && !people.find((p) => p.label === name)) {
          people.push({
            type: 'person',
            label: name,
            path: `/search?q=${encodeURIComponent(name)}`,
            hint: 'актёр',
          });
        }
        if (people.length >= 3) break;
      }
      if (people.length >= 3) break;
    }
    const tvHits = dedupeTvChannels(tvPack.channels || [])
      .slice(0, 5)
      .map((c) => ({
        type: 'tv',
        label: c.name,
        path: `/tv/watch/${c.id}`,
        hint: ['ТВ', normalizeTvQuality(c.quality), c.country].filter(Boolean).join(' · '),
      }));
    cmdkItems = [
      { type: 'search', label: `Искать «${query}»`, path: `/search?q=${encodeURIComponent(query)}`, hint: 'поиск', query },
      ...hits,
      ...people,
      ...tvHits,
      ...commands.filter((c) => c.label.toLowerCase().includes(query.toLowerCase())).slice(0, 4),
    ];
    if (cmdkItems.length === 1) {
      cmdkItems.push({ type: 'empty', label: 'Ничего не нашли', path: null, hint: 'измените запрос' });
    }
    cmdkLoading = false;
    cmdkIndex = 0;
    paintCmdk();
  } catch (e) {
    if (signal.aborted) return;
    cmdkLoading = false;
    cmdkItems = [
      { type: 'search', label: `Искать «${query}»`, path: `/search?q=${encodeURIComponent(query)}`, hint: 'поиск', query },
      { type: 'error', label: 'Ошибка поиска', path: null, hint: e.message || 'попробуйте ещё раз' },
      ...commands.slice(0, 4),
    ];
    paintCmdk();
  }
}
function paintCmdk() {
  if (!cmdkResults) return;
  if (cmdkLoading && !cmdkItems.length) {
    cmdkResults.innerHTML = `<div class="cmdk-empty" role="status">Ищем…</div>`;
    return;
  }
  if (!cmdkItems.length) {
    cmdkResults.innerHTML = `<div class="cmdk-empty">Введите название фильма, сериала, жанра или канала</div>`;
    return;
  }
  const loadingRow = cmdkLoading
    ? `<div class="cmdk-loading" role="status">Ищем…</div>`
    : '';
  cmdkResults.innerHTML =
    loadingRow +
    cmdkItems
      .map((item, i) => {
        const disabled = item.type === 'empty' || item.type === 'error' ? ' disabled' : '';
        return `<button type="button" role="option" class="cmdk-item ${i === cmdkIndex ? 'is-active' : ''}" id="cmdk-opt-${i}" data-cmdk-i="${i}" aria-selected="${i === cmdkIndex ? 'true' : 'false'}"${disabled}><span>${esc(item.label)}</span><small>${esc(item.hint || '')}</small></button>`;
      })
      .join('');
  cmdkResults.setAttribute('role', 'listbox');
  cmdkResults.querySelectorAll('[data-cmdk-i]').forEach((el) =>
    el.addEventListener('click', () => runCmdk(Number(el.dataset.cmdkI)))
  );
  const active = cmdkResults.querySelector('.cmdk-item.is-active');
  active?.scrollIntoView?.({ block: 'nearest' });
}
async function runCmdk(i) {
  const item = cmdkItems[i];
  if (!item || item.type === 'empty' || item.type === 'error') return;
  closeCmdk();
  if (item.action === 'random') {
    await goRandom();
    return;
  }
  if (item.query) addRecent(item.query);
  if (item.type === 'title' && item.title) rememberTitle(item.title);
  if (item.type === 'recent') addRecent(item.label);
  if (item.path) go(item.path);
}
async function goRandom() {
  try {
    showToast('Ищем случайный…');
    const list = asItems(await catalogAdapter.top({ time: 'all', sort: 'popular', limit: 50 }));
    rememberTitles(list);
    const t = list[Math.floor(Math.random() * list.length)] || titles[Math.floor(Math.random() * titles.length)];
    if (t) go(`/${t.type}/${t.id}`);
  } catch {
    const t = titles[Math.floor(Math.random() * titles.length)];
    go(`/${t.type}/${t.id}`);
  }
}

function bindExtras() {
  document.querySelector('#openCmdk')?.addEventListener('click', () => openCmdk());
  document.querySelectorAll('[data-cmdk-close]').forEach((el) => el.addEventListener('click', closeCmdk));
  document.querySelector('#randomTitle')?.addEventListener('click', () => goRandom());
  document.querySelector('#goBackBtn')?.addEventListener('click', () => goBack());
  document.querySelector('#overviewMore')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const p = document.querySelector('#overviewText');
    if (!p) return;
    p.textContent = btn.dataset.full || p.textContent;
    btn.remove();
  });
}

cmdkInput?.addEventListener('input', () => {
  cmdkIndex = 0;
  renderCmdk(cmdkInput.value);
});
cmdkInput?.setAttribute('role', 'combobox');
cmdkInput?.setAttribute('aria-autocomplete', 'list');
cmdkInput?.setAttribute('aria-controls', 'cmdkResults');
cmdkInput?.setAttribute('aria-expanded', 'false');
cmdkInput?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdkIndex = Math.min(cmdkItems.length - 1, cmdkIndex + 1);
    paintCmdk();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdkIndex = Math.max(0, cmdkIndex - 1);
    paintCmdk();
  } else if (e.key === 'Home') {
    e.preventDefault();
    cmdkIndex = 0;
    paintCmdk();
  } else if (e.key === 'End') {
    e.preventDefault();
    cmdkIndex = Math.max(0, cmdkItems.length - 1);
    paintCmdk();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runCmdk(cmdkIndex);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeCmdk();
  }
});

addEventListener('popstate', () => {
  navDepth = Math.max(0, navDepth - 1);
  sessionStorage.setItem('kupu:depth', String(navDepth));
  render();
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target?.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || e.target?.isContentEditable;
  const inCmdk = cmdk && !cmdk.hidden;

  // Always handle Esc — even while typing in search (except leave input first if focused in page search)
  if (e.key === 'Escape') {
    e.preventDefault();
    if (document.body.classList.contains('trailer-open')) {
      window.__kupuCloseTrailer?.();
      return;
    }
    if (inCmdk) {
      closeCmdk();
      return;
    }
    if (typing && e.target?.id === 'catalogSearch') {
      e.target.blur();
      e.target.value = '';
      return;
    }
    goBack();
    return;
  }

  // Global search: Ctrl+K / ⌘K (also legacy Ctrl+F for power users)
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    openCmdk();
    return;
  }

  if (typing || inCmdk) return;

  if (e.key === '/') {
    e.preventDefault();
    openCmdk();
  }
  if (e.key === 'r' || e.key === 'R') goRandom();
  if ((e.key === 'f' || e.key === 'F') && location.pathname.startsWith('/watch/')) {
    document.querySelector('#playerFs')?.click();
  }
  // Player sources 1-9
  if (location.pathname.startsWith('/watch/') && e.key >= '1' && e.key <= '9') {
    const idx = Number(e.key) - 1;
    const sources = window.__kupuSources || [];
    if (sources[idx]) window.__kupuSwitchSource?.(sources[idx]);
  }
  // Backspace as alternate back when not typing
  if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    goBack();
  }
});

const updateNetwork = () => {
  const offline = document.querySelector('#offline');
  if (offline) offline.hidden = navigator.onLine;
};
addEventListener('online', updateNetwork);
addEventListener('offline', updateNetwork);
updateNetwork();
applyPreferences(getState().preferences);

/* —— TV mode disabled (broke normal site / sticky kupu:tv) —— */
function isTvMode() {
  return false;
}

function initTvMode() {
  // no-op: /tv mode removed from main SPA
  try {
    localStorage.removeItem('kupu:tv');
    document.documentElement.classList.remove('is-tv');
    document.body.classList.remove('is-tv');
  } catch (e) {}
  return;
  // dead code below kept only if ever re-enabled
  if (!isTvMode()) return;
  document.documentElement.classList.add('is-tv');
  document.body.classList.add('is-tv');
  try {
    localStorage.setItem('kupu:tv', '1');
  } catch (e) {}
  // Larger density for 10-foot UI
  try {
    const p = getState().preferences || {};
    if (p.gridSize !== 'lg' || p.density !== 'comfortable') {
      updatePreferences({ gridSize: 'lg', density: 'comfortable', hoverTrailers: false });
    }
  } catch (e) {}

  const FOCUSABLE =
    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea, .movie-card, .tv-card, .continue-card, .mood-chip, .filter-option, .year-chip, .cmdk-item, .hero-nav, .source-chip, .episode-row';

  function visible(el) {
    if (!el || el.hidden || el.disabled) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function focusables(root) {
    root = root || document;
    return Array.prototype.slice.call(root.querySelectorAll(FOCUSABLE)).filter(visible);
  }

  function markFocus(el) {
    const prev = document.querySelectorAll('.tv-focus');
    for (let i = 0; i < prev.length; i++) prev[i].classList.remove('tv-focus');
    if (!el) return;
    el.classList.add('tv-focus');
    try {
      el.focus();
    } catch (e) {}
    try {
      el.scrollIntoView(false);
    } catch (e2) {
      try {
        el.scrollIntoView();
      } catch (e3) {}
    }
  }

  function ensureFocus() {
    const cur = document.activeElement;
    if (cur && cur !== document.body && visible(cur)) {
      markFocus(cur);
      return;
    }
    const list = focusables();
    let prefer = null;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el.matches && el.matches('.hero-actions .button-primary, [data-watch], .movie-card, .tv-card')) {
        prefer = el;
        break;
      }
    }
    prefer = prefer || list[0];
    if (prefer) markFocus(prefer);
  }

  function moveFocus(dx, dy) {
    const list = focusables();
    if (!list.length) return;
    let cur = document.querySelector('.tv-focus') || list[0];
    try {
      if (document.activeElement && document.activeElement.closest) {
        const c = document.activeElement.closest(FOCUSABLE);
        if (c) cur = c;
      }
    } catch (e) {}
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const vx = ex - cx;
      const vy = ey - cy;
      if (dx && (vx === 0 ? 0 : vx > 0 ? 1 : -1) !== dx) continue;
      if (dy && (vy === 0 ? 0 : vy > 0 ? 1 : -1) !== dy) continue;
      if (dx && Math.abs(vx) < 8) continue;
      if (dy && Math.abs(vy) < 8) continue;
      const axis = dx ? Math.abs(vy) : Math.abs(vx);
      const dist = Math.sqrt(vx * vx + vy * vy);
      const score = dist + axis * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) markFocus(best);
    else {
      const idx = list.indexOf(cur);
      if (dx > 0 || dy > 0) markFocus(list[Math.min(list.length - 1, idx + 1)] || list[0]);
      else markFocus(list[Math.max(0, idx - 1)] || list[0]);
    }
  }

  document.addEventListener(
    'keydown',
    function (e) {
      if (!document.body.classList.contains('is-tv')) return;
      const tag = ((e.target && e.target.tagName) || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);
      const k = e.keyCode || e.which;
      // Samsung Back
      if (k === 10009 || k === 10182) {
        e.preventDefault();
        if (cmdk && !cmdk.hidden) {
          closeCmdk();
          return;
        }
        goBack();
        return;
      }
      // Media keys soft-map
      if (k === 415 || k === 10252) {
        const w = document.querySelector('[data-watch]');
        if (w) w.click();
      }
      if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(0, -1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(0, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveFocus(-1, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveFocus(1, 0);
      } else if (e.key === 'Enter') {
        const el = document.activeElement;
        if (el && el !== document.body) {
          if ((el.classList && el.classList.contains('movie-card')) || (el.matches && el.matches('[data-title]'))) {
            e.preventDefault();
            el.click();
          }
        }
      }
    },
    true
  );

  // After each render re-assert focus
  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(function () {
      if (!document.body.classList.contains('is-loading')) {
        clearTimeout(obs._t);
        obs._t = setTimeout(ensureFocus, 120);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }
  setTimeout(ensureFocus, 400);
  try {
    showToast('Режим телевизора · пульт ↑↓←→ и OK');
  } catch (e) {}
}

async function bootApp() {
  // Don't block first paint on slow session/Redis — wait at most 200ms
  const sessionP = loadSession();
  const flagsP = loadPublicSiteFlags().then(function (f) {
    if (!f) return;
    try {
      if (sessionStorage.getItem('kupu:banner-dismiss') === (f.announcement || '1')) {
        f = Object.assign({}, f, { announcementActive: false });
      }
    } catch (e) {}
    applySiteFlags(f);
    return f;
  });
  await Promise.race([sessionP, new Promise(function (r) {
    setTimeout(r, 200);
  })]);
  // Ensure first entry is marked for SPA
  try {
    if (!history.state || !history.state.kupu) history.replaceState({ kupu: true }, '', location.href);
  } catch (e) {}
  render();
  // If session arrives late, refresh chrome badges without full route reload
  sessionP
    .then(function (user) {
      if (!user) return;
      const pill = document.querySelector('.catalog-sync-pill.is-guest');
      if (pill) {
        pill.classList.remove('is-guest');
        pill.removeAttribute('href');
        pill.removeAttribute('data-link');
        pill.innerHTML = icon('cloud') + '<span>Синк</span>';
        pill.title = 'Список и прогресс синхронизируются';
      }
      // Admin chip may appear after session
      if (isAdminClient(user) && !document.querySelector('.admin-chip') && location.pathname.indexOf('/admin') !== 0) {
        render({ soft: true });
      }
    })
    .catch(function () {});
  flagsP
    .then(function () {
      if (__siteFlags && __siteFlags.maintenance && !isAdminClient(getState().user)) {
        render({ soft: true });
      }
    })
    .catch(function () {});

  // TV mode intentionally not auto-enabled
  try {
    localStorage.removeItem('kupu:tv');
    document.documentElement.classList.remove('is-tv');
    document.body.classList.remove('is-tv');
  } catch (e) {}
}

bootApp().catch(function (err) {
  try {
    console.error('KupuLand boot failed', err);
  } catch (e) {}
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML =
      '<div style="padding:48px;color:#fff;font:20px/1.4 system-ui,sans-serif;background:#111">' +
      '<h1 style="font-size:32px;margin:0 0 12px">KupuLand</h1>' +
      '<p style="opacity:.85">Не удалось загрузить кинозал. Обновите страницу (Ctrl+F5).</p>' +
      '<p><a href="/" style="color:#f5b942">kupuland.vercel.app</a></p>' +
      '</div>';
  }
});
