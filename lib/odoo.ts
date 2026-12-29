import 'server-only';

export type Lead = {
  name: string;
  contact_name: string;
  phone: string;
  email_from: string;
  description: string;
  x_guo_ship_to?: string;
  x_guo_buyer_name?: string;
  x_guo_buyer_email?: string;
  x_guo_items?: string;
};

// A POST whose response was lost may have reached the CRM. Never replay
// such a write via a second transport.
export type Delivery = 'created' | 'unavailable' | 'uncertain';

async function postLead(url: URL, body: BodyInit, headers: HeadersInit, json2: boolean): Promise<Delivery> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      body,
      headers,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return response.status >= 500 ? 'uncertain' : 'unavailable';
    const result = await response.json();
    if (!result || result.error || result.error_fields) return 'unavailable';
    const id = json2 ? result.ids?.[0] : result.id;
    return Number.isSafeInteger(id) && id > 0 ? 'created' : 'unavailable';
  } catch {
    return 'uncertain';
  }
}

async function formPage(site: URL): Promise<string> {
  let page = new URL(process.env.ODOO_FORM_PATH || '/tu-van', site);
  const signal = AbortSignal.timeout(7500);
  // Odoo can redirect an ASCII slug to its Vietnamese canonical URL.
  for (let hop = 0; hop <= 2 && page.origin === site.origin; hop++) {
    const response = await fetch(page, {cache: 'no-store', redirect: 'manual', signal});
    if (response.ok) return response.text();
    const location = response.headers.get('location');
    if (!location || ![301, 302, 303, 307, 308].includes(response.status)) break;
    page = new URL(location, page);
  }
  return '';
}

async function websiteForm(site: URL, lead: Lead): Promise<Delivery> {
  const html = await formPage(site);
  // Respect the opportunity form chosen by the website administrator.
  // Other forms (especially mail.mail) are not CRM submissions.
  const form = html.match(/<form\b[^>]*\bdata-model_name=["']crm\.lead["'][^>]*>[\s\S]*?<\/form>/i)?.[0];
  if (!form || !/\baction=["']\/website\/form\/?["']/i.test(form)) return 'unavailable';
  const fields = new FormData();
  for (const [field, value] of Object.entries(lead)) fields.set(field, value);
  for (const [tag] of form.matchAll(/<input\b[^>]*>/gi)) {
    if (!/\btype=["']hidden["']/i.test(tag)) continue;
    const field = tag.match(/\bname=["'](team_id|user_id|website_form_signature)["']/i)?.[1];
    const value = tag.match(/\bvalue=["']([0-9a-f]+)["']/i)?.[1];
    if (field && value) fields.set(field, value);
  }
  return postLead(new URL('/website/form/crm.lead', site), fields, {}, false);
}

export function odooApi(key = process.env.ODOO_API_KEY?.trim()) {
  if (!key || !process.env.ODOO_URL) return;
  const site = new URL(process.env.ODOO_URL);
  if (site.protocol !== 'https:' || site.username || site.password) return;
  const headers = new Headers({'Content-Type': 'application/json', Authorization: 'Bearer ' + key});
  if (process.env.ODOO_DB) headers.set('X-Odoo-Database', process.env.ODOO_DB);
  return {site, headers};
}

function json2Import(lead: Lead, requestId: string): Promise<Delivery> {
  const api = odooApi();
  if (!api) return Promise.resolve('unavailable');
  const description = lead.description.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('\n', '<br>');
  // Import by stable Odoo external ID. A retry must not overwrite later sales-team edits.
  const values = {id: 'guo_request_' + requestId.replaceAll('-', ''), ...lead, description};
  const body = JSON.stringify({
    fields: Object.keys(values),
    data: [Object.values(values)],
    context: {mode: 'update', noupdate: true},
  });
  return postLead(new URL('/json/2/crm.lead/load', api.site), body, api.headers, true);
}

export async function submitLead(lead: Lead, requestId: string): Promise<Delivery> {
  try {
    // Builds without a CRM configuration must never write to the live store.
    if (!process.env.ODOO_URL) return 'unavailable';
    if (process.env.ODOO_API_KEY?.trim()) return await json2Import(lead, requestId);
    const site = new URL(process.env.ODOO_URL);
    if (site.protocol !== 'https:' || site.username || site.password) return 'unavailable';
    return await websiteForm(site, lead);
  } catch {
    return 'unavailable';
  }
}

// A GUO request ID is a transport key. Only Odoo issues the public order number.
export function saleNumber(value: unknown): string | null {
  return typeof value === 'string' && /^S[0-9]{5,15}$/.test(value) ? value : null;
}

// This runs only AFTER the CRM has accepted a verified checkout. Never replay
// the write or ask the buyer to place another order if this read times out.
export async function receiptNumber(transport: string, buyer: string): Promise<string | null> {
  if (!/^GUO-[A-F0-9]{16}$/.test(transport) || !buyer) return null;
  try {
    const api = odooApi(process.env.ODOO_CUSTOMER_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim());
    if (!api) return null;
    const body = JSON.stringify({
      domain: [['x_guo_web_ref', '=', transport], ['x_guo_confirm_email', '=', buyer]],
      fields: ['name'], limit: 2,
    });
    const signal = AbortSignal.timeout(3500);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 250));
      const res = await fetch(new URL('/json/2/sale.order/search_read', api.site), {
        method: 'POST', headers: api.headers, body, redirect: 'error', cache: 'no-store', signal,
      });
      if (!res.ok) {
        if (res.status >= 500) continue;
        return null;
      }
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length > 1) return null;
      if (rows.length === 1) return saleNumber(rows[0]?.name);
    }
  } catch { /* The buyer can also see the number in order history. */ }
  return null;
}
