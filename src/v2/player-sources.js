// Public embed templates only. Authenticated providers are resolved by the API.
export const PLAYER_NAMES = {
  auto: 'Автоматически', alloha: 'Alloha', collaps: 'Collaps', hdvb: 'HDVB',
  kodik: 'Kodik', vidsrc: 'VidSrc', multiembed: 'MultiEmbed',
  '2embed': '2Embed', kinodivbox: 'KinoDivBox', trailer: 'Трейлер',
};

export function safeEmbed(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

export function fallbackSources(params, item = {}) {
  const raw = params.get('contentId') || '';
  const kp = /^\d{1,12}$/.test(raw) ? raw : '';
  const imdb = /^tt\d+$/i.test(params.get('imdb') || raw) ? (params.get('imdb') || raw) : item.imdb;
  const tmdb = /^\d+$/.test(params.get('tmdb') || '') ? params.get('tmdb') : item.tmdb;
  const id = imdb || tmdb;
  const tv = /^(tv|series|serial)$/.test(params.get('type') || '');
  const season = Math.max(1, Number(params.get('season')) || 1);
  const episode = Math.max(1, Number(params.get('episode')) || 1);
  const out = [];
  const add = (sourceId, embedUrl) => out.push({ id: sourceId, label: PLAYER_NAMES[sourceId], embedUrl });
  if (kp || id) add('alloha', kp ? `https://kinodivbox.github.io/iframe?id=${kp}&player=Alloha` : null);
  if (kp) out.at(-1).via = 'kinodivbox';
  if (kp) {
    add('collaps', `https://api.namy.ws/embed/kp/${kp}${tv ? `?season=${season}&episode=${episode}` : ''}`);
    add('hdvb', `https://kinodivbox.github.io/iframe?id=${kp}&player=HDVB`);
    out.at(-1).via = 'kinodivbox';
    add('kodik', `https://kodikplayer.com/find-player?kinopoiskID=${kp}${tv ? `&season=${season}&episode=${episode}` : ''}`);
  }
  if (id) {
    add('vidsrc', `https://vidsrc.sh/embed/${tv ? 'tv' : 'movie'}/${encodeURIComponent(id)}${tv ? `/${season}/${episode}` : ''}`);
    // Do not invent TV episode formats for movie-only templates.
    if (!tv && imdb) {
      add('multiembed', `https://multiembed.mov/?video_id=${encodeURIComponent(imdb)}`);
      add('2embed', `https://www.2embed.cc/embed/${encodeURIComponent(imdb)}`);
    }
  }
  if (kp) {
    add('kinodivbox', `https://kinodivbox.github.io/iframe?id=${kp}&player=Collaps`);
    add('trailer', `https://api.atomics.ws/embed/trailer-kp/${kp}`);
  }
  return out;
}

export function sourceDescription(source) {
  const parts = [];
  if (source.via === 'kinodivbox') parts.push('Прямой API не ответил: резервное подключение через KinoDivBox. Внутри резервного окна также можно выбрать другой источник.');
  if (!source.embedUrl) parts.push('Для подключения нужен ответ прежнего API. Сейчас он недоступен; выберите другой источник или обновите страницу.');
  else if (source.check?.ok === false && !contentMissing(source)) parts.push(`Сервер проверки не получил доступ${source.check.httpStatus ? ` (HTTP ${source.check.httpStatus})` : ''}. Это не доказывает, что плеер недоступен в вашей сети; можно попробовать вручную.`);
  else if (source.check?.ok === false) parts.push(`${source.check.scope === 'sample-titles' ? 'На проверенных фильмах' : 'При последней проверке'} плеер не открылся${source.check.httpStatus ? ` (HTTP ${source.check.httpStatus})` : ''}. Можно попробовать вручную или сменить источник.`);
  else parts.push('Загрузка iframe не подтверждает воспроизведение фильма.');
  if (source.maxResolution) parts.push(`Провайдер указывает до ${source.maxResolution}p для этого фильма; качество и озвучка выбираются внутри плеера.`);
  else parts.push('Качество для этого фильма не подтверждено; доступные разрешения смотрите в настройках самого плеера.');
  if (source.metadataCheckedAt) parts.push(`Данные провайдера: ${source.metadataCheckedAt.slice(0, 10)}.`);
  if (source.id === 'trailer') parts.push('Это трейлер, не полный фильм.');
  return parts.join(' ');
}

function contentMissing(source) {
  return source.check?.ok === false && [200, 404, 410].includes(source.check.httpStatus);
}

export function orderPlayerSources(list, preferred = 'auto') {
  const order = ['alloha', 'collaps', 'hdvb', 'kodik', 'vidsrc', 'multiembed', '2embed', 'kinodivbox', 'trailer'];
  // Public providers also return 404/410 for datacenter IPs. Treat their probes as
  // advisory; only demote failed authenticated resolvers, keeping public fallback stable.
  const score = s => !s.embedUrl ? 400 : s.id === 'trailer' ? 300 : contentMissing(s) && ['alloha', 'hdvb'].includes(s.id) ? 200 : s.id === preferred ? -1 : s.via === 'kinodivbox' ? 100 : order.indexOf(s.id);
  return [...list].sort((a, b) => score(a) - score(b));
}

export function mergeSources(live, fallback, item = {}, preferred = 'auto') {
  const liveList = Array.isArray(live) ? live : [];
  // Keep documented templates current instead of trusting stale API templates.
  const supported = new Set(Object.keys(PLAYER_NAMES));
  const sources = new Map();
  for (const source of liveList) {
    if (!source || !supported.has(source.id)) continue;
    const embedUrl = safeEmbed(source.embedUrl);
    if (embedUrl) sources.set(source.id, { id: source.id, label: PLAYER_NAMES[source.id], embedUrl });
  }
  for (const source of fallback) {
    if ((source.embedUrl && !['alloha', 'hdvb'].includes(source.id)) || !sources.has(source.id)) sources.set(source.id, { ...source });
  }
  const list = [...sources.values()].map(source => {
    const metadata = item.sources?.[source.id];
    const resolutions = [...new Set((metadata?.resolutions || []).map(Number).filter(n => Number.isInteger(n) && n >= 144 && n <= 4320))].sort((a, b) => b - a);
    const maxResolution = resolutions[0] || null;
    const check = metadata?.check || null;
    const enriched = { ...source, resolutions, maxResolution, check,
      metadataCheckedAt: metadata?.checkedAt || null,
      qualityLabel: maxResolution >= 2160 ? '4K · каталог' : maxResolution ? `${maxResolution}p · каталог` : '',
      warning: !source.embedUrl ? 'API недоступен' : check?.ok === false ? contentMissing({ check }) ? 'Не открылся при проверке' : 'Проверка ограничена' : source.via === 'kinodivbox' ? 'Резерв · KinoDivBox' : '',
    };
    enriched.description = sourceDescription(enriched);
    return enriched;
  });
  return orderPlayerSources(list, preferred);
}

let metadataPromise;
export async function loadPlayerSources(params, { apiFetch, assetUrl, fetch: fetcher = globalThis.fetch }) {
  if (!metadataPromise) metadataPromise = fetcher(assetUrl('player-metadata.json'), { signal: AbortSignal.timeout(3500) })
    .then(r => { if (!r.ok) throw new Error('metadata unavailable'); return r.json(); })
    .catch(() => { metadataPromise = null; return { items: {} }; });
  const [metadata, live] = await Promise.all([
    metadataPromise,
    apiFetch(`/api/player?${params}`, { signal: AbortSignal.timeout(3000) })
      .then(async r => r.ok ? (await r.json()).sources : []).catch(() => []),
  ]);
  const saved = metadata.items?.[params.get('contentId')] || {};
  const item = { ...saved, sources: { ...saved.sources } };
  for (const [id, check] of Object.entries(metadata.providerChecks || {})) {
    if (!item.sources[id]?.check) item.sources[id] = { ...item.sources[id], check };
  }
  const sources = mergeSources(live, fallbackSources(params, item), item);
  if (/^(tv|series|serial)$/.test(params.get('type') || '')) {
    const alloha = sources.find(s => s.id === 'alloha' && s.embedUrl);
    if (alloha && alloha.via !== 'kinodivbox') {
      const url = new URL(alloha.embedUrl);
      url.searchParams.set('season', String(Math.max(1, Number(params.get('season')) || 1)));
      url.searchParams.set('episode', String(Math.max(1, Number(params.get('episode')) || 1)));
      alloha.embedUrl = url.href;
    }
  }
  return { sources, resolverAvailable: Array.isArray(live) && live.length > 0 };
}
