import { writeFile } from 'node:fs/promises';
const token = process.env.KINOPOISK_TOKEN;
if (!token) throw new Error('Set KINOPOISK_TOKEN in the build environment');
const collected = new Map();
for (const type of ['movie', 'tv-series', 'animated-series', 'cartoon', 'anime']) {
  for (let page = 1; page <= (type === 'movie' || type === 'tv-series' ? 5 : 2); page++) {
    const u = new URL('https://api.kinopoisk.dev/v1.4/movie');
    for (const [k, v] of Object.entries({ type, page, limit: 100, sortField: 'votes.kp', sortType: '-1', 'rating.kp': '5-10', 'poster.url': '!null', name: '!null' })) u.searchParams.set(k, v);
    const r = await fetch(u, { headers: { 'X-API-KEY': token }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`Catalog upstream HTTP ${r.status}`);
    const data = await r.json();
    for (const d of data.docs || []) {
      const series = d.isSeries || /series/.test(d.type);
      collected.set(String(d.id), { id: d.id, kp_id: String(d.id), title: d.name || d.alternativeName,
        year: d.year, poster: d.poster?.url || '', backdrop: d.backdrop?.url || d.poster?.url || '',
        rating_kp: d.rating?.kp ? d.rating.kp.toFixed(1) : null, type: series ? 'serial' : 'film',
        film_length: d.movieLength || d.seriesLength || null, description: d.description || d.shortDescription || '',
        countries: (d.countries || []).map((c) => ({ country: c.name })), ageRating: d.ageRating,
        imdb_id: d.externalId?.imdb || null, source: 'kinopoisk', raw_data: { name_en: d.alternativeName || d.enName || '', genres: (d.genres || []).map((g) => ({ genre: g.name })) },
        seasons: (d.seasonsInfo || []).map((s) => ({ number: s.number, episodesCount: s.episodesCount })),
        trailers: (d.videos?.trailers || []).filter((t) => /youtube|rutube/.test(t.url || '')).slice(0, 2) });
    }
    if (page >= data.pages) break;
  }
}
if (collected.size < 50) throw new Error('Refusing to overwrite the catalog with an incomplete response');
await writeFile(new URL('../public/catalog.json', import.meta.url), JSON.stringify({ updatedAt: new Date().toISOString(), source: 'kinopoisk', items: [...collected.values()] }));
console.log(`Saved ${collected.size} titles.`);
