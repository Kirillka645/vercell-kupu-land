import { mkdir, readFile, writeFile, cp, access } from 'node:fs/promises';
const out = new URL('../dist/', import.meta.url);
await mkdir(out, { recursive: true });
await cp(new URL('../public/', import.meta.url), out, { recursive: true });
await cp(new URL('../src/design-system/', import.meta.url), new URL('design-system/', out), { recursive: true });
for (const name of ['app.js', 'app.css', 'cinema.css', 'showcase.js', 'adapters.js', 'store.js', 'data.js', 'admin-ui.js', 'tv-channels.js', 'platform.js', 'static-catalog.js', 'player-sources.js']) {
  const sourceName = name === 'data.js' ? 'catalog-data.js' : name === 'admin-ui.js' ? 'public-admin.js' : name;
  let text = await readFile(new URL(`../src/v2/${sourceName}`, import.meta.url), 'utf8');
  if (name === 'app.js' || name === 'admin-ui.js') {
    text = `import { routeLocation, routerHistory, assetUrl } from './platform.js';\n` + text;
    text = text.replaceAll('location.pathname', 'routeLocation.pathname').replaceAll('location.search', 'routeLocation.search')
      .replaceAll('history.pushState', 'routerHistory.pushState').replaceAll('history.replaceState', 'routerHistory.replaceState');
    text = text.replaceAll("'/favicon.svg'", "assetUrl('favicon.svg')");
  }
  if (name === 'app.js') {
    text = text.replace("${link('/legacy/', 'Классика')}", '');
    text = text.replaceAll('Войди в аккаунт — перенесём список и прогресс на все устройства.', 'Список сохранён в этом браузере. Создай резервную копию для переноса.');
    text = text.replaceAll('Гостевой список хранится локально. После входа объединим с облаком.', 'Список хранится локально. Резервная копия позволяет перенести его в другой браузер.');
    text = text.replaceAll('Войди, чтобы синхронизировать', 'Резервная копия библиотеки');
  }
  if (name === 'app.css') text = text.replace('"/design-system/tokens.css"', '"./design-system/tokens.css"');
  if (name === 'tv-channels.js') {
    text = text.replace(/(['"`])\/assets\/tv-catalog\.json\1/g, "assetUrl('tv-catalog.json')");
    text = text.replace(/fetch\((`\/api\/[^`]+`|'\/api\/[^']+'|"\/api\/[^\"]+")/g, 'fetch(apiUrl($1)');
  }
  await writeFile(new URL(name, out), text);
}
let html = await readFile(new URL('../src/v2/index.html', import.meta.url), 'utf8');
html = html.replaceAll('https://kupuland.vercel.app/', 'https://kirillka645.github.io/vercell-kupu-land/');
html = html.replaceAll('href="/', 'href="./').replaceAll('src="/', 'src="./');
html = html.replace('<link rel="stylesheet" href="./app.css">', '<link rel="stylesheet" href="./app.css">\n<link rel="stylesheet" href="./cinema.css">');
await writeFile(new URL('index.html', out), html);
await writeFile(new URL('404.html', out), '<!doctype html><meta charset="utf-8"><script>const b="/vercell-kupu-land/";location.replace(b+"#"+location.pathname.slice(b.length-1)+location.search)</script>');
await writeFile(new URL('.nojekyll', out), '');
await writeFile(new URL('robots.txt', out), 'User-agent: *\nAllow: /\n');
await access(new URL('catalog.json', out));
console.log('Built static GitHub Pages site.');
