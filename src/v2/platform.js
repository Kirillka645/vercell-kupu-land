// Static-host support. No API credentials belong in the browser bundle.
export const API_ORIGIN = 'https://kupuland.vercel.app';
export const routeLocation = {
  get pathname() { return (location.hash.slice(1).split('?')[0] || '/'); },
  get search() { const p = location.hash.indexOf('?'); return p < 0 ? '' : location.hash.slice(p); },
};
export const routeHref = (path) => `${location.pathname}#${path}`;
export const routerHistory = {
  pushState(state, title, path) { history.pushState(state, title, path.startsWith('/') ? routeHref(path) : path); },
  replaceState(state, title, path) { history.replaceState(state, title, path.startsWith('/') ? routeHref(path) : path); },
};
export function apiUrl(path) { return new URL(path, API_ORIGIN).href; }
export function assetUrl(path) { return new URL(path.replace(/^\//, ''), import.meta.url).href; }
export function apiFetch(path, options = {}) {
  return fetch(apiUrl(path), { ...options, credentials: 'omit', signal: options.signal || AbortSignal.timeout(8000) });
}
function fixLinks() {
  for (const a of document.querySelectorAll('a[data-link][href^="/"]')) {
    if (a.dataset.routePath) continue;
    a.dataset.routePath = a.getAttribute('href');
    a.href = routeHref(a.dataset.routePath);
  }
}
new MutationObserver(fixLinks).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  const path = a.dataset.routePath || a.getAttribute('href');
  if (!path?.startsWith('/')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  routerHistory.pushState({ kupu: true }, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'instant' });
}, true);
addEventListener('hashchange', () => dispatchEvent(new PopStateEvent('popstate')));
