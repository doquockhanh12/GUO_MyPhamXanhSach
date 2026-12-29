import {session} from '@/lib/customer-session';
import {validCustomerEmail} from '@/lib/customer-email';
import {createHash} from 'node:crypto';
import catalog from '@/data/catalog.json';
import {getCheckoutSnapshot} from '@/lib/odoo-prices';
import {receiptNumber, submitLead, type Delivery, type Lead} from '@/lib/odoo';

export const runtime = 'nodejs';

const prices = new Intl.NumberFormat('vi-VN', {style: 'currency', currency: 'VND'});
const maxBytes = 32 * 1024;
const productCodes = new Map(catalog.map(p => [p.id, new Set(p.variants.map(v => v.id))]));
const phonePattern = /^(?:0|\+84)(?:[35789]\d{8}|2\d{9})$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class InvalidInput extends Error {}

function text(value: unknown, limit: number, multiline = false) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) throw new InvalidInput('Thông tin không hợp lệ hoặc quá dài.');
  const clean = value.trim().replace(/\r\n?/g, '\n');
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(clean) || (!multiline && clean.includes('\n'))) {
    throw new InvalidInput('Vui lòng kiểm tra lại nội dung đã nhập.');
  }
  return clean;
}

function validateLines(lines: unknown[]) {
  const seen = new Set<string>();
  return lines.map(line => {
    if (!line || typeof line !== 'object' || !('productId' in line) || !('variantId' in line) ||
        !('quantity' in line) || !('price' in line)) {
      throw new InvalidInput('Thông tin giỏ hàng không hợp lệ.');
    }
    const productId = text(line.productId, 64);
    const variantId = text(line.variantId, 64);
    const {quantity, price} = line;
    if (!productCodes.get(productId)?.has(variantId) || typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0) {
      throw new InvalidInput('Thông tin giỏ hàng không hợp lệ.');
    }
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || seen.has(variantId)) {
      throw new InvalidInput('Mỗi quy cách chỉ được đặt một dòng, từ 1 đến 99 sản phẩm.');
    }
    seen.add(variantId);
    return {productId, variantId, quantity, price};
  });
}

function parseRequest(body: Record<string, unknown>) {
  const {kind, lines} = body;
  const requestId = text(body.requestId, 36).toLowerCase();
  if (!uuidPattern.test(requestId) || (kind !== 'order' && kind !== 'consultation')) {
    throw new InvalidInput('Yêu cầu không hợp lệ. Vui lòng tải lại trang.');
  }
  const contact = text(body.name, 100);
  const phone = text(body.phone, 30).replace(/[\s().-]/g, '');
  const email = text(body.email, 254);
  const address = text(body.address, 400, true);
  const message = text(body.message, 2000, true);
  if (!email) throw new InvalidInput(kind === 'order' ? 'Nhập email để nhận xác nhận đơn hàng.' : 'Nhập email để GUO liên hệ tư vấn.');
  if (contact.length < 2 || !phonePattern.test(phone) || !validCustomerEmail(email)) {
    throw new InvalidInput('Vui lòng kiểm tra họ tên, số điện thoại và email.');
  }
  // x_guo_items starts the Odoo order workflow. A consultation can only
  // describe products in its message and must never submit purchase lines.
  if (kind === 'consultation' && Array.isArray(lines) && lines.length) {
    throw new InvalidInput('Yêu cầu tư vấn chỉ nhận lời nhắn. Hãy dùng giỏ hàng để đặt sản phẩm.');
  }
  if (!Array.isArray(lines) || lines.length > 50 || (kind === 'order' && (!lines.length || address.length < 6))) {
    throw new InvalidInput('Vui lòng kiểm tra địa chỉ và giỏ hàng (tối đa 50 dòng).');
  }
  const reference = 'GUO-' + requestId.replaceAll('-', '').slice(0, 16).toUpperCase();
  const title = kind === 'order' ? 'Đặt hàng chờ xác nhận' : 'Yêu cầu tư vấn';
  const details = ['Kênh website GUO', 'Mã yêu cầu: ' + reference];
  if (address) details.push('Địa chỉ giao hàng: ' + address);
  if (message) details.push('Lời nhắn: ' + message);
  const lead: Lead = {
    name: `[${reference}] ${title}`,
    contact_name: contact,
    phone: phone.replace(/^0/, '+84'),
    email_from: email,
    description: details.join('\n'),
  };
  if (kind === 'order') {
    lead.x_guo_ship_to = address;
    lead.x_guo_buyer_name = contact;
    lead.x_guo_buyer_email = email;
  }
  return {lead, reference, requestId, lines: validateLines(lines)};
}

