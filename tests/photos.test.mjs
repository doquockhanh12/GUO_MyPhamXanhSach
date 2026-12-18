import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));
const catalog = read('catalog.json');
const sources = read('photo-sources.json');

test('All product and variant photos are bundled and have a source', () => {
  const used = new Set();
  for (const product of catalog) {
    assert.ok(product.images.length, 'Missing cover for ' + product.id);
    for (const src of [...product.images, ...product.variants.map(v => v.image)]) {
      assert.match(src, /^\/products\/[\w-]+\.(?:webp|png|jpe?g)$/i);
      if (used.has(src)) continue;
      const file = statSync(new URL('../public' + src, import.meta.url));
      assert.ok(file.isFile() && file.size > 0, src);
      assert.equal(new URL(sources[src]).protocol, 'https:', src);
      used.add(src);
    }
  }
  assert.deepEqual(used, new Set(Object.keys(sources)));
});

test('The two Body Oil bottle sizes and the Girly Time shades have distinct photos', () => {
  for (const id of ['42129', '44363']) {
    const { variants } = catalog.find(p => p.id === id);
    assert.equal(new Set(variants.map(v => v.image)).size, variants.length);
  }
});
