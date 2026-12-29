import { createContext, useContext } from "react";
import type { Product, Variant } from "@/lib/types";

export const giftCategory = { key: "qua-tang", name: "Hộp quà GUO" };

export const categories = [
  { key: "san-pham", name: "Tất cả" },
  { key: "da-mat", name: "Chăm sóc da mặt" },
  { key: "co-the", name: "Chăm sóc cơ thể" },
  { key: "moi", name: "Son và dưỡng môi" },
  { key: "bo-san-pham", name: "Bộ sản phẩm" },
  giftCategory,
  { key: "phu-kien", name: "Phụ kiện" },
];

const featured = ["19555", "42129", "43115", "7016", "44335", "43600", "38315", "43558", "38980", "20673", "43736", "44363"];
export function prepareCatalogue(catalogue: Product[]) {
  const byId = new Map(catalogue.map(p => [p.id, p]));
  const products = [
    ...featured.flatMap(id => byId.get(id) || []),
    ...catalogue.filter(p => !featured.includes(p.id)),
  ];
  return { byId, products, bodyOil: byId.get("42129")! };
}

export const CatalogueContext = createContext<ReturnType<typeof prepareCatalogue> | null>(null);

export function useCatalogue() {
  const catalog = useContext(CatalogueContext);
  if (!catalog) throw new Error("Thiếu danh mục sản phẩm.");
  return catalog;
}
export const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export const priceRanges = [
  { label: "Khoảng giá", min: 0, max: Infinity, topic: null },
  { label: "Dưới 150.000 ₫", min: 0, max: 150000, topic: "range_under_150k" },
  { label: "150.000 đến dưới 300.000 ₫", min: 150000, max: 300000, topic: "range_150k_300k" },
  { label: "300.000 đến dưới 500.000 ₫", min: 300000, max: 500000, topic: "range_300k_500k" },
  { label: "Từ 500.000 ₫", min: 500000, max: Infinity, topic: "range_from_500k" },
] as const;

export function inStock(variant: Pick<Variant, "status">) {
  return variant.status === "Còn hàng";
}

// Older saved catalogues can contain unresolved statuses. Never allow those to be ordered.
export function stockLabel(variant: Pick<Variant, "status">): "Còn hàng" | "Hết hàng" {
  return inStock(variant) ? "Còn hàng" : "Hết hàng";
}

export function chooseVariant(variants: Variant[]) {
  const available = variants.filter(inStock);
  return (available.length ? available : variants).reduce((best, v) =>
    v.price < best.price ? v : best
  );
}

export function discount(variant: Variant) {
  const original = variant.originalPrice;
  return original && original > variant.price ? original - variant.price : 0;
}

export function detailsHash(product: Product, variant = chooseVariant(product.variants)) {
  const suffix = variant.id === chooseVariant(product.variants).id ? "" : "/" + variant.id;
  return "#sp-" + product.id + suffix;
}

export function getDetails(hash: string, byId: Map<string, Product>) {
  if (!hash.startsWith("sp-")) return;
  const [id, variantId] = hash.slice(3).split("/");
  const product = byId.get(id);
  if (!product) return;
  const variant = product.variants.find(v => v.id === variantId) ?? chooseVariant(product.variants);
  return { product, variant };
}

export function searchKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim();
}

export function matches(product: Product, query: string) {
  if (!query) return true;
  const previousName = product.category === giftCategory.name ? "quà tặng" : "";
  const text = searchKey([product.name, product.description, product.category, product.sku,
    previousName, ...product.variants.map(v => v.name)].join(" "));
  return searchKey(query).split(/\s+/).every(word => text.includes(word));
}

export function consult(product?: Product, variant?: Variant) {
  window.dispatchEvent(new CustomEvent("guo-consult", {
    detail: { productId: product?.id, variantId: variant?.id }
  }));
}
