// Provider boundaries. Replace implementations without changing UI/domain code.
import { catalogJson, loadSnapshot } from './static-catalog.js';
import { selectShowcase } from './showcase.js';
import { orderPlayerSources } from './player-sources.js';

const cache = new Map();
const TTL = 5 * 60 * 1000;
const PLACEHOLDER = 'Описание скоро появится.';

function cached(key, fn, { force = false } = {}) {
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.value);
  return fn().then((value) => {
    cache.set(key, { at: Date.now(), value });
    return value;
  });
}

export function isPlaceholderOverview(text) {
  const t = String(text || '').trim();
  return !t || t === PLACEHOLDER || t === '—' || t.length < 8;
}

function buildOverview(d, genres = []) {
  const candidates = [
    d.short_description,
    d.shortDescription,
    d.description,
    d.overview,
    d.raw_data?.shortDescription,
    d.raw_data?.fullDescription,
    d.raw_data?.description,
    d.slogan,
    d.raw_data?.slogan,
  ]
    .map((x) => String(x || '').trim())
    .filter(Boolean);

  if (candidates.length) {
    // Prefer the most informative non-empty text
    return candidates.sort((a, b) => b.length - a.length)[0];
  }

  const genreLine = genres.slice(0, 3).join(', ');
  const year = d.year ? `${d.year}` : '';
  const title = d.title || d.name || d.name_ru || 'Этот тайтл';
  if (genreLine && year) return `${title} — ${genreLine}. ${year} год. Смотри онлайн на KupuLand.`;
  if (genreLine) return `${title}. Жанры: ${genreLine}.`;
  if (year) return `${title} (${year}). Полное описание подгружается…`;
  return PLACEHOLDER;
}

/** Normalize stream/catalog quality labels — never invent 4K from rating. */
export function normalizeQualityLabel(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  const n = s.toLowerCase().replace(/\s+/g, '');
  if (/4k|uhd|2160|ultra/.test(n)) return '4K';
  if (/1080|fhd|fullhd|full-hd/.test(n)) return 'FHD';
  if (/720|hd/.test(n) && !/uhd|fhd|4k/.test(n)) return 'HD';
  if (/576|480|360|240|sd|pal|ntsc/.test(n)) return 'SD';
  if (s === '4K' || s === 'FHD' || s === 'HD' || s === 'SD') return s;
  return '';
}

export function mapSearchItem(d) {
  if (!d) return null;
  const id = String(d.kp_id || d.id || d.kinopoisk_id || '');
  if (!id) return null;
  const poster = d.poster || d.cover || d.poster_url || d.poster_url_preview || '';
  const backdrop = d.backdrop || d.cover_url || d.backdrop_url || poster;
  const genres = (d.raw_data?.genres || d.genres || [])
    .map((g) => (typeof g === 'string' ? g : g.genre || g.name || ''))
    .filter(Boolean);
  const isSeries = d.type === 'serial' || d.type === 'series' || d.type === 'tv-series' || d.isSeries;
  const ratingNum = Number(d.rating_kp || d.rating_kinopoisk || d.raw_data?.rating || d.rating || 0);
  const rating = ratingNum > 0 && ratingNum <= 10 ? Number(ratingNum).toFixed(1) : null;
  const ageRaw = d.ageRating ?? d.rating_age_limits ?? d.raw_data?.ageRating;
  const age =
    ageRaw != null && ageRaw !== ''
      ? String(ageRaw).replace(/^age/i, '').replace(/\+$/, '') + '+'
      : '';
  const overview = buildOverview(d, genres);
  const countriesList = (d.countries || [])
    .map((c) => (typeof c === 'string' ? c : c.country || c.name || ''))
    .filter(Boolean);
  const country = countriesList[0] || (d.country && d.country !== '—' ? d.country : '') || '';
  // Quality only if provided by source — never invent from rating
  const quality = normalizeQualityLabel(d.quality || d.resolution || '');

  return {
    id,
    kpId: id,
    slug: id,
    title: d.title || d.name || d.name_ru || 'Без названия',
    originalTitle: d.raw_data?.name_en || d.name_en || d.name_original || null,
    type: isSeries ? 'series' : 'movie',
    year: d.year || null,
    rating,
    age,
    ageRating: ageRaw != null && ageRaw !== '' ? Number(String(ageRaw).replace(/\D/g, '')) || null : null,
    duration: d.film_length || d.movieLength || d.seriesLength || null,
    genres: genres.length ? genres : [],
    countries: countriesList,
    country,
    art: poster ? 'art-photo' : artFromId(id),
    poster,
    backdrop,
    quality,
    isNew: Number(d.year) >= new Date().getFullYear() - 1,
    isTop: ratingNum >= 8,
    overview,
    slogan: d.slogan || d.raw_data?.slogan || '',
    cast: (d.staff || [])
      .filter((p) => /actor|акт|ACTOR/i.test(p.professionText || p.professionKey || p.enProfession || ''))
      .slice(0, 8)
      .map((p) => p.nameRu || p.nameEn || p.name)
      .filter(Boolean),
    directors: (d.staff || [])
      .filter((p) => /director|режис|DIRECTOR/i.test(p.professionText || p.professionKey || p.enProfession || ''))
      .slice(0, 3)
      .map((p) => p.nameRu || p.nameEn || p.name)
      .filter(Boolean),
    seasons: isSeries ? 1 : 0,
    featured: false,
    source: d.source || (/^tmdb-/i.test(String(id)) ? 'tmdb' : 'kinopoisk'),
    imdb_id: d.imdb_id || d.imdb || null,
    tmdb_id: d.tmdb_id || null,
    hasFullOverview: !isPlaceholderOverview(overview) && overview.length > 40,
  };
}

