import { apiUrl, assetUrl } from './platform.js';
/**
 * Client for TV channels — prefers static catalog (/assets/tv-catalog.json),
 * then /api/tv, then embedded seed. Never leave the UI empty.
 */

const cache = { catalog: null, at: 0, grouped: null, gat: 0 };

export const TV_GENRES_FALLBACK = [
  { id: 'popular', label: 'Популярные', icon: '★' },
  { id: 'tv1000', label: 'TV1000', icon: '▶' },
  { id: 'uhd', label: '4K / UHD', icon: '◆' },
  { id: 'news', label: 'Новости', icon: '◉' },
  { id: 'movies', label: 'Кино', icon: '▶' },
  { id: 'series', label: 'Сериалы', icon: '▦' },
  { id: 'sports', label: 'Спорт', icon: '◎' },
  { id: 'kids', label: 'Детские', icon: '☺' },
  { id: 'music', label: 'Музыка', icon: '♪' },
  { id: 'edu', label: 'Познавательные', icon: '◈' },
  { id: 'nature', label: 'Природа / Travel', icon: '❀' },
  { id: 'ent', label: 'Развлечения', icon: '✦' },
  { id: 'intl', label: 'Общие / Прочее', icon: '○' },
];

/** Minimal seed so UI always has channels if catalog/API fail */
const SEED_CHANNELS = [
  {
    id: 'iptv-2f8fa9d8',
    name: 'viju TV1000',
    genre: 'tv1000',
    quality: 'HD',
    popular: 1,
    country: 'RU',
    logo: 'https://i.imgur.com/GHNsctR.png',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1059/tracks-v1a1/mono.m3u8',
    alts: [
      'https://stream8.cinerama.uz/1058/tracks-v1a1/mono.m3u8',
      'https://stream8.cinerama.uz/1225/tracks-v1a1/mono.m3u8',
    ],
    source: 'seed',
  },
  {
    id: 'iptv-11b6c5a0',
    name: 'viju TV1000 action',
    genre: 'tv1000',
    quality: 'HD',
    popular: 1,
    country: 'RU',
    logo: 'https://i.imgur.com/TMmyuzh.png',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1225/tracks-v1a1/mono.m3u8',
    source: 'seed',
  },
  {
    id: 'iptv-fecc8c02',
    name: 'viju TV1000 Русское',
    genre: 'tv1000',
    quality: 'HD',
    popular: 1,
    country: 'RU',
    logo: 'https://i.imgur.com/Meak2y4.png',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1058/tracks-v1a1/mono.m3u8',
    source: 'seed',
  },
  {
    id: 'seed-mir24',
    name: 'Мир 24',
    genre: 'news',
    quality: 'FHD',
    popular: 2,
    country: 'RU',
    logo: '',
    type: 'hls',
    url: 'http://hls.mirtv.cdnvideo.ru/mirtv-parampublish/mir24_2500/playlist.m3u8',
    source: 'seed',
  },
  {
    id: 'seed-nts',
    name: 'НТС (Севастополь)',
    genre: 'intl',
    quality: 'FHD',
    popular: 2,
    country: 'RU',
    logo: '',
    type: 'hls',
    url: 'https://peqk71plnjy.a.trbcdn.net/livemaster/w4kz7pki62_nts_tv/playlist.m3u8',
    source: 'seed',
  },
  {
    id: 'seed-domkino',
    name: 'Дом кино',
    genre: 'movies',
    quality: 'FHD',
    popular: 2,
    country: 'RU',
    logo: '',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1054/tracks-v1a1/mono.m3u8',
    source: 'seed',
  },
  {
    id: 'seed-nature',
    name: 'viju Nature',
    genre: 'nature',
    quality: 'HD',
    popular: 3,
    country: 'RU',
    logo: '',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1228/tracks-v1a1/mono.m3u8',
    source: 'seed',
  },
  {
    id: 'seed-sport',
    name: 'viju+ Sport',
    genre: 'sports',
    quality: 'HD',
    popular: 3,
    country: 'RU',
    logo: '',
    type: 'hls',
    url: 'https://stream8.cinerama.uz/1229/tracks-v1a1/mono.m3u8',
    source: 'seed',
  },
];

function okChannel(c) {
  return c && c.id && c.name && c.url && c.type !== 'youtube' && !/youtube|youtu\.be|vimeo/i.test(c.url);
}