const issues = {
  INVENTORY_UNAVAILABLE: 'Chưa thể kiểm tra giá và tình trạng sản phẩm. Vui lòng thử lại sau.',
  OUT_OF_STOCK: 'Sản phẩm đã hết hàng. Vui lòng kiểm tra giỏ hàng.',
  INSUFFICIENT_STOCK: 'Số lượng yêu cầu vượt quá số lượng có thể đặt. Vui lòng giảm số lượng.',
  STALE_PRICE: 'Giá sản phẩm đã thay đổi. Vui lòng kiểm tra lại giỏ hàng.',
};
type Rejection = {code: keyof typeof issues; variantId: string};

// Validate after idempotency and rate limiting. Neither stock levels nor API
// credentials leave the server. A CRM request does not reserve inventory.
async function deliver({lead, requestId, reference, lines}: ReturnType<typeof parseRequest>): Promise<Delivery | Rejection | {number: string | null}> {
  if (!lines.length) return submitLead(lead, requestId);
  const {catalogue, checkStock} = await getCheckoutSnapshot();
  const products = new Map(catalogue.map(product => [product.id, product]));
  let total = 0;
  const items: string[] = [];
  for (const {productId, variantId, quantity, price} of lines) {
    const product = products.get(productId);
    const variant = product?.variants.find(item => item.id === variantId);
    if (!product || !variant) return {code: 'INVENTORY_UNAVAILABLE', variantId};
    const code = checkStock(variant, quantity);
    if (code) return {code, variantId};
    if (price !== variant.price) return {code: 'STALE_PRICE', variantId};
    const subtotal = quantity * variant.price;
    total += subtotal;
    items.push(`[${variant.id}] ${product.name} · ${variant.name} · ${quantity} × ${prices.format(variant.price)} = ${prices.format(subtotal)}`);
  }
  items.push(`Tạm tính chưa gồm phí giao hàng: ${prices.format(total)}`);
  // These are validated catalog values. Never parse customer-supplied notes as lines.
  const x_guo_items = lines.map(row => [row.variantId, row.quantity, row.price].join('|')).join('\n');
  const result = await submitLead({...lead, x_guo_items, description: [lead.description, ...items].join('\n')}, requestId);
  if (result !== 'created') return result;
  return {number: await receiptNumber(reference, lead.email_from)};
}

// This layer coalesces concurrent calls within one warm Vercel instance.
// The JSON-2 transport additionally uses an external ID in Odoo across restarts.
const deliveries = new Map<string, {expires: number; fingerprint: string; result: ReturnType<typeof deliver>}>();
const attempts = new Map<string, {expires: number; count: number}>();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

function throttle(request: Request, now: number) {
  const address = request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'local';
  const key = hash(address);
  const bucket = attempts.get(key) ?? {count: 0, expires: now + 60_000};
  attempts.set(key, bucket);
  return ++bucket.count > 8;
}

