// Publish only availability/resolution metadata. Never publish provider API keys or iframe URLs.
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
const token = process.env.ALLOHA_TOKEN;
if (!token) throw new Error('Set ALLOHA_TOKEN in the build environment');
const catalog = JSON.parse(await readFile(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const target = new URL('../public/player-metadata.json', import.meta.url);
let previous = { items: {} };
try { previous = JSON.parse(await readFile(target, 'utf8')); } catch {}
const items = {};
const probes = new Set(['258687', '111543', '447301', '535341', '1043658']);
let cursor = 0, completed = 0, failed = 0, consecutiveFailures = 0, stopped = false;
const checkedAt = new Date().toISOString();
const deadline = Date.now() + 120000;
// Refresh a bounded batch, oldest/missing entries first. The workflow caches progress.
const queue = [...catalog.items].filter(t => probes.has(String(t.id)) || !previous.items[String(t.id)]?.sources?.alloha?.checkedAt ||
  Date.now() - Date.parse(previous.items[String(t.id)].sources.alloha.checkedAt) > 24 * 60 * 60 * 1000)
  .sort((a, b) => Number(probes.has(String(b.id))) - Number(probes.has(String(a.id))) || Date.parse(previous.items[String(a.id)]?.sources?.alloha?.checkedAt || '1970-01-01') -
    Date.parse(previous.items[String(b.id)]?.sources?.alloha?.checkedAt || '1970-01-01'))
  .slice(0, 100);

async function probe(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const text = await response.text();
    const errorPage = /(?:контент не найден|страницы не существует|Content unavailable|<title[^>]*>\s*(?:404|Attention Required))/i.test(text);
    return { ok: response.ok && !errorPage, httpStatus: response.status, checkedAt,
      scope: 'iframe-document', playbackVerified: false };
  } catch { return { ok: false, httpStatus: null, checkedAt, scope: 'iframe-document', playbackVerified: false }; }
}

async function worker() {
  while (!stopped && Date.now() < deadline && cursor < queue.length) {
    const title = queue[cursor++];
    const id = String(title.id);
    try {
      const response = await fetch(`https://apbugall.org/v2/movies/search?kp=${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(12000),
      });
      // Respect provider limits instead of issuing further requests after a refusal.
      if ([401, 403, 429].includes(response.status)) { stopped = true; throw new Error(`Provider refused refresh (HTTP ${response.status})`); }
      if (response.status === 404) { completed++; consecutiveFailures = 0; await delay(650); continue; }
      if (!response.ok) throw new Error(`Provider HTTP ${response.status}`);
      const data = (await response.json()).data;
      if (!data || String(data.ids?.kp) !== id) throw new Error('Provider returned a different title');
      const resolutions = [...new Set((data.translations || []).flatMap(t => t.resolutions || []).map(Number))]
        .filter(n => Number.isInteger(n) && n >= 144 && n <= 4320).sort((a, b) => b - a);
      const alloha = { resolutions, checkedAt };
      const entry = { imdb: data.ids?.imdb || title.imdb_id || null, tmdb: data.ids?.tmdb || null, sources: { alloha } };
      if (probes.has(id)) {
        const [allohaCheck, collapsCheck, kodikCheck] = await Promise.all([
          data.iframe ? probe(data.iframe) : null,
          probe(`https://api.namy.ws/embed/kp/${id}`),
          probe(`https://kodikplayer.com/find-player?kinopoiskID=${id}`),
        ]);
        if (allohaCheck) alloha.check = allohaCheck;
        entry.sources.collaps = { check: collapsCheck, checkedAt };
        entry.sources.kodik = { check: kodikCheck, checkedAt };
        try {
          const live = await fetch(`https://kupuland.vercel.app/api/player?contentId=${id}`, { signal: AbortSignal.timeout(10000) }).then(r => r.json());
          const hdvb = live.sources?.find(s => s.id === 'hdvb');
          if (hdvb?.embedUrl) entry.sources.hdvb = { check: await probe(hdvb.embedUrl), checkedAt };
        } catch {}
      }
      items[id] = entry;
      completed++;
      consecutiveFailures = 0;
    } catch (error) {
      failed++;
      consecutiveFailures++;
      if (previous.items[id]) items[id] = previous.items[id];
      // Log no URLs, provider bodies, or credentials.
      if (stopped) console.warn(error.message);
      if (consecutiveFailures >= 5) stopped = true;
    }
    if ((completed + failed) % 100 === 0) console.log(`Player metadata: ${completed} checked, ${failed} failed`);
    await delay(650);
  }
}

await worker();
if (queue.length && !Object.keys(items).length) throw new Error('No provider metadata received; keeping the saved snapshot');
for (const title of catalog.items) {
  const id = String(title.id);
  if (!items[id] && previous.items[id]) items[id] = previous.items[id];
}
const providerChecks = {};
for (const id of ['alloha', 'hdvb']) {
  const checks = [...probes].map(kp => items[kp]?.sources?.[id]?.check).filter(Boolean);
  if (checks.length >= 3 && checks.every(c => c.ok === false)) providerChecks[id] = {
    ok: false, httpStatus: checks.every(c => c.httpStatus === checks[0].httpStatus) ? checks[0].httpStatus : null,
    checkedAt: checks.map(c => c.checkedAt).sort().at(-1), scope: 'sample-titles', playbackVerified: false,
  };
}
const result = { updatedAt: checkedAt, source: 'Alloha API v2', qualityScope: 'provider-catalog-not-playback', providerChecks, items };
const text = JSON.stringify(result);
if (text.includes(token) || /(?:token_movie|iframe|Bearer\s|[?&]token=)/i.test(text.replaceAll('iframe-document', 'document'))) throw new Error('Refusing to publish private provider data');
await writeFile(target, text);
console.log(`Saved metadata for ${Object.keys(items).length} titles; ${Object.values(items).filter(t => t.sources.alloha?.resolutions?.includes(2160)).length} with provider-listed 2160p. Playback is not implied.`);
