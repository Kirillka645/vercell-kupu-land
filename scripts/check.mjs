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
console.log(`Checks passed: JavaScript syntax, ${catalog.items.length} unique titles, relative assets, credential patterns.`);
