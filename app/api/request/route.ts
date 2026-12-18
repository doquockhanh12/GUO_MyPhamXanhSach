import {createHash} from 'node:crypto';
import {getCatalog} from '@/lib/odoo-prices';
import {submitLead, type Delivery, type Lead} from '@/lib/odoo';

export const runtime = 'nodejs';

const prices = new Intl.NumberFormat('vi-VN', {style: 'currency', currency: 'VND'});
const maxBytes = 32 * 1024;
const phonePattern = /^(?:0|\+84)(?:[35789]\d{8}|2\d{9})$/;
const emailPattern = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/;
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

async function describeOrder(lines: unknown[]) {
  const products = new Map((await getCatalog()).map(product => [product.id, product]));
  const seen = new Set<string>();
  let total = 0;
  const items: string[] = [];
  for (const line of lines) {
    if (!line || typeof line !== 'object' || !('productId' in line) || !('variantId' in line) || !('quantity' in line)) {
      throw new InvalidInput('Thông tin giỏ hàng không hợp lệ.');
    }
    const product = products.get(text(line.productId, 64));
    const variant = product?.variants.find(item => item.id === line.variantId);
    if (!product || !variant || variant.status !== 'Còn hàng') {
      throw new InvalidInput('Có sản phẩm chưa sẵn sàng để đặt. Vui lòng kiểm tra giỏ hàng.');
    }
    if (!('price' in line) || line.price !== variant.price) {
      throw new InvalidInput('Giá sản phẩm đã thay đổi. Vui lòng tải lại trang và kiểm tra giỏ hàng.');
    }
    const quantity = line.quantity;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 || seen.has(variant.id)) {
      throw new InvalidInput('Mỗi quy cách chỉ được đặt một dòng, từ 1 đến 99 sản phẩm.');
    }
    seen.add(variant.id);
    const subtotal = quantity * variant.price;
    total += subtotal;
    items.push(`[${variant.id}] ${product.name} · ${variant.name} · ${quantity} × ${prices.format(variant.price)} = ${prices.format(subtotal)}`);
  }
  items.push(`Tạm tính chưa gồm phí giao hàng: ${prices.format(total)}`);
  return items;
}

async function parseRequest(body: Record<string, unknown>) {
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
  if (contact.length < 2 || !phonePattern.test(phone) || (email && !emailPattern.test(email))) {
    throw new InvalidInput('Vui lòng kiểm tra họ tên, số điện thoại và email.');
  }
  if (!Array.isArray(lines) || lines.length > 50 || (kind === 'order' && (!lines.length || address.length < 6))) {
    throw new InvalidInput('Vui lòng kiểm tra địa chỉ và giỏ hàng (tối đa 50 dòng).');
  }
  const reference = 'GUO-' + requestId.replaceAll('-', '').slice(0, 16).toUpperCase();
  const title = kind === 'order' ? 'Đặt hàng chờ xác nhận' : 'Yêu cầu tư vấn';
  const details = ['Kênh website GUO', 'Mã yêu cầu: ' + reference];
  if (lines.length) details.push(...await describeOrder(lines));
  if (address) details.push('Địa chỉ giao hàng: ' + address);
  if (message) details.push('Lời nhắn: ' + message);
  const lead: Lead = {
    name: `[${reference}] ${title}`,
    contact_name: contact,
    phone: phone.replace(/^0/, '+84'),
    ...(email ? {email_from: email} : {}),
    description: details.join('\n'),
  };
  return {lead, reference, requestId};
}

// This layer coalesces concurrent calls within one warm Vercel instance.
// The JSON-2 transport additionally uses an external ID in Odoo across restarts.
const deliveries = new Map<string, {expires: number; fingerprint: string; result: Promise<Delivery>}>();
const attempts = new Map<string, {expires: number; count: number}>();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

function throttle(request: Request, now: number) {
  const address = request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'local';
  const key = hash(address);
  const bucket = attempts.get(key) ?? {count: 0, expires: now + 60_000};
  attempts.set(key, bucket);
  return ++bucket.count > 8;
}

function failure(error: string, status: number) {
  return Response.json({error}, {status, headers: {'Cache-Control': 'no-store'}});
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
    parsed = await parseRequest(JSON.parse(payload));
  } catch (error) {
    return failure(error instanceof InvalidInput ? error.message : 'Dữ liệu không hợp lệ.', 400);
  }
  const {lead, reference, requestId} = parsed;
  const now = Date.now();
  for (const [id, entry] of deliveries) if (entry.expires <= now) deliveries.delete(id);
  for (const [key, bucket] of attempts) if (bucket.expires <= now) attempts.delete(key);
  const fingerprint = hash(JSON.stringify(lead));
  let delivery = deliveries.get(requestId);
  if (delivery && delivery.fingerprint !== fingerprint) return failure('Mã yêu cầu đã dùng cho nội dung khác.', 409);
  if (!delivery) {
    if (attempts.size >= 4096 || deliveries.size >= 4096 || throttle(request, now)) {
      return failure('Bạn vui lòng thử lại sau ít phút.', 429);
    }
    delivery = {fingerprint, expires: now + 15 * 60_000, result: submitLead(lead, requestId)};
    deliveries.set(requestId, delivery);
  }
  const outcome = await delivery.result;
  if (outcome === 'unavailable') {
    if (deliveries.get(requestId) === delivery) deliveries.delete(requestId);
    return failure('Hệ thống GUO chưa tiếp nhận được yêu cầu. Vui lòng thử lại sau.', 503);
  }
  if (outcome === 'uncertain') {
    return failure(`Chưa nhận được xác nhận. Vui lòng liên hệ GUO với mã ${reference} trước khi gửi lại.`, 504);
  }
  return Response.json({ok: true, reference}, {headers: {'Cache-Control': 'no-store'}});
}