function failure(error: string, status: number, issue?: Rejection) {
  return Response.json({error, ...issue}, {status, headers: {'Cache-Control': 'no-store'}});
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  // Next may normalize 127.0.0.1 to localhost or reconstruct an internal server URL.
  const url = new URL(request.url);
  const host = request.headers.get('host') || url.host;
  const protocol = request.headers.get('x-forwarded-proto') === 'https' ? 'https:' : url.protocol;
  if ((origin && origin !== protocol + '//' + host) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return failure('Yêu cầu phải được gửi từ trang GUO.', 403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return failure('Định dạng dữ liệu không hợp lệ.', 415);
  }
  if (Number(request.headers.get('content-length')) > maxBytes) return failure('Yêu cầu quá dài.', 413);
  let parsed;
  try {
    const payload = await request.text();
    if (Buffer.byteLength(payload) > maxBytes) return failure('Yêu cầu quá dài.', 413);
    parsed = parseRequest(JSON.parse(payload));
  } catch (error) {
    return failure(error instanceof InvalidInput ? error.message : 'Dữ liệu không hợp lệ.', 400);
  }
  // Consultations are public. Only a verified session can submit product
  // lines. Check before inventory reads, CRM writes and even cached retries.
  if (parsed.lines.length) {
    const deny = (status: number, code: string, error: string) =>
      Response.json({code, error}, {status, headers: {'Cache-Control':'private, no-store','Vary':'Cookie'}});
    let current;
    try { current = await session(request); }
    catch { return deny(503, 'SESSION_UNAVAILABLE', 'Chưa kiểm tra được tài khoản. Vui lòng thử lại.'); }
    if (!current) return deny(401, 'LOGIN_REQUIRED', 'Hãy đăng nhập GUO để đặt hàng.');
    if (current.data.verified !== true) return deny(403, 'EMAIL_UNVERIFIED', 'Vui lòng xác minh email trước khi đặt hàng.');
    const email = current.data.email;
    if (parsed.lead.email_from.toLowerCase() !== email)
      return deny(403, 'ACCOUNT_CHANGED', 'Tài khoản đã thay đổi. Vui lòng kiểm tra lại thông tin đặt hàng.');
    parsed.lead.email_from = email;
    parsed.lead.x_guo_buyer_email = email;
  }
  const {reference, requestId} = parsed;
  const now = Date.now();
  for (const [id, entry] of deliveries) if (entry.expires <= now) deliveries.delete(id);
  for (const [key, bucket] of attempts) if (bucket.expires <= now) attempts.delete(key);
  const fingerprint = hash(JSON.stringify(parsed));
  let delivery = deliveries.get(requestId);
  if (delivery && delivery.fingerprint !== fingerprint) return failure('Mã yêu cầu đã dùng cho nội dung khác.', 409);
  if (!delivery) {
    if (attempts.size >= 4096 || deliveries.size >= 4096 || throttle(request, now)) {
      return failure('Bạn vui lòng thử lại sau ít phút.', 429);
    }
    delivery = {fingerprint, expires: now + 15 * 60_000, result: deliver(parsed)};
    deliveries.set(requestId, delivery);
  }
  const outcome = await delivery.result;
  if (typeof outcome === 'object') {
    if ('number' in outcome) {
      return Response.json({ok: true, reference: outcome.number}, {
        headers: {'Cache-Control': 'private, no-store', Vary: 'Cookie'},
      });
    }
    if (deliveries.get(requestId) === delivery) deliveries.delete(requestId);
    return failure(issues[outcome.code], outcome.code === 'INVENTORY_UNAVAILABLE' ? 503 : 409, outcome);
  }
  if (outcome === 'unavailable') {
    if (deliveries.get(requestId) === delivery) deliveries.delete(requestId);
    return failure('Hệ thống GUO chưa tiếp nhận được yêu cầu. Vui lòng thử lại sau.', 503);
  }
  if (outcome === 'uncertain') {
    if (parsed.lines.length) return failure('Chưa xác nhận được kết quả. Vui lòng kiểm tra mục Đơn hàng trong tài khoản trước khi gửi lại.', 504);
    return failure(`Chưa nhận được xác nhận. Vui lòng liên hệ GUO với mã ${reference} trước khi gửi lại.`, 504);
  }
  return Response.json({ok: true, reference}, {headers: {'Cache-Control': 'no-store'}});
}
