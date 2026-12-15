// Public embed templates only. Authenticated providers are resolved by the API.
export const DEFAULT_PLAYERS = {
  auto: 'Автоматически', alloha: 'Alloha', vidsrc: 'VidSrc', '2embed': '2Embed',
  kodik: 'Kodik',
};
export const PLAYER_NAMES = {
  ...DEFAULT_PLAYERS, hdvb: 'HDVB', collaps: 'Collaps', multiembed: 'MultiEmbed', trailer: 'Трейлер',
};

const playerOrder = Object.keys(PLAYER_NAMES).filter(id => id !== 'auto');
const retiredHosts = new Set([
  'kinodivbox.github.io', 'api.namy.ws', 'api.atomics.ws',
  'multiembed.mov', 'streamingnow.mov', 'vid1797312000.sevstar933krop.com',
]);
const isSeries = params => /^(tv|series|serial)$/.test(params.get('type') || '');
const episodeNumber = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 1;
const kinopoiskId = params => /^\d{1,12}$/.test(params.get('contentId')) ? params.get('contentId') : '';

export function safeEmbed(value) {
  try {
    const u = new URL(value);
    if (retiredHosts.has(u.hostname.replace(/\.$/, ''))) return null;
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

function externalId(params, item) {
  const imdb = [params.get('imdb'), params.get('contentId'), item.imdb].find(value => /^tt\d+$/i.test(value));
  return imdb || [params.get('tmdb'), item.tmdb].find(value => /^[1-9]\d*$/.test(value));
}

export function fallbackSources(params, item = {}) {
  const kp = kinopoiskId(params);
  const id = externalId(params, item);
  const tv = isSeries(params);
  const season = episodeNumber(params.get('season'));
  const episode = episodeNumber(params.get('episode'));
  const out = [];
  const add = (sourceId, embedUrl) => out.push({ id: sourceId, label: PLAYER_NAMES[sourceId], embedUrl });
  if (id) {
    add('vidsrc', `https://vidsrc.sh/embed/${tv ? 'tv' : 'movie'}/${encodeURIComponent(id)}${tv ? `/${season}/${episode}` : ''}`);
    add('2embed', tv ? `https://www.2embed.cc/embedtv/${id}&s=${season}&e=${episode}` : `https://www.2embed.cc/embed/${id}`);
  }
  if (kp) {
    add('kodik', `https://kodikplayer.com/find-player?kinopoiskID=${kp}${tv ? `&season=${season}&episode=${episode}` : ''}`);
  }
  return out;
}

export function sourceDescription(source) {
  const parts = [];
  if (source.check?.ok === false && !contentMissing(source)) parts.push(`Сервер проверки не получил доступ${source.check.httpStatus ? ` (HTTP ${source.check.httpStatus})` : ''}. Это не доказывает, что плеер недоступен в вашей сети; можно попробовать вручную.`);
  else if (source.check?.ok === false) parts.push(`${source.check.scope === 'sample-titles' ? 'На проверенных фильмах' : 'При последней проверке'} плеер не открылся${source.check.httpStatus ? ` (HTTP ${source.check.httpStatus})` : ''}. Можно попробовать вручную или сменить источник.`);
  if (source.maxResolution) parts.push(`Провайдер указывает до ${source.maxResolution}p. Доступное качество и озвучку смотрите в настройках плеера.`);
  else if (source.id !== 'trailer') parts.push('Качество и озвучку можно выбрать в настройках плеера.');
  if (source.metadataCheckedAt) parts.push(`Данные провайдера: ${source.metadataCheckedAt.slice(0, 10)}.`);
  if (source.id === 'trailer') parts.push('Это трейлер, не полный фильм.');
  return parts.join(' ');
}

function contentMissing(source) {
  return source.check?.ok === false && [200, 404, 410].includes(source.check.httpStatus);
}

export function orderPlayerSources(list, preferred = 'auto') {
  const score = source => source.id === preferred && source.id !== 'trailer' ? -1 : playerOrder.indexOf(source.id);
  return list.filter(source => playerOrder.includes(source.id) && safeEmbed(source.embedUrl))
    .sort((left, right) => score(left) - score(right));
}

export function mergeSources(live, fallback, item = {}, preferred = 'auto') {
  const liveList = Array.isArray(live) ? live : [];
  // Keep documented templates current instead of trusting stale API templates.
  const sources = new Map();
  for (const source of liveList) {
    if (!source || !playerOrder.includes(source.id) || source.via === 'kinodivbox') continue;
    const embedUrl = safeEmbed(source.embedUrl);
    if (embedUrl) sources.set(source.id, { id: source.id, label: PLAYER_NAMES[source.id], embedUrl });
  }
  for (const source of fallback) {
    if (source.embedUrl) sources.set(source.id, { ...source });
  }
  const list = [...sources.values()].map(source => {
    const metadata = item.sources?.[source.id];
    const resolutions = [...new Set((metadata?.resolutions || []).map(Number).filter(n => Number.isInteger(n) && n >= 144 && n <= 4320))].sort((a, b) => b - a);
    const maxResolution = resolutions[0] || null;
    const check = source.id === 'alloha' ? null : metadata?.check || null;
    const enriched = { ...source, resolutions, maxResolution, check,
      metadataCheckedAt: metadata?.checkedAt || null,
      qualityLabel: maxResolution >= 2160 ? '4K · каталог' : maxResolution ? `${maxResolution}p · каталог` : '',
      warning: check?.ok === false ? contentMissing({ check }) ? 'Не открылся при проверке' : 'Проверка ограничена' : '',
    };
    enriched.description = sourceDescription(enriched);
    return enriched;
  });
  return orderPlayerSources(list, preferred);
}

async function titleMetadata(params, metadata, apiFetch) {
  const kp = kinopoiskId(params);
  const saved = metadata.items?.[params.get('contentId')] || {};
  const item = { ...saved, sources: { ...saved.sources } };
  for (const [id, check] of Object.entries(metadata.providerChecks || {})) {
    if (!item.sources[id]?.check) item.sources[id] = { ...item.sources[id], check };
  }
  if (kp && !externalId(params, item)) {
    try {
      const response = await apiFetch(`/api/kp_info2?id=${kp}`, { signal: AbortSignal.timeout(2200) });
      const info = response.ok ? await response.json() : null;
      if (String(info?.kinopoisk_id) === kp) {
        item.imdb = info.imdb_id;
        item.tmdb = info.tmdb_id;
      }
    } catch {}
  }
  return item;
}

let metadataPromise;
export async function loadPlayerSources(params, { apiFetch, assetUrl, fetch: fetcher = globalThis.fetch }) {
  if (!metadataPromise) metadataPromise = fetcher(assetUrl('player-metadata.json'), { signal: AbortSignal.timeout(3500) })
    .then(r => { if (!r.ok) throw new Error('metadata unavailable'); return r.json(); })
    .catch(() => { metadataPromise = null; return { items: {} }; });
  const [item, live] = await Promise.all([
    metadataPromise.then(metadata => titleMetadata(params, metadata, apiFetch)),
    apiFetch(`/api/player?${params}`, { signal: AbortSignal.timeout(3000) })
      .then(async r => r.ok ? (await r.json()).sources : []).catch(() => []),
  ]);
  const sources = mergeSources(live, fallbackSources(params, item), item);
  if (isSeries(params)) {
    const alloha = sources.find(s => s.id === 'alloha' && s.embedUrl);
    if (alloha) {
      const url = new URL(alloha.embedUrl);
      url.searchParams.set('season', String(episodeNumber(params.get('season'))));
      url.searchParams.set('episode', String(episodeNumber(params.get('episode'))));
      alloha.embedUrl = url.href;
    }
  }
  return { sources, resolverAvailable: Array.isArray(live) && live.length > 0 };
}