export function mapDetail(d) {
  const base = mapSearchItem({
    ...d,
    kp_id: d.kinopoisk_id || d.id,
    poster: d.poster_url || d.poster_url_preview || d.poster,
    cover: d.cover_url || d.backdrop,
    backdrop: d.cover_url || d.backdrop,
    rating_kp: d.rating_kinopoisk ?? d.rating_kp,
    rating_imdb: d.rating_imdb,
    type: d.type,
    imdb_id: d.imdb_id || d.imdb || null,
    tmdb_id: d.tmdb_id || null,
    source: d.source || 'kinopoisk',
    short_description: d.short_description || d.shortDescription,
    description: d.description,
    slogan: d.slogan,
    ageRating: d.ageRating ?? d.rating_age_limits,
    film_length: d.film_length || d.movieLength,
    raw_data: {
      name_en: d.name_en || d.name_original,
      description: d.short_description || d.shortDescription || d.description,
      shortDescription: d.short_description || d.shortDescription,
      fullDescription: d.description,
      slogan: d.slogan,
      genres: d.genres,
    },
    genres: d.genres,
    countries: d.countries,
    staff: d.staff,
  });
  if (!base) return null;

  base.imdb_id = d.imdb_id || d.imdb || base.imdb_id || null;
  base.tmdb_id = d.tmdb_id || base.tmdb_id || null;
  if (d.source) base.source = d.source;

  const full = String(d.description || d.short_description || d.shortDescription || '').trim();
  const short = String(d.short_description || d.shortDescription || '').trim();
  base.overview = full || short || base.overview;
  base.shortOverview = short || (full ? full.slice(0, 180) + (full.length > 180 ? '…' : '') : base.overview);
  base.slogan = d.slogan || base.slogan || '';
  base.hasFullOverview = !isPlaceholderOverview(base.overview);
  base.seasons = Array.isArray(d.seasons)
    ? d.seasons
    : Array.isArray(d.seasonsInfo)
      ? d.seasonsInfo
      : base.type === 'series'
        ? [{ number: 1, episodesCount: 10 }]
        : [];
  const rawTrailers = Array.isArray(d.trailers)
    ? d.trailers
    : Array.isArray(d.videos)
      ? d.videos
      : [];
  base.trailers = rawTrailers
    .map((tr) => {
      if (!tr) return null;
      if (typeof tr === 'string') {
        const embed = normalizeTrailerEmbed(tr, { autoplay: true, mute: true });
        return embed ? { embedUrl: embed, url: tr, site: 'youtube' } : null;
      }
      const raw = tr.embedUrl || tr.url || tr.link || '';
      const embedUrl = normalizeTrailerEmbed(raw, { autoplay: true, mute: true }) || tr.embedUrl || '';
      if (!embedUrl && !raw) return null;
      return {
        ...tr,
        url: tr.url || raw,
        embedUrl: embedUrl || raw,
        site: tr.site || (embedUrl.includes('youtube') ? 'youtube' : tr.site),
      };
    })
    .filter(Boolean);
  base.similars = (d.similars || [])
    .map((s) =>
      mapSearchItem({
        id: s.film_id || s.id,
        title: s.name_ru || s.name_en || s.name,
        poster: s.poster_url || s.poster_url_preview || s.poster,
        rating_kp: s.rating,
        type: 'film',
        year: s.year,
      })
    )
    .filter(Boolean);
  return base;
}

