import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const variants = catalog.flatMap(p => p.variants);

test('Each variant has a unique reference, an image and a valid VND price', () => {
  assert.equal(catalog.length, 73);
  assert.equal(variants.length, 164);
  assert.equal(new Set(variants.map(v => v.id)).size, variants.length);
  for (const v of variants) {
    assert.ok(Number.isSafeInteger(v.price) && v.price > 0);
    assert.ok(existsSync(new URL('../public'+v.image, import.meta.url)));
  }
});

test('Analytics is opt-in and distinguishes products, topics and variants', async () => {
  process.env.NEXT_PUBLIC_GA_ID = 'G-TEST';
  const scripts = [];
  globalThis.document = {
    referrer: 'https://example.org/account?name=PRIVATE',
    createElement: () => ({}), head: {appendChild: script => scripts.push(script)},
  };
  globalThis.window = {};
  globalThis.location = new URL('https://store.example/?phone=PRIVATE');
  const ga = await import('../lib/analytics.ts');
  const oil = catalog.find(p => p.id === '42129');
  const [small, large] = oil.variants;
  ga.trackView(oil, small);
  assert.equal(scripts.length, 0);
  assert.equal(window.dataLayer, undefined);
  ga.setAnalyticsConsent(true);
  ga.trackView(oil, small);
  ga.trackView(oil, small);
  ga.trackVariant(oil, large);
  ga.trackInterest(oil, 'price');
  ga.trackInterest(oil, 'price');
  ga.trackInterest(oil, 'ingredients');
  ga.trackPriceTool('range_150k_300k');
  ga.trackPriority(oil, 'benefits');
  ga.trackLead('consultation');
  const events = key => window.dataLayer.filter(x => x[0] === 'event' && x[1] === key).map(x => x[2]);
  assert.equal(scripts.length, 1);
  assert.deepEqual(events('guo_product_view').map(x => x.guo_product), ['GUO-42129']);
  assert.deepEqual(events('view_item').map(x => x.items[0].item_id), [small.id, large.id]);
  assert.deepEqual(events('guo_interest').map(x => x.guo_topic), ['price','ingredients']);
  assert.equal(events('guo_price_tool')[0].guo_topic, 'range_150k_300k');
  assert.equal(events('guo_priority')[0].guo_topic, 'benefits');
  assert.equal(events('generate_lead')[0].guo_topic, 'consultation');
  assert.equal(events('purchase').length, 0);
  assert.ok(!JSON.stringify(window.dataLayer).includes('PRIVATE'));
  ga.setAnalyticsConsent(false);
  ga.trackLead('order');
  assert.equal(events('generate_lead').length, 1);
});
