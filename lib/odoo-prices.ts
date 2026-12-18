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
  x_guo_stock_stop?: number;
  x_guo_stock_state?: 'out' | 'low' | 'in' | false;
};
type Mode = 'auto' | 'required' | 'off';
// Missing entries are unverified. "catalogue" is not a synthetic quantity.
type Stock = Map<string, number | 'catalogue'>;
type Observation = {variant: Variant; tracked: boolean; held: boolean; until: number};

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

function wholeUnits(value: unknown) {
  if (typeof value !== 'number') return;
  const units = Math.floor(value);
  if (Number.isSafeInteger(units)) return Math.max(0, units);
}

function hasStockState(record?: Template | null) {
  const state = record?.x_guo_stock_state;
  if (record?.is_storable === false) return state === false;
  return record?.is_storable === true && (state === 'out' || state === 'low' || state === 'in');
}

// GUO imports one template per SKU. Untracked zeroes have no inventory meaning.
// A missing custom field on a legacy database defaults to zero. If we already
// observed a hold, losing the field cannot silently release that stock.
function available(record: Template, setting: Mode, priceOnly: boolean, last?: Observation) {
  if (setting === 'off') return 'catalogue';
  if (priceOnly && last?.tracked) return;
  if (record.x_guo_stock_state !== undefined && !hasStockState(record)) return;
  if (record.is_storable === true) {
    if (last?.held && record.x_guo_stock_stop === undefined) return;
    const free = wholeUnits(record.free_qty);
    const stop = record.x_guo_stock_stop === undefined ? 0 : wholeUnits(record.x_guo_stock_stop);
    if (free === undefined || stop === undefined) return;
    // A native block always wins. A positive status cannot bypass the hold.
    return record.x_guo_stock_state === 'out' ? 0 : Math.max(0, free - stop);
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
  const stockStateReadable = attempted && setting !== 'off' && codes.some(code => hasStockState(templates.get(code)));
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
      const level = available(record, setting, priceOnly, last);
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
        variant: result, tracked: typeof level === 'number',
        held: typeof level === 'number' && (record.x_guo_stock_stop ?? 0) >= 1,
        until: now + 15 * 60_000,
      });
      return result;
    }),
  }));
  return {
    catalogue, stock,
    status: {
      source: synced === codes.length ? 'odoo' : synced > 0 ? 'partial' : 'local',
      synced, stockReadable, stockStateReadable, stockSynced, total: codes.length,
      checkedAt: attempted ? new Date(now).toISOString() : null,
    },
  };
}

async function stockFieldsRejected(response: Response) {
  if ([400, 403, 422].includes(response.status)) return true;
  if (response.status !== 500) return false;
  // JSON-2 can report an unknown model field as a ValueError with HTTP 500.
  // Only retry schema errors, never timeouts or unrelated server failures.
  const error = await response.json().catch(() => null);
  return typeof error?.message === 'string' &&
    /\binvalid field(?: name)? ['"]?(?:x_guo_stock_state|x_guo_stock_stop|free_qty|is_storable)\b/i.test(error.message);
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
  const standardFields = [...priceFields, ...stockFields];
  const cutoffFields = [...standardFields, 'x_guo_stock_stop'];
  // Preserve the hold on older installations missing the computed status.
  const fieldSets = setting === 'off' ? [priceFields] : [
    [...cutoffFields, 'x_guo_stock_state'], cutoffFields, standardFields, priceFields,
  ];
  for (const fields of fieldSets) {
    const response = await search(fields);
    if (response.ok) {
      const rows: unknown = await response.json();
      if (!Array.isArray(rows)) throw new Error('Invalid Odoo response');
      return rows;
    }
    if (!await stockFieldsRejected(response)) break;
  }
  throw new Error('Odoo read failed');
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
