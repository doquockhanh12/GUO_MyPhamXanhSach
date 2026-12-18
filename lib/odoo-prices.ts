import 'server-only';
import catalog from '@/data/catalog.json';
import {odooApi} from '@/lib/odoo';
import type {Product, Variant} from '@/lib/types';

const local = catalog as Product[];
const codes = local.flatMap(product => product.variants.map(variant => variant.id));
const priceFields = ['default_code', 'list_price', 'currency_id', 'sale_ok', 'active'];
const stockFields = ['is_storable', 'free_qty'];

type Template = {
  default_code: string;
  list_price: number;
  currency_id: [number, string];
  sale_ok: boolean;
  active: boolean;
  is_storable?: boolean;
  free_qty?: number;
};
type Mode = 'auto' | 'required' | 'off';
// Missing entries are unverified. "catalogue" is not a synthetic quantity.
type Stock = Map<string, number | 'catalogue'>;
type Observation = {variant: Variant; tracked: boolean; until: number};

function mode(): Mode {
  const setting = process.env.ODOO_STOCK_MODE?.trim().toLowerCase();
  return setting === 'off' || setting === 'required' ? setting : 'auto';
}

function isValidPrice(record?: Template | null): record is Template {
  return !!record && record.currency_id?.[1] === 'VND' &&
    typeof record.active === 'boolean' && typeof record.sale_ok === 'boolean' &&
    Number.isSafeInteger(record.list_price) && record.list_price > 0 &&
    Number.isSafeInteger(record.list_price * 99 * 50);
}

// Odoo 20 calculates free_qty per template from its variants. GUO imports one
// template per SKU. Zero on an untracked item has no inventory meaning.
function available(record: Template, setting: Mode, priceOnly: boolean) {
  if (setting === 'off') return 'catalogue';
  if (record.is_storable === true) {
    const free = record.free_qty;
    if (typeof free === 'number' && Number.isFinite(free) && Number.isSafeInteger(Math.floor(free))) {
      return Math.max(0, Math.floor(free));
    }
  } else if (setting === 'auto' && (record.is_storable === false || priceOnly)) {
    return 'catalogue';
  }
}

function snapshot(rows: Template[], setting: Mode, previous: Map<string, Observation>, attempted = true) {
  const now = Date.now();
  const templates = new Map<string, Template | null>();
  const stock: Stock = new Map();
  for (const row of rows) {
    if (typeof row?.default_code !== 'string') continue;
    // A duplicate reference is ambiguous even when both prices happen to match.
    templates.set(row.default_code, templates.has(row.default_code) ? null : row);
  }
  const priceOnly = !rows.some(row => row && ('is_storable' in row || 'free_qty' in row));
  const stockReadable = attempted && setting !== 'off' ? codes.some(code => {
    const record = templates.get(code);
    return typeof record?.is_storable === 'boolean' && Number.isFinite(record.free_qty);
  }) : null;
  let synced = 0, stockSynced = 0;
  const catalogue = local.map(product => ({
    ...product,
    variants: product.variants.map((variant): Variant => {
      const last = previous.get(variant.id);
      const fallback = last && last.until > now ? last.variant : variant;
      const record = templates.get(variant.id);
      if (!isValidPrice(record)) {
        if (!attempted && setting !== 'required') stock.set(variant.id, 'catalogue');
        return fallback;
      }
      synced++;
      // A sudden loss of stock fields must not reopen a previously tracked SKU.
      const level = priceOnly && last?.tracked && setting !== 'off'
        ? undefined : available(record, setting, priceOnly);
      const price = record.list_price;
      const originalPrice = variant.originalPrice && variant.originalPrice > price ? variant.originalPrice : null;
      let status = fallback.status;
      if (level !== undefined) {
        stock.set(variant.id, level);
        if (typeof level === 'number') stockSynced++;
        status = level === 'catalogue' ? variant.status : level > 0 ? 'Còn hàng' : 'Hết hàng';
      }
      if (!record.active || !record.sale_ok) status = 'Hết hàng';
      const result = {...variant, price, originalPrice, status};
      // Fall back only for display. Checkout accepts a fresh, valid reading only.
      if (level !== undefined) previous.set(variant.id, {
        variant: result, tracked: typeof level === 'number', until: now + 15 * 60_000,
      });
      return result;
    }),
  }));
  return {
    catalogue, stock,
    status: {
      source: synced === codes.length ? 'odoo' : synced > 0 ? 'partial' : 'local',
      synced, stockReadable, stockSynced, total: codes.length,
      checkedAt: attempted ? new Date(now).toISOString() : null,
    },
  };
}

async function readRows(setting: Mode): Promise<Template[]> {
  const api = odooApi(process.env.ODOO_PRICES_API_KEY?.trim() || undefined);
  if (!api) return [];
  const signal = AbortSignal.timeout(5500);
  const search = (fields: string[]) => fetch(new URL('/json/2/product.template/search_read', api.site), {
    method: 'POST',
    headers: api.headers,
    body: JSON.stringify({
      domain: [['default_code', 'in', codes]],
      fields,
      context: {active_test: false},
    }),
    cache: 'no-store', redirect: 'error', signal,
  });
  const withStock = setting !== 'off';
  let response = await search(withStock ? [...priceFields, ...stockFields] : priceFields);
  // Older databases or restricted API users may expose only the price fields.
  if (withStock && [400, 403, 422].includes(response.status)) {
    response = await search(priceFields);
  }
  if (!response.ok) throw new Error('Odoo read failed');
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error('Invalid Odoo response');
  return rows;
}

type Snapshot = ReturnType<typeof snapshot>;
type Cache = {
  source: string;
  previous: Map<string, Observation>;
  value?: Snapshot;
  until?: number;
  pending?: Promise<Snapshot>;
};
let cache: Cache | undefined;

async function readSnapshot(fresh = false) {
  const setting = mode();
  if (!(process.env.ODOO_PRICES_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim()) || !process.env.ODOO_URL) {
    return snapshot([], setting, new Map(), false);
  }
  const source = JSON.stringify([process.env.ODOO_URL, process.env.ODOO_DB, setting]);
  if (cache?.source !== source) cache = {source, previous: new Map()};
  const current = cache;
  if (current.pending) return current.pending;
  if (!fresh && current.value && (current.until ?? 0) > Date.now()) return current.value;
  current.pending = readRows(setting)
    .then(rows => snapshot(rows, setting, current.previous))
    .catch(() => {
      console.warn('[GUO prices] Odoo unavailable. Orders require fresh validation.');
      return snapshot([], setting, current.previous);
    })
    .then(value => {
      current.value = value;
      current.until = Date.now() + 60_000;
      return value;
    })
    .finally(() => { current.pending = undefined; });
  return current.pending;
}

export async function getPriceSnapshot() {
  const {catalogue, status} = await readSnapshot();
  return {catalogue, status};
}

export async function getCatalog(): Promise<Product[]> {
  return (await getPriceSnapshot()).catalogue;
}

// No stock number or threshold is part of the public snapshot or checkout errors.
type StockIssue = 'INVENTORY_UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';
export async function getCheckoutSnapshot() {
  const {catalogue, stock} = await readSnapshot(true);
  return {
    catalogue,
    checkStock(variant: Variant, quantity: number): StockIssue | undefined {
      const free = stock.get(variant.id);
      if (free === undefined) return 'INVENTORY_UNAVAILABLE';
      if (variant.status !== 'Còn hàng') return 'OUT_OF_STOCK';
      if (typeof free === 'number' && quantity > free) return 'INSUFFICIENT_STOCK';
    },
  };
}
