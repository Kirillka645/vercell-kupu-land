import test from 'node:test';
import assert from 'node:assert/strict';
import { fallbackSources, mergeSources, safeEmbed } from '../src/v2/player-sources.js';
const params = (extra = {}) => new URLSearchParams({ contentId: '258687', imdb: 'tt0816692', ...extra });
const fallback = () => fallbackSources(params());
const live = [{ id: 'alloha', embedUrl: 'https://player.example/?movie=public-id' }, { id: 'hdvb', embedUrl: 'https://hdvb.example/movie/iframe' }];

test('only HTTPS iframe URLs without userinfo are accepted', () => {
  for (const url of ['javascript:alert(1)', 'http://example.com', 'https://user:pass@example.com', null]) assert.equal(safeEmbed(url), null);
  assert.equal(safeEmbed('https://example.com/embed'), 'https://example.com/embed');
});

test('direct Alloha comes first, then VidSrc and 2Embed', () => {
  const sources = mergeSources(live, fallback());
  assert.deepEqual(sources.map(source => source.id), ['alloha', 'vidsrc', '2embed', 'kodik', 'hdvb']);
  assert.equal(sources.find(s => s.id === 'alloha').embedUrl, live[0].embedUrl);
  assert(fallback().every(s => !s.embedUrl || !/[?&]token=/.test(s.embedUrl)));
});

test('uses current documented VidSrc domain instead of stale API URLs', () => {
  const sources = mergeSources([{ id: 'vidsrc', embedUrl: 'https://vidsrc.me/old' }], fallback());
  assert.equal(sources.find(s => s.id === 'vidsrc').embedUrl, 'https://vidsrc.sh/embed/movie/tt0816692');
});

test('matches season and episode across series players', () => {
  const sources = fallbackSources(params({ contentId: '915196', imdb: 'tt4574334', type: 'serial', season: '2', episode: '3' }));
  assert.equal(sources.find(s => s.id === 'vidsrc').embedUrl, 'https://vidsrc.sh/embed/tv/tt4574334/2/3');
  assert(sources.find(source => source.id === 'kodik').embedUrl.endsWith('&season=2&episode=3'));
  assert.equal(sources.find(source => source.id === '2embed').embedUrl, 'https://www.2embed.cc/embedtv/tt4574334&s=2&e=3');
});

test('4K requires actual resolution metadata, not HD/BDRip labels or rating', () => {
  const unknown = mergeSources([{ ...live[0], quality: '4K', badge: 'HD' }], fallback());
  assert(unknown.every(s => !s.qualityLabel));
  const data = { sources: { alloha: { resolutions: [1440, 2160, '2160', 0, 'garbage'], checkedAt: '2026-12-01T00:00:00Z' } } };
  const alloha = mergeSources(live, fallback(), data).find(s => s.id === 'alloha');
  assert.equal(alloha.maxResolution, 2160);
  assert.deepEqual(alloha.resolutions, [2160, 1440]);
  assert.equal(alloha.qualityLabel, '4K · каталог');
  assert.match(alloha.description, /Провайдер указывает до 2160p/);
});

test('a server-side 404 does not demote a direct Alloha player in the browser', () => {
  const data = { sources: { alloha: { resolutions: [2160], check: { ok: false, httpStatus: 404 } } } };
  const sources = mergeSources(live, fallback(), data);
  assert.equal(sources[0].id, 'alloha');
  const alloha = sources.find(s => s.id === 'alloha');
  assert(alloha.embedUrl);
  assert.equal(alloha.qualityLabel, '4K · каталог');
  assert.equal(alloha.warning, '');
  assert.equal(mergeSources(live, fallback(), data, 'vidsrc')[0].id, 'vidsrc');
});

test('retired embeds cannot return through the old API or a stored preference', () => {
  const stale = [
    { id: 'kinodivbox', embedUrl: 'https://example.org/iframe' },
    { id: 'alloha', embedUrl: 'https://kinodivbox.github.io/iframe?id=1&player=Alloha' },
    { id: 'hdvb', via: 'kinodivbox', embedUrl: 'https://example.org/iframe' },
    { id: 'collaps', embedUrl: 'https://api.namy.ws/embed/kp/1' },
    { id: 'multiembed', embedUrl: 'https://multiembed.mov/?video_id=tt0816692' },
    { id: 'trailer', embedUrl: 'https://api.atomics.ws/embed/trailer-kp/1' },
  ];
  const sources = mergeSources(stale, fallback(), {}, 'kinodivbox');
  assert.deepEqual(sources.map(source => source.id), ['vidsrc', '2embed', 'kodik']);
  assert.equal(mergeSources(live, fallback(), {}, 'kinodivbox')[0].id, 'alloha');
});

