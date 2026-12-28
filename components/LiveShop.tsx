"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CustomerProvider } from "./Customer";
import { CartProvider } from "./Cart";
import Shop from "./Shop";
import { stockLabel } from "./ShopCatalog";
import type { Product, Variant } from "@/lib/types";

type Quote = Pick<Variant, "id" | "price" | "originalPrice" | "status">;

function mergePrices(products: Product[], quotes: Quote[], soldOutId?: string) {
  const prices = new Map(quotes.map(quote => [quote.id, quote]));
  let changed = false;
  const updated = products.map(product => {
    const variants = product.variants.map(variant => {
      // An order checks live stock. Another instance may still serve a cached quote.
      if (variant.id === soldOutId) {
        if (variant.status === "Hết hàng") return variant;
        changed = true;
        return {...variant, status: "Hết hàng" as const};
      }
      const next = prices.get(variant.id);
      if (!next || !Number.isSafeInteger(next.price) || next.price <= 0) return variant;
      const status = stockLabel(next);
      if (variant.price === next.price && variant.originalPrice === next.originalPrice &&
          variant.status === status) return variant;
      changed = true;
      return {...variant, price: next.price, originalPrice: next.originalPrice, status};
    });
    return {...product, variants};
  });
  return changed ? updated : products;
}

type Props = { initial: Product[]; enabled: boolean };

export default function LiveShop({ initial, enabled }: Props) {
  const [catalogue, setCatalogue] = useState(initial);
  const active = useRef<AbortController | null>(null);
  const lastSnapshot = useRef(0);
  const refresh = useCallback(async (force = false, soldOutId?: string) => {
    // A rejection at checkout supersedes any older response still in flight.
    if (!force && (!enabled || active.current || document.hidden)) return;
    if (soldOutId) setCatalogue(previous => mergePrices(previous, [], soldOutId));
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/prices", { cache: "no-store", signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (active.current === controller && !controller.signal.aborted &&
          (data.source === "odoo" || data.source === "partial") && Array.isArray(data.prices)) {
        const checkedAt = Date.parse(data.checkedAt);
        // Vercel can route sequential reads to instances with different cache ages.
        if (Number.isFinite(checkedAt)) {
          if (checkedAt < lastSnapshot.current) return;
          lastSnapshot.current = checkedAt;
        }
        setCatalogue(previous => mergePrices(previous, data.prices, soldOutId));
      }
    } catch { /* Keep the last known snapshot. The order API verifies stock again. */ }
    finally {
      window.clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    const update = () => { void refresh(); };
    const timer = enabled ? window.setInterval(update, 60_000) : undefined;
    document.addEventListener("visibilitychange", update);
    window.addEventListener("online", update);
    return () => {
      active.current?.abort();
      active.current = null;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("online", update);
    };
  }, [enabled, refresh]);
  return (
    <CustomerProvider><CartProvider catalogue={catalogue} refresh={refresh}>
      <Shop catalogue={catalogue} />
    </CartProvider></CustomerProvider>
  );
}
