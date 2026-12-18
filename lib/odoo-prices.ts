import 'server-only';
import catalog from '@/data/catalog.json';
import {odooApi} from '@/lib/odoo';
import type {Product, Variant} from '@/lib/types';

const local = catalog as Product[];
const codes = local.flatMap(product => product.variants.map(variant => variant.id));
type Template = {
  default_code: string;
  list_price: number;
  currency_id: [number, string];
  sale_ok: boolean;
  active: boolean;
};

function isValidPrice(record: Template | null): record is Template {
  return !!record && record.currency_id?.[1] === 'VND' &&
    typeof record.active === 'boolean' && typeof record.sale_ok === 'boolean' &&
    Number.isSafeInteger(record.list_price) && record.list_price > 0 &&
    Number.isSafeInteger(record.list_price * 99 * 50);
}

function updateVariant(variant: Variant, record: Template): Variant {
  const price = record.list_price;
  // An active product may still be out of stock. Keep the catalog stock restriction.
  const originalPrice = variant.originalPrice && variant.originalPrice > price ? variant.originalPrice : null;
  const status = record.active && record.sale_ok ? variant.status : 'Hết hàng';
  return {...variant, price, originalPrice, status};
}

function snapshot(catalogue: Product[], synced = 0, attempted = true) {
  return {
    catalogue,
    status: {
      source: synced === codes.length ? 'odoo' : synced > 0 ? 'partial' : 'local',
      synced, total: codes.length,
      checkedAt: attempted ? new Date().toISOString() : null,
    },
  };
}

// Never include the upstream URL, credentials, response body or customer data in logs.
function unavailable(reason: string) {
  console.warn('[GUO prices] using local catalogue', reason);
  return snapshot(local);
}

async function readCatalog() {
  const api = odooApi(process.env.ODOO_PRICES_API_KEY?.trim() || undefined);
  if (!api) return snapshot(local, 0, false);
  const response = await fetch(new URL('/json/2/product.template/search_read', api.site), {
    method: 'POST',
    headers: api.headers,
    body: JSON.stringify({
      domain: [['default_code', 'in', codes]],
      fields: ['default_code', 'list_price', 'currency_id', 'sale_ok', 'active'],
      context: {active_test: false},
    }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5500),
  });
  if (!response.ok) return unavailable('HTTP ' + response.status);
  const rows: Template[] = await response.json();
  if (!Array.isArray(rows)) return unavailable('Unexpected data format');
  const templates = new Map<string, Template | null>();
  for (const row of rows) {
    // Duplicate references are ambiguous. Never pick an arbitrary price.
    templates.set(row.default_code, templates.has(row.default_code) ? null : row);
  }
  let synced = 0;
  const catalogue = local.map(product => ({
    ...product,
    variants: product.variants.map((variant): Variant => {
      const record = templates.get(variant.id);
      if (record === undefined) return variant;
      if (!isValidPrice(record)) return {...variant, status: 'Cần kiểm tra'};
      synced++;
      return updateVariant(variant, record);
    }),
  }));
  if (synced !== codes.length) console.warn('[GUO prices] incomplete Odoo result', {received: rows.length, synced, total: codes.length});
  return snapshot(catalogue, synced);
}

// Cache only the storefront fields. Concurrent page requests share one read per instance.
let cached: {until: number; value: Promise<ReturnType<typeof snapshot>>} | undefined;
export async function getPriceSnapshot() {
  if (!(process.env.ODOO_PRICES_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim()) || !process.env.ODOO_URL) return snapshot(local, 0, false);
  const now = Date.now();
  if (!cached || cached.until <= now) {
    cached = {until: now + 60_000, value: readCatalog().catch(() => unavailable('Request failed'))};
  }
  return cached.value;
}

export async function getCatalog(): Promise<Product[]> {
  return (await getPriceSnapshot()).catalogue;
}
