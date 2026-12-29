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

test('Privacy settings share the notice preference, remember opt-out and follow changes from other tabs', async () => {
  process.env.NEXT_PUBLIC_GA_ID = 'G-TEST';
  const ga = await import('../lib/analytics.ts?privacy');
  const saved = new Map();
  const key = 'guo-analytics-v1';
  const scripts = [];
  globalThis.window = {};
  globalThis.document = {referrer:'', createElement:()=>({}),head:{appendChild:s=>scripts.push(s)}};
  globalThis.location = new URL('https://store.example/tai-khoan#quyen-rieng-tu');
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>saved.get(k)??null,
    setItem:(k,v)=>saved.set(k,v),
  }});
  const changes = [];
  const stop = ga.subscribeAnalytics(()=>changes.push(ga.getAnalyticsPreference().allowed));
  try {
    ga.restoreAnalyticsPreference();
    assert.equal(ga.getAnalyticsPreference().allowed,null);
    assert.equal(window.dataLayer,undefined);
    ga.saveAnalyticsPreference(false);
    assert.equal(saved.get(key),'no');
    assert.equal(window.dataLayer,undefined);
    ga.saveAnalyticsPreference(true);
    assert.equal(saved.get(key),'yes');
    assert.equal(window['ga-disable-G-TEST'],false);
    const before=window.dataLayer.length;
    saved.set(key,'no');
    ga.restoreAnalyticsPreference({key:'cart'});
    assert.equal(ga.getAnalyticsPreference().allowed,true);
    ga.restoreAnalyticsPreference({key});
    assert.equal(window['ga-disable-G-TEST'],true);
    ga.trackLead('order');
    assert.equal(window.dataLayer.length,before+1); // Consent update only.
    assert.equal(window.dataLayer.at(-1)[0],'consent');
    ga.restoreAnalyticsPreference();
    saved.clear();
    ga.restoreAnalyticsPreference({key:null});
    assert.deepEqual(changes,[null,false,true,false,null]);
    assert.equal(scripts.length,1);
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('storage blocked')}});
    ga.saveAnalyticsPreference(false);
    assert.deepEqual(ga.getAnalyticsPreference(),{allowed:false,persisted:false});
  } finally {
    stop();
    if(storage) Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  }
});
