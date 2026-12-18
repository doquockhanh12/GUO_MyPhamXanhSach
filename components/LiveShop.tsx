"use client";

import { useEffect, useState } from "react";
import { CartProvider } from "./Cart";
import Shop from "./Shop";
import type { Product, Variant } from "@/lib/types";

type Quote = Pick<Variant, "id" | "price" | "originalPrice" | "status">;

function mergePrices(products: Product[], quotes: Quote[]) {
  const prices = new Map(quotes.map(quote => [quote.id, quote]));
  let changed = false;
  const updated = products.map(product => {
    const variants = product.variants.map(variant => {
      const next = prices.get(variant.id);
      if (!next || (variant.price === next.price && variant.originalPrice === next.originalPrice &&
          variant.status === next.status)) return variant;
      changed = true;
      return {...variant, price: next.price, originalPrice: next.originalPrice, status: next.status};
    });
    return {...product, variants};
  });
  return changed ? updated : products;
}

export default function LiveShop({ initial, enabled }: { initial: Product[]; enabled: boolean }) {
  const [catalogue, setCatalogue] = useState(initial);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let last = Date.now();
    async function update() {
      if (document.hidden || Date.now() - last < 59_000) return;
      last = Date.now();
      try {
        const response = await fetch("/api/prices", {cache: "no-store", signal: controller.signal});
        if (!response.ok) return;
        const data = await response.json();
        if (data.source === "odoo" && Array.isArray(data.prices)) {
          setCatalogue(previous => mergePrices(previous, data.prices));
        }
      } catch { /* Keep the displayed prices until the next successful check. */ }
    }
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled]);
  return (
    <CartProvider catalogue={catalogue}>
      <Shop catalogue={catalogue} />
    </CartProvider>
  );
}