async function fetchJson(url, { timeoutMs = 20000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url.startsWith('/api/') ? apiUrl(url) : url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`TV API ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Load full catalog from static file (same deploy as SPA — most reliable). */
export async function loadTvCatalog() {
  if (cache.catalog?.channels?.length && Date.now() - cache.at < 10 * 60 * 1000) {
    return cache.catalog;
  }
  const urls = [assetUrl('tv-catalog.json'), 'https://kupuland.vercel.app/assets/tv-catalog.json'];
  for (const u of urls) {
    try {
      const data = await fetchJson(u, { timeoutMs: 25000 });
      const channels = (data.channels || []).filter(okChannel);
      if (channels.length) {
        cache.catalog = {
          channels,
          genres: data.genres?.length ? data.genres : TV_GENRES_FALLBACK,
          total: channels.length,
          builtAt: data.builtAt || null,
          source: data.source || 'iptv-org',
        };
        cache.at = Date.now();
        return cache.catalog;
      }
    } catch {
      /* try next */
    }
  }
  // seed fallback
  cache.catalog = {
    channels: SEED_CHANNELS,
    genres: TV_GENRES_FALLBACK,
    total: SEED_CHANNELS.length,
    source: 'seed',
  };
  cache.at = Date.now();
  return cache.catalog;
}

function filterLocal(all, { genre = 'popular', quality = '', q = '', limit = 120 } = {}) {
  let list = Array.isArray(all) ? [...all] : [];
  if (genre && genre !== 'popular' && genre !== 'all') {
    if (genre === 'uhd') list = list.filter((c) => c.quality === '4K' || c.genre === 'uhd');
    else list = list.filter((c) => c.genre === genre);
  }
  if (quality) list = list.filter((c) => c.quality === quality);
  if (q) {
    const s = q.toLowerCase();
    list = list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(s) ||
        (c.group || '').toLowerCase().includes(s) ||
        (c.country || '').toLowerCase().includes(s) ||
        (c.genre || '').includes(s)
    );
  }
  list.sort(
    (a, b) =>
      (a.popular || 99) - (b.popular || 99) ||
      (a.country === 'RU' ? 0 : 1) - (b.country === 'RU' ? 0 : 1) ||
      String(a.name).localeCompare(String(b.name), 'ru')
  );
  const lim = Math.min(Math.max(Number(limit) || 120, 1), 500);
  return list.slice(0, lim);
}

function dedupeChannels(list = []) {
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (!c?.id) continue;
    const key = `${c.id}|${String(c.name || '').toLowerCase()}|${c.url || ''}`;
    if (seen.has(key) || seen.has(c.id)) continue;
    seen.add(key);
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

function groupLocal(channels) {
  const clean = dedupeChannels(channels);
  const groups = {};
  for (const g of TV_GENRES_FALLBACK) {
    if (g.id === 'popular') groups.popular = filterLocal(clean, { genre: 'popular', limit: 12 });
    else groups[g.id] = filterLocal(clean, { genre: g.id, limit: 12 });
  }
  return {
    genres: TV_GENRES_FALLBACK,
    groups,
    counts: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])),
    total: clean.length,
    source: 'local-catalog',
  };
}

/** @returns {Promise<{genres:any[], channels:any[], total:number, uhdCount?:number, catalogTotal?:number}>} */
export async function fetchTvList({ genre = 'popular', quality = '', q = '', limit = 120, localOnly = false } = {}) {
  // Prefer local static catalog (fast, reliable on Vercel)
  try {
    const cat = await loadTvCatalog();
    const channels = filterLocal(dedupeChannels(cat.channels), { genre, quality, q, limit });
    if (localOnly || channels.length || cat.source === 'seed') {
      return {
        genres: cat.genres || TV_GENRES_FALLBACK,
        channels,
        total: channels.length,
        catalogTotal: cat.total || cat.channels.length,
        uhdCount: cat.channels.filter((c) => c.quality === '4K' || c.genre === 'uhd').length,
        source: cat.source || 'local',
      };
    }
  } catch {
    /* API fallback */
  }
  try {
    const params = new URLSearchParams();
    if (genre) params.set('genre', genre);
    if (quality) params.set('quality', quality);
    if (q) params.set('q', q);
    if (limit) params.set('limit', String(limit));
    const data = await fetchJson(`/api/tv?${params}`, { timeoutMs: 15000 });
    if (Array.isArray(data.channels) && data.channels.length) return data;
  } catch {
    /* seed */
  }
  const channels = filterLocal(SEED_CHANNELS, { genre, quality, q, limit });
  return {
    genres: TV_GENRES_FALLBACK,
    channels,
    total: channels.length,
    catalogTotal: SEED_CHANNELS.length,
    uhdCount: 0,
    source: 'seed',
  };
}

export async function fetchTvGrouped() {
  if (cache.grouped && Date.now() - cache.gat < 5 * 60 * 1000) return cache.grouped;
  // Local first — avoid huge / slow edge grouped payload
  try {
    const cat = await loadTvCatalog();
    if (cat.channels?.length) {
      const data = groupLocal(cat.channels);
      data.source = cat.source || data.source;
      cache.grouped = data;
      cache.gat = Date.now();
      return data;
    }
  } catch {
    /* api */
  }
  try {
    const data = await fetchJson('/api/tv?action=grouped', { timeoutMs: 20000 });
    if (data?.groups) {
      cache.grouped = data;
      cache.gat = Date.now();
      return data;
    }
  } catch {
    /* seed */
  }
  const data = groupLocal(SEED_CHANNELS);
  cache.grouped = data;
  cache.gat = Date.now();
  return data;
}

export async function fetchTvChannel(id) {
  if (!id) return null;
  // local catalog first
  try {
    const cat = await loadTvCatalog();
    const hit = cat.channels.find((c) => c.id === id);
    if (hit) return hit;
  } catch {
    /* api */
  }
  try {
    const data = await fetchJson(`/api/tv?action=get&id=${encodeURIComponent(id)}`, { timeoutMs: 12000 });
    if (data.channel) return data.channel;
  } catch {
    /* seed */
  }
  return SEED_CHANNELS.find((c) => c.id === id) || null;
}

/** Proxied HLS URL so browser can play cross-origin streams */
export function proxiedStreamUrl(url, { ua = '' } = {}) {
  if (!url) return '';
  if (String(url).includes('/api/tv-proxy')) return url;
  try {
    const h = new URL(url).hostname;
    // CORS-friendly CDNs — play direct
    if (/(^|\.)cinerama\.uz$/i.test(h) || /(^|\.)cdnvideo\.ru$/i.test(h)) return url;
  } catch {
    /* proxy */
  }
  let out = `${apiUrl('/api/tv-proxy')}?url=${encodeURIComponent(url)}`;
  if (ua) out += `&ua=${encodeURIComponent(ua)}`;
  return out;
}

export function genreLabel(genres, id) {
  const list = Array.isArray(genres) && genres.length ? genres : TV_GENRES_FALLBACK;
  const g = list.find((x) => x.id === id);
  return g?.label || id || 'ТВ';
}