function artFromId(id) {
  const arts = [
    'art-noir',
    'art-sun',
    'art-void',
    'art-forest',
    'art-rose',
    'art-tide',
    'art-ember',
    'art-blue',
    'art-sand',
    'art-mono',
  ];
  const n = Number(String(id).replace(/\D/g, '').slice(-2) || 0);
  return arts[n % arts.length];
}

async function getJson(url) {
  return catalogJson(url);
}

/** Build a safe trailer embed URL. Critical: never return http:// (mixed content block on HTTPS). */
export function normalizeTrailerEmbed(rawUrl = '', { autoplay = false, mute = false, origin = '' } = {}) {
  let s = String(rawUrl || '').trim();
  if (!s) return '';
  // Mixed content: https page + http iframe = Chrome "content blocked"
  s = s.replace(/^http:\/\//i, 'https://');

  let id = '';
  const yt =
    s.match(/(?:youtu\.be\/)([A-Za-z0-9_-]{6,11})/) ||
    s.match(/youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/|v\/|live\/)([A-Za-z0-9_-]{6,11})/) ||
    s.match(/[?&]v=([A-Za-z0-9_-]{6,11})/);
  if (yt) id = yt[1];

  if (id) {
    const params = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      enablejsapi: '1',
      iv_load_policy: '3',
    });
    if (autoplay) params.set('autoplay', '1');
    if (mute || autoplay) params.set('mute', '1');
    try {
      const o = origin || (typeof location !== 'undefined' ? location.origin : '');
      if (o && o.startsWith('http')) params.set('origin', o);
    } catch {}
    // standard youtube.com (nocookie is flaky in some regions)
    return `https://www.youtube.com/embed/${id}?${params.toString()}`;
  }

  // Kinopoisk / Poiskkino proxy players (most common from KP API)
  if (/play\.poiskkino\.dev\/embed\//i.test(s) || /\/embed\/[a-f0-9]{10,}/i.test(s)) {
    return s;
  }

  // Rutube
  const rt = s.match(/rutube\.ru\/(?:video|play\/embed)\/([a-zA-Z0-9]+)/);
  if (rt) return `https://rutube.ru/play/embed/${rt[1]}`;

  // Generic embed / player hosts — only over https
  if ((/\/embed\//i.test(s) || /player\./i.test(s) || /\/video\/embed/i.test(s)) && s.startsWith('https://')) {
    return s;
  }

  return '';
}

/** Normalize paginated or legacy array API responses into a page result. */
export function asPage(data, { page = 1, limit = 24 } = {}) {
  if (Array.isArray(data)) {
    return {
      items: data.map(mapSearchItem).filter(Boolean),
      page: 1,
      pages: 1,
      total: data.length,
      limit: data.length || limit,
      hasMore: false,
    };
  }
  if (data?.error) throw new Error(data.message || data.error);
  const raw = Array.isArray(data?.items) ? data.items : Array.isArray(data?.docs) ? data.docs : [];
  const items = raw.map(mapSearchItem).filter(Boolean);
  const p = Number(data?.page) || page;
  const pages = Number(data?.pages) || 1;
  const total = Number(data?.total) || items.length;
  const lim = Number(data?.limit) || limit;
  const hasMore = data?.hasMore != null ? Boolean(data.hasMore) : p < pages;
  return { items, page: p, pages, total, limit: lim, hasMore };
}

