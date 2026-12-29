import type { CartLine, Product } from "./types";

export type BasketLine = CartLine & { addedAt: string | null; selected: boolean };
export const maxLines = 50;
export const maxQuantity = 99;
export const storageKey = "guo.cart.v1";

export function toStoredLine(line: CartLine) {
  return { productId: line.product.id, variantId: line.variant.id, quantity: line.quantity };
}

export function serializeCart(lines: BasketLine[]) {
  return lines.map(line => ({ ...toStoredLine(line), addedAt: line.addedAt, selected: line.selected }));
}

function validDate(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

export function restoreCart(stored: unknown, products: ReadonlyMap<string, Product>): BasketLine[] {
  if (!Array.isArray(stored)) return [];
  const items = new Map<string, BasketLine>();
  for (const row of stored) {
    const product = products.get(row?.productId);
    const variant = product?.variants.find(option => option.id === row.variantId);
    if (!product || !variant || !Number.isInteger(row.quantity) || row.quantity < 1) continue;
    items.set(variant.id, {
      product, variant, quantity: Math.min(row.quantity, maxQuantity),
      addedAt: validDate(row.addedAt),
      selected: typeof row.selected === "boolean" ? row.selected : variant.status === "Còn hàng",
    });
    if (items.size === maxLines) break;
  }
  return Array.from(items.values());
}

const byDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});
export function dayKey(addedAt: string | null) {
  return addedAt ? byDay.format(new Date(addedAt)) : "";
}

export function groupCart(lines: BasketLine[]) {
  const days = new Map<string, Map<string, BasketLine[]>>();
  for (const line of lines) {
    const key = dayKey(line.addedAt);
    if (!days.has(key)) days.set(key, new Map());
    const categories = days.get(key)!;
    const category = line.product.category || "Khác";
    const items = categories.get(category) || [];
    items.push(line);
    categories.set(category, items);
  }
  return Array.from(days, ([day, categories]) => ({
    day,
    categories: Array.from(categories, ([name, items]) => ({ name, items }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi")),
  })).sort((a, b) => b.day.localeCompare(a.day));
}

export function selectCartLines(lines: BasketLine[], ids: Set<string>, selected: boolean) {
  return lines.map(line => ids.has(line.variant.id)
    ? { ...line, selected: selected && line.variant.status === "Còn hàng" } : line);
}

export function selectedCartLines(lines: BasketLine[]) {
  return lines.filter(line => line.selected);
}

// Only purchased cart quantities are removed. Direct orders never call this.
export function afterCartPurchase(lines: BasketLine[], submitted: CartLine[]) {
  const purchased = new Map(submitted.map(line => [line.variant.id, line.quantity]));
  return lines.map(line => ({ ...line, quantity: line.quantity - (purchased.get(line.variant.id) ?? 0) }))
    .filter(line => line.quantity > 0);
}

// A tab-scoped intent returns the shopper to review, never submits an order.
// No personal details, authentication data or stale prices go into storage.
export const checkoutKey = "guo.checkout.v1";
export function checkoutIntent(direct: CartLine|null, cart: BasketLine[]) {
  return JSON.stringify({direct:direct ? toStoredLine(direct) : null,
    selected:direct ? [] : selectedCartLines(cart).map(toStoredLine)});
}
export function resumeCheckout(raw:string|null, cart:BasketLine[], products:ReadonlyMap<string,Product>) {
  try {
    if (!raw) return null;
    const {direct,selected}=JSON.parse(raw);
    if (direct) {
      const [line]=restoreCart([direct],products);
      if (!line || line.quantity!==direct.quantity || !line.selected) return null;
      return {direct:line};
    }
    const current=selectedCartLines(cart);
    if (direct!==null || !current.length || current.some(l=>l.variant.status!=="Còn hàng") ||
        JSON.stringify(current.map(toStoredLine))!==JSON.stringify(selected)) return null;
    return {direct:null};
  } catch { return null; }
}
