import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { localArt, selectShowcase, tagline } from '../src/v2/showcase.js';

const assets = new URL('../public/', import.meta.url);
const sample = Array.from({ length: 20 }, (_, index) => ({ id: index + 1, poster: 'cover', backdrop: 'frame' }));

test('editorial choices take precedence over an updated snapshot order', () => {
  const items = [...sample, { id: 409424 }, { id: '258687' }];
  const { featured, popular } = selectShowcase(items);
  assert.equal(featured[0].id, '258687');
  assert.equal(popular[0].id, 409424);
  assert.ok(tagline(featured[0].id));
  assert.equal(featured.length, 5);
  assert.equal(popular.length, 12);
  assert.equal(items[0], sample[0]);
});

test('missing and duplicate titles do not create dead slides or repeat entries', () => {
  const items = [null, {}, ...sample, ...sample, { ...sample[0], id: '1' }];
  const { featured, popular } = selectShowcase(items);
  assert.equal(new Set(featured.map(item => String(item.id))).size, 5);
  assert.equal(new Set(popular.map(item => String(item.id))).size, 12);
  assert.deepEqual(selectShowcase([]), { featured: [], popular: [] });
  assert.equal(localArt(999, 'poster'), '');
});

test('the cover and all curated assets used in the snapshot are available', async () => {
  const { items } = JSON.parse(await readFile(new URL('catalog.json', assets), 'utf8'));
  const { featured, popular } = selectShowcase(items);
  for (const item of [...featured, ...popular]) {
    for (const kind of ['scene', 'poster']) {
      const local = localArt(item.id, kind);
      if (local) await access(new URL(local, assets));
    }
  }
  const card = await readFile(new URL('social-preview.png', assets));
  assert.equal(card.toString('ascii', 1, 4), 'PNG');
  assert.equal(card.readUInt32BE(16), 1280);
  assert.equal(card.readUInt32BE(20), 640);
  assert.ok(card.length < 1_000_000);
});