/** Convenience: only the items array from a page result or legacy array. */
export function asItems(data) {
  if (Array.isArray(data)) return data;
  if (data?.items) return data.items;
  return asPage(data).items;
}

export const catalogAdapter = {
  async showcase() {
    const { items } = await loadSnapshot();
    const { featured, popular } = selectShowcase(items);
    return { featured: featured.map(mapSearchItem), popular: popular.map(mapSearchItem) };
  },
  async search(query, { page = 1, limit = 24, ...filters } = {}) {
    const searchText = String(query || '').trim();
    if (!searchText) return { items: [], page: 1, pages: 0, total: 0, limit, hasMore: false };
    const params = new URLSearchParams({ q: searchText, page: String(page), limit: String(limit) });
    for (const [name, value] of Object.entries(filters)) {
      if (value && value !== 'all' && value !== 'popular') params.set(name, value);
    }
    return cached(`search:${params}`, async () => {
      const data = await getJson(`/api/search?${params}`);
      return asPage(data, { page, limit });
    });
  },
  async top({
    time = 'all',
    type = 'all',
    genre = '',
    year = '',
    sort = 'popular',
    page = 1,
    limit = 24,
    country = '',
    age = '',
    duration = '',
    mood = '',
    rating = '',
  } = {}) {
    const key = `top:${time}:${type}:${genre}:${year}:${sort}:${country}:${age}:${duration}:${mood}:${rating}:p${page}:l${limit}`;
    return cached(key, async () => {
      const params = new URLSearchParams({
        time,
        type,
        sort,
        page: String(page),
        limit: String(limit),
      });
      if (genre) params.set('genre', genre);
      if (year) params.set('year', year);
      if (country) params.set('country', country);
      if (age) params.set('age', age);
      if (duration) params.set('duration', duration);
      if (mood) params.set('mood', mood);
      if (rating) params.set('rating', rating);
      const data = await getJson(`/api/top?${params}`);
      return asPage(data, { page, limit });
    });
  },

  async detail(id, { force = false } = {}) {
    return cached(
      `detail:${id}`,
      async () => {
        const data = await getJson(`/api/kp_info2?id=${encodeURIComponent(id)}`);
        if (data?.error) throw new Error(data.message || data.error);
        return mapDetail(data);
      },
      { force }
    );
  },

  async random() {
    return cached(`random:${Math.floor(Date.now() / 60000)}`, async () => {
      try {
        const data = await getJson('/api/random');
        if (Array.isArray(data)) return data.map(mapSearchItem).filter(Boolean);
        if (data?.id || data?.kp_id) return [mapSearchItem(data)].filter(Boolean);
      } catch {}
      return [];
    });
  },
};

export const playerSourcesAdapter = {
  async sources(contentId, extra = {}) {
    try {
      const q = new URLSearchParams();
      q.set('contentId', String(contentId));
      if (extra.imdb) q.set('imdb', String(extra.imdb));
      if (extra.tmdb) q.set('tmdb', String(extra.tmdb));
      if (extra.type) q.set('type', String(extra.type));
      if (extra.season) q.set('season', String(extra.season));
      if (extra.episode) q.set('episode', String(extra.episode));
      const data = await getJson(`/api/player?${q.toString()}`);
      const list = Array.isArray(data?.sources) ? data.sources : Array.isArray(data) ? data : [];
      const preferred = localStorage.getItem('kupu:player-default') || 'auto';
      const suggestKodik = !extra.genres?.length || extra.genres.some(genre => /^(аниме|дорама)$/i.test(genre)) ||
        extra.countries?.some(country => /япония|корея|китай|тайвань|таиланд/i.test(country));
      return orderPlayerSources(list.filter(source => source.id !== 'kodik' || suggestKodik), preferred);
    } catch {
      return [];
    }
  },
};

export const analytics = {
  track(event, payload = {}) {
    if (
      ![
        'page_view',
        'search',
        'title_open',
        'play_start',
        'play_progress_milestone',
        'play_complete',
        'add_favorite',
        'auth_login',
        'auth_register',
      ].includes(event)
    )
      return;
    window.dispatchEvent(new CustomEvent('kupu:analytics', { detail: { event, payload, at: Date.now() } }));
  },
};
