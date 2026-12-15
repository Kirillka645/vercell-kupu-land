import { readdir, readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const out = new URL('../dist/', import.meta.url);
for (const entry of await readdir(out)) {
  if (!entry.endsWith('.js')) continue;
  const file = new URL(entry, out);
  const result = spawnSync(process.execPath, ['--check', fileURLToPath(file)], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${entry}: ${result.stderr}`);
  const text = await readFile(file, 'utf8');
  assert(!/(?:ghp_|vcp_)[A-Za-z0-9]{20,}/.test(text), `${entry}: credential found`);
}
const catalog = JSON.parse(await readFile(new URL('catalog.json', out), 'utf8'));
assert(catalog.items.length >= 50, 'Catalog is incomplete');
assert.equal(new Set(catalog.items.map((t) => String(t.id))).size, catalog.items.length, 'Duplicate IDs');
assert(catalog.items.every((t) => t.title && t.source !== 'offline-fallback'), 'Only real metadata may be published');
const html = await readFile(new URL('index.html', out), 'utf8');
for (const match of html.matchAll(/(?:src|href)="\.\/([^"?#]+)"/g)) await access(new URL(match[1], out));
assert(!/href="\/(?!\/)|src="\/(?!\/)/.test(html), 'Root assets break project Pages');
const preview = new URL('social-preview.png', out);
await access(preview);
for (const key of ['og:image', 'twitter:image']) {
  assert(html.includes(`"${key}" content="https://kirillka645.github.io/vercell-kupu-land/social-preview.png"`), `Missing ${key} preview`);
}
const metadataText = await readFile(new URL('player-metadata.json', out), 'utf8');
const metadata = JSON.parse(metadataText);
assert.equal(metadata.qualityScope, 'provider-catalog-not-playback');
assert(!/token_movie|[?&]token=|Bearer\s|"(?:embedUrl|iframe|token)"/.test(metadataText), 'Private provider data in metadata');
for (const item of Object.values(metadata.items)) for (const source of Object.values(item.sources || {})) {
  if (source.resolutions) assert(source.resolutions.every(n => Number.isInteger(n) && n >= 144 && n <= 4320));
  if (source.check) assert.equal(source.check.playbackVerified, false);
}
console.log(`Checks passed: JavaScript syntax, ${catalog.items.length} unique titles, relative assets, credential patterns.`);
