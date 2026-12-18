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

function updateVariant(variant: Variant, templates: Map<string, Template | null>): Variant {
  const record = templates.get(variant.id);
  if (record === undefined) return variant;
  if (!record || typeof record.active !== 'boolean' || typeof record.sale_ok !== 'boolean') {
    return {...variant, status: 'Cần kiểm tra'};
  }
  if (!record.active || !record.sale_ok) return {...variant, status: 'Hết hàng'};
  const price = record.list_price;
  if (record.currency_id?.[1] !== 'VND' || !Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(price * 99 * 50)) {
    return {...variant, status: 'Cần kiểm tra'};
  }
  // An active product may still be out of stock. Keep the catalog stock restriction.
  const originalPrice = variant.originalPrice && variant.originalPrice > price ? variant.originalPrice : null;
  return {...variant, price, originalPrice};
}

async function readCatalog(): Promise<Product[]> {
  const api = odooApi(process.env.ODOO_PRICES_API_KEY?.trim() || undefined);
  if (!api) return local;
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
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return local;
  const rows: Template[] = await response.json();
  if (!Array.isArray(rows)) return local;
  const templates = new Map<string, Template | null>();
  for (const row of rows) {
    // Duplicate references are ambiguous. Never pick an arbitrary price.
    templates.set(row.default_code, templates.has(row.default_code) ? null : row);
  }
  return local.map(product => ({
    ...product,
    variants: product.variants.map(variant => updateVariant(variant, templates)),
  }));
}

// Cache only the storefront fields. Concurrent page requests share one read per instance.
let cached: {until: number; value: Promise<Product[]>} | undefined;
export async function getCatalog(): Promise<Product[]> {
  if (!(process.env.ODOO_PRICES_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim()) || !process.env.ODOO_URL) return local;
  const now = Date.now();
  if (!cached || cached.until <= now) {
    cached = {until: now + 60_000, value: readCatalog().catch(() => local)};
  }
  return cached.value;
}
