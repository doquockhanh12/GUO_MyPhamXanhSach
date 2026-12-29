import type { CartLine, Product, Variant } from "@/lib/types";

export type InterestTopic = "price" | "ingredients" | "benefits" | "reviews" | "shipping" | "promotion";
export type PriorityTopic = InterestTopic | "other";
type PriceTool = "sort_asc" | "sort_desc" | "range_under_150k" | "range_150k_300k" | "range_300k_500k" | "range_from_500k";

const measurementId = process.env.NEXT_PUBLIC_GA_ID ?? "";
const preferenceKey = "guo-analytics-v1";
let preference: { allowed: boolean | null; persisted: boolean } | undefined;
const listeners = new Set<() => void>();

// One browser preference for the storefront, the notice and the account page.
export const getAnalyticsPreference = () => preference;
export function subscribeAnalytics(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function applyPreference(allowed: boolean | null, persisted: boolean) {
  if (preference?.allowed === allowed && preference.persisted === persisted) return;
  preference = { allowed, persisted };
  setAnalyticsConsent(allowed === true);
  listeners.forEach(listener => listener());
}

export function saveAnalyticsPreference(allowed: boolean) {
  try {
    localStorage.setItem(preferenceKey, allowed ? "yes" : "no");
  } catch {
    applyPreference(allowed, false);
    return;
  }
  applyPreference(allowed, true);
}

export function restoreAnalyticsPreference(event?: StorageEvent) {
  if (event && event.key !== null && event.key !== preferenceKey) return;
  try {
    const saved = localStorage.getItem(preferenceKey);
    applyPreference(saved === "yes" ? true : saved === "no" ? false : null, true);
  } catch {
    applyPreference(preference?.allowed ?? null, false);
  }
}

const denied = {
  analytics_storage: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
};

declare global {
  interface Window {
    dataLayer?: IArguments[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

let enabled = false;
let initialized = false;
let openingProduct: string | null = null;
const openedTopics = new Set<InterestTopic>();

function clearCookies() {
  const names = ["_ga", "_ga_" + measurementId.slice(2)];
  for (const name of names) {
    document.cookie = name + "=; Max-Age=0; Path=/";
  }
}

export function setAnalyticsConsent(allowed: boolean) {
  if (typeof window === "undefined" || enabled === allowed) return;
  if (!/^G-[A-Z0-9]+$/.test(measurementId)) return;

  enabled = allowed;
  window[`ga-disable-${measurementId}`] = !allowed;
  if (!allowed) {
    window.gtag?.("consent", "update", denied);
    openedTopics.clear();
    clearCookies();
    return;
  }

  // gtag's command queue uses Arguments objects. No library is loaded before opt-in.
  window.dataLayer ??= [];
  window.gtag ??= function () {
    window.dataLayer!.push(arguments);
  };
  if (!initialized) window.gtag("consent", "default", denied);
  window.gtag("consent", "update", { ...denied, analytics_storage: "granted" });
  if (initialized) return;

  initialized = true;
  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: "none",
    page_location: location.origin + "/",
    page_title: "GUO | Mỹ phẩm xanh sạch",
    page_referrer: document.referrer ? new URL(document.referrer).origin : "",
  });
  const tag = document.createElement("script");
  tag.async = true;
  tag.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
  document.head.appendChild(tag);
}

function emit(name: string, params: Record<string, unknown>) {
  if (enabled) window.gtag?.("event", name, { ...params, send_to: measurementId });
}

// Restrict payloads to catalog fields and fixed choices. Never spread a form or customer record.
function identity(product: Product) {
  return { guo_product: "GUO-" + product.id, guo_name: product.name.slice(0, 100) };
}

function item(product: Product, variant: Variant, quantity = 1) {
  return {
    item_id: variant.id,
    item_name: product.name.slice(0, 100),
    item_variant: variant.name.slice(0, 100),
    item_category: product.category,
    price: variant.price,
    discount: Math.max(0, (variant.originalPrice ?? variant.price) - variant.price),
    quantity,
  };
}

function viewVariant(product: Product, variant: Variant) {
  emit("view_item", {
    ...identity(product), currency: "VND", value: variant.price, items: [item(product, variant)],
  });
}

export function trackView(product: Product, variant: Variant) {
  if (!enabled || openingProduct === product.id) return;
  // React can re-run the same mount effect before the next microtask.
  openingProduct = product.id;
  queueMicrotask(() => { openingProduct = null; });
  openedTopics.clear();
  emit("guo_product_view", identity(product));
  viewVariant(product, variant);
}

export function trackSelect(product: Product, variant: Variant) {
  emit("select_item", { ...identity(product), items: [item(product, variant)] });
}

export function trackVariant(product: Product, variant: Variant) {
  emit("guo_variant_change", { ...identity(product), items: [item(product, variant)] });
  viewVariant(product, variant);
}

export function trackInterest(product: Product, topic: InterestTopic) {
  if (!enabled || openedTopics.has(topic)) return;
  openedTopics.add(topic);
  emit("guo_interest", { ...identity(product), guo_topic: topic });
}

export function trackPriority(product: Product, topic: PriorityTopic) {
  emit("guo_priority", { ...identity(product), guo_topic: topic });
}

export function trackPriceTool(tool: PriceTool) {
  emit("guo_price_tool", { guo_topic: tool });
}

export function trackCart(action: "add_to_cart" | "remove_from_cart", line: CartLine) {
  const { product, variant, quantity } = line;
  emit(action, {
    ...identity(product),
    currency: "VND",
    value: quantity * variant.price,
    items: [item(product, variant, quantity)],
  });
}

export function trackCheckout(lines: CartLine[]) {
  if (!lines.length) return;
  emit("begin_checkout", {
    currency: "VND",
    value: lines.reduce((total, line) => total + line.variant.price * line.quantity, 0),
    items: lines.map(({ product, variant, quantity }) => item(product, variant, quantity)),
  });
}

export function trackLead(kind: "consultation" | "order") {
  emit("generate_lead", { guo_topic: kind });
}
