import { assetUrl, apiFetch } from './platform.js';
let catalog;
let usingSnapshot = false;
export const isSnapshot = () => usingSnapshot;
async function load() {
  if (!catalog) catalog = fetch(assetUrl('catalog.json')).then(async (r) => {
    if (!r.ok) throw new Error('Не удалось открыть сохранённый каталог');
    return r.json();
  }).catch((error) => { catalog = null; throw error; });
  return catalog;
}
const normalize = (v) => String(v || '').toLocaleLowerCase('ru').replace(/ё/g, 'е');
function page(items, params) {
  const limit = Number(params.get('limit')) || 24;
  const current = Math.max(1, Number(params.get('page')) || 1);
  return { items: items.slice((current - 1) * limit, current * limit), total: items.length,
    page: current, limit, pages: Math.ceil(items.length / limit), hasMore: current * limit < items.length, source: 'snapshot' };
}
function filter(items, p) {
  const query = normalize(p.get('q'));
  let result = items.filter((t) => {
    const genres = (t.raw_data?.genres || t.genres || []).map((g) => normalize(g.genre || g.name || g));
    const genre = normalize(p.get('genre') || ({ company: 'комедия', alone: 'драма', kids: 'мультфильм' }[p.get('mood')] || ''));
    const type = p.get('type');
    const series = t.type === 'serial';
    const rating = Number(t.rating_kp || 0);
    const years = (p.get('year') || '').split('-').map(Number);
    const duration = (p.get('duration') || '').split('-').map(Number);
    const age = (p.get('age') || '').split('-').map(Number);
    return (!query || normalize([t.title, t.name_en, t.raw_data?.name_en, ...genres].join(' ')).includes(query)) &&
      (!genre || genres.includes(genre)) && (!type || type === 'all' || (type === 'series' ? series : !series)) &&
      (!p.get('rating') || rating >= Number(p.get('rating'))) &&
      (!years[0] || (t.year >= years[0] && t.year <= (years[1] || years[0]))) &&
      (!p.get('duration') || (t.film_length >= duration[0] && t.film_length <= (duration[1] || 999))) &&
      (!p.get('age') || (t.ageRating != null && t.ageRating >= age[0] && t.ageRating <= age[1])) &&
      (!p.get('country') || (t.countries || []).some((c) => normalize(c.country || c.name || c) === normalize(p.get('country'))));
  });
  const sort = p.get('sort');
  if (sort === 'rating') result.sort((a, b) => Number(b.rating_kp) - Number(a.rating_kp));
  if (sort === 'year' || sort === 'new') result.sort((a, b) => b.year - a.year);
  if (sort === 'year_asc' || sort === 'old') result.sort((a, b) => a.year - b.year);
  return result;
}
export async function catalogJson(path) {
  const u = new URL(path, 'https://local.invalid');
  if (u.pathname === '/api/top' || u.pathname === '/api/search') {
    const snapshot = await load();
    const items = filter(snapshot.items, u.searchParams);
    if (!items.length && u.pathname === '/api/search') {
      try { const r = await apiFetch(path); if (r.ok) { const data = await r.json(); if (data.items?.length || Array.isArray(data)) return data; } } catch {}
    }
    usingSnapshot = true;
    return page(items, u.searchParams);
  }
  if (u.pathname === '/api/random') {
    const data = await load();
    return [data.items[Math.floor(Math.random() * data.items.length)]];
  }
  if (u.pathname === '/api/player' && /^\d+$/.test(u.searchParams.get('contentId') || '')) {
    const id = encodeURIComponent(u.searchParams.get('contentId'));
    return { sources: [
      { id: 'collaps', label: 'Collaps', embedUrl: `https://api.namy.ws/embed/kp/${id}` },
      { id: 'kodik', label: 'Kodik', embedUrl: `https://kodikplayer.com/find-player?kinopoiskID=${id}` },
      { id: 'kinodivbox', label: 'KinoDivBox', embedUrl: `https://kinodivbox.github.io/iframe?id=${id}` },
    ] };
  }
  if (u.pathname === '/api/kp_info2') {
    const data = await load();
    const item = data.items.find((t) => String(t.id) === u.searchParams.get('id'));
    if (item) return { ...item, kinopoisk_id: item.id, poster_url: item.poster, cover_url: item.backdrop,
      rating_kinopoisk: item.rating_kp, genres: item.raw_data?.genres || [], name_en: item.raw_data?.name_en,
      seasons: item.seasons || [], trailers: item.trailers || [] };
  }
  const r = await apiFetch(path);
  if (!r.ok) throw new Error(`Сервис временно недоступен (${r.status})`);
  return r.json();
}
