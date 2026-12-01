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

test('restores original providers without publishing API credentials', () => {
  const sources = mergeSources(live, fallback());
  for (const id of ['alloha', 'collaps', 'hdvb', 'kodik', 'vidsrc', 'multiembed', '2embed', 'kinodivbox', 'trailer']) assert(sources.some(s => s.id === id), id);
  assert.equal(sources.find(s => s.id === 'alloha').embedUrl, live[0].embedUrl);
  assert(fallback().every(s => !s.embedUrl || !/[?&]token=/.test(s.embedUrl)));
});

test('uses current documented VidSrc domain instead of stale API URLs', () => {
  const sources = mergeSources([{ id: 'vidsrc', embedUrl: 'https://vidsrc.me/old' }], fallback());
  assert.equal(sources.find(s => s.id === 'vidsrc').embedUrl, 'https://vidsrc.sh/embed/movie/tt0816692');
});

test('passes series identifiers and episodes, omits movie-only embeds', () => {
  const sources = fallbackSources(params({ contentId: '915196', imdb: 'tt4574334', type: 'serial', season: '2', episode: '3' }));
  assert.equal(sources.find(s => s.id === 'vidsrc').embedUrl, 'https://vidsrc.sh/embed/tv/tt4574334/2/3');
  assert(sources.find(s => s.id === 'collaps').embedUrl.endsWith('?season=2&episode=3'));
  assert(!sources.some(s => s.id === '2embed' || s.id === 'multiembed'));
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

test('a known broken preferred source is visible but never selected automatically', () => {
  const data = { sources: { alloha: { resolutions: [2160], check: { ok: false, httpStatus: 404 } } } };
  const sources = mergeSources(live, fallback(), data, 'alloha');
  assert.notEqual(sources[0].id, 'alloha');
  const alloha = sources.find(s => s.id === 'alloha');
  assert(alloha.embedUrl);
  assert.equal(alloha.qualityLabel, '4K · каталог');
  assert.match(alloha.description, /HTTP 404/);
});

test('unreachable API does not remove Alloha or break public fallback players', () => {
  const sources = mergeSources([], fallback());
  assert.equal(sources[0].id, 'collaps');
  assert.equal(new URL(sources.find(s => s.id === 'alloha').embedUrl).searchParams.get('player'), 'Alloha');
  assert.match(sources.find(s => s.id === 'alloha').warning, /KinoDivBox/);
  assert(sources.filter(s => s.embedUrl).length >= 6);
});

test('datacenter restrictions do not blacklist public sources for every viewer', () => {
  for (const httpStatus of [403, 429, 404, 410, null]) {
    const sources = mergeSources([], fallback(), { sources: { collaps: { check: { ok: false, httpStatus } } } });
    assert.equal(sources[0].id, 'collaps');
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
  assert.equal(data.sources[0].id, 'collaps');
  assert(data.sources.some(s => s.id === 'alloha'));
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
  assert.match(alloha.description, /На проверенных фильмах/);
  assert.notEqual(data.sources[0].id, 'alloha');
});