test('datacenter restrictions do not blacklist public sources for every viewer', () => {
  for (const httpStatus of [403, 429, 404, 410, null]) {
    const sources = mergeSources([], fallback(), { sources: { vidsrc: { check: { ok: false, httpStatus } } } });
    assert.equal(sources[0].id, 'vidsrc');
    if (![404, 410].includes(httpStatus)) {
      assert.equal(sources[0].warning, 'Проверка ограничена');
      assert.match(sources[0].description, /Это не доказывает/);
    }
  }
});

test('invalid IDs and unsupported stale providers do not create unsafe embeds', () => {
  assert.deepEqual(fallbackSources(new URLSearchParams({ contentId: '<script>' })), []);
  assert.deepEqual(mergeSources([{ id: 'alloha', embedUrl: 'javascript:bad' }, { id: 'vidsrc2', embedUrl: 'https://stale.example' }], []), []);
});

test('metadata TMDB mapping enables documented sources without inventing an ID', () => {
  const sources = fallbackSources(new URLSearchParams({ contentId: '258687' }), { tmdb: 157336 });
  assert.equal(sources.find(s => s.id === 'vidsrc').embedUrl, 'https://vidsrc.sh/embed/movie/157336');
});

test('API failure and partial metadata are handled without rejecting the page', async () => {
  const { loadPlayerSources } = await import('../src/v2/player-sources.js?failure-test');
  const data = await loadPlayerSources(params(), { assetUrl: p => p,
    fetch: async () => { throw new Error('offline'); }, apiFetch: async () => { throw new Error('offline'); } });
  assert.equal(data.resolverAvailable, false);
  assert.equal(data.sources[0].id, 'vidsrc');
  assert(!data.sources.some(source => source.id === 'alloha'));
});

test('runtime combines server embeds, public metadata, and episode selection', async () => {
  const { loadPlayerSources } = await import('../src/v2/player-sources.js?live-test');
  const data = await loadPlayerSources(params({ type: 'series', season: '3', episode: '2' }), {
    assetUrl: p => p,
    fetch: async () => new Response(JSON.stringify({ items: { '258687': { sources: { alloha: { resolutions: [2160] } } } },
      providerChecks: { alloha: { ok: false, httpStatus: 404, scope: 'sample-titles' } } })),
    apiFetch: async () => new Response(JSON.stringify({ sources: live })),
  });
  assert.equal(data.resolverAvailable, true);
  const alloha = data.sources.find(s => s.id === 'alloha');
  assert.equal(new URL(alloha.embedUrl).searchParams.get('season'), '3');
  assert.equal(new URL(alloha.embedUrl).searchParams.get('episode'), '2');
  assert.equal(alloha.maxResolution, 2160);
  assert.equal(alloha.warning, '');
  assert.equal(data.sources[0].id, 'alloha');
});

test('missing IMDb mapping is filled only for a matching Kinopoisk title', async () => {
  const { loadPlayerSources } = await import('../src/v2/player-sources.js?lookup-test');
  const query = new URLSearchParams({ contentId: '915196', type: 'series', season: '2', episode: '3' });
  for (const kp of [915196, 12345]) {
    const result = await loadPlayerSources(query, {
      assetUrl: path => path,
      fetch: async () => Response.json({ items: {} }),
      apiFetch: async path => path === '/api/kp_info2?id=915196'
        ? Response.json({ kinopoisk_id: kp, imdb_id: 'tt4574334' }) : Response.json({ sources: live }),
    });
    assert.equal(result.sources[0].id, 'alloha');
    const vidSrc = result.sources.find(source => source.id === 'vidsrc');
    if (kp === 915196) assert.equal(vidSrc.embedUrl, 'https://vidsrc.sh/embed/tv/tt4574334/2/3');
    else assert.equal(vidSrc, undefined);
  }
});
