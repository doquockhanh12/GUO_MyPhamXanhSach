"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "@/lib/types";
import { ArrowDownUp, ArrowRight, ChevronDown, MessageCircle, SlidersHorizontal, X } from "lucide-react";
import { ShopFooter, ShopHeader } from "@/components/ShopHeader";
import { ProductCard, ShopProduct } from "@/components/ShopProduct";
import {
  categories, chooseVariant, consult, detailsHash, getDetails,
  matches, priceRanges, useCatalogue, CatalogueContext, prepareCatalogue
} from "@/components/ShopCatalog";
import { trackPriceTool, trackSelect } from "@/lib/analytics";

const pageSize = 12;
const favoritesKey = "guo-favorites";
const sorts = ["Gợi ý cho bạn", "Giá tăng dần", "Giá giảm dần"];

function Hero() {
  const { bodyOil } = useCatalogue();
  const variant = chooseVariant(bodyOil.variants);
  return (
    <section className="shop-hero" aria-label="Sản phẩm nổi bật">
      <div className="shop-hero-image">
        <img src="/hero.webp" fetchPriority="high" alt={"Ảnh minh họa " + bodyOil.name} width="1536" height="1024" />
      </div>
      <div className="shop-shell">
        <div className="shop-hero-text">
          <p className="shop-eyebrow">Dầu dưỡng thể GUO</p>
          <h1>Body Oil <br />Light Formula</h1>
          <p>Kết cấu nhẹ với rau má, vitamin E và dầu thực vật, giúp làm mềm những vùng da khô.</p>
          <div className="shop-hero-buttons">
            <a className="guo-primary" href={detailsHash(bodyOil)} onClick={() => trackSelect(bodyOil, variant)}>
              Khám phá ngay <ArrowRight size={19} />
            </a>
            <button onClick={() => consult(bodyOil, variant)}><MessageCircle size={19} /> Tư vấn cho tôi</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterSelect({ price = false, options, value, update }: {
  price?: boolean; options: string[]; value: number; update: (value: number) => void;
}) {
  return (
    <label className="shop-filter">
      {price ? <SlidersHorizontal size={16} /> : <ArrowDownUp size={16} />}
      <span>{options[value]}</span>
      <ChevronDown size={15} />
      <select
        aria-label={price ? "Khoảng giá" : "Sắp xếp sản phẩm"}
        value={value}
        onChange={e => update(Number(e.target.value))}
      >
        {options.map((option, i) => <option key={option} value={i}>{option}</option>)}
      </select>
    </label>
  );
}

export default function Shop({ catalogue, portalOrigin }: { catalogue: Product[]; portalOrigin: string }) {
  const catalog = useMemo(() => prepareCatalogue(catalogue), [catalogue]);
  return <CatalogueContext.Provider value={catalog}><Storefront portalOrigin={portalOrigin} /></CatalogueContext.Provider>;
}

function Storefront({ portalOrigin }: { portalOrigin: string }) {
  const { byId, products } = useCatalogue();
  const [hash, setHash] = useState("");
  const [liked, setLiked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState(0);
  const [sort, setSort] = useState(0);
  const [limit, setLimit] = useState(pageSize);
  const returnTo = useRef("san-pham");
  const list = useRef<HTMLElement>(null);
  const details = getDetails(hash, byId);
  const favorites = hash === "yeu-thich";
  const searching = hash === "tim-kiem" && !!query;
  const category = categories.find(c => c.key === hash) ?? categories[0];

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
      if (Array.isArray(stored)) setLiked(stored.filter(id => byId.has(id)));
    } catch { /* Storage may be unavailable. */ }
    const readHash = () => setHash(window.location.hash.slice(1));
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [byId]);

  useEffect(() => {
    if (!hash) return;
    if (hash === "trang-chu") {
      returnTo.current = "san-pham";
      setRange(0);
      setSort(0);
      setLimit(pageSize);
    }
    if (hash === "trang-chu" || hash.startsWith("sp-")) {
      window.scrollTo(0, 0);
    } else {
      returnTo.current = hash;
      list.current?.scrollIntoView();
      const activeTab = list.current?.querySelector('.shop-tabs button[aria-pressed="true"]');
      activeTab?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [hash]);

  function toggleLike(id: string) {
    const next = liked.includes(id) ? liked.filter(item => item !== id) : [...liked, id];
    setLiked(next);
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); } catch { /* Keep selections on this page. */ }
  }

  function browse(key: string, reset = true) {
    if (reset) {
      setLimit(pageSize);
      setRange(0);
      setSort(0);
    }
    if (hash === key) list.current?.scrollIntoView();
    else window.location.hash = key;
  }

  const { min, max } = priceRanges[range];
  const results = products.flatMap(product => {
    if (favorites && !liked.includes(product.id)) return [];
    if (searching && !matches(product, query)) return [];
    if (category !== categories[0] && category.name !== product.category) return [];
    const candidates = product.variants.filter(v => v.price >= min && v.price < max);
    return candidates.length ? [{ product, variant: chooseVariant(candidates) }] : [];
  });
  if (sort) results.sort((a,b) => (sort === 1 ? 1 : -1) * (a.variant.price - b.variant.price));

  return (
    <div className="guo-shop" id="trang-chu">
      <ShopHeader portalOrigin={portalOrigin} onSearch={term => {
        setQuery(term);
        browse(term ? "tim-kiem" : "san-pham");
      }} onBrowse={browse} hasFavorites={liked.length > 0} />
      {details ? (
        <ShopProduct key={hash} {...details} back={() => browse(returnTo.current, false)} liked={liked} toggleLike={toggleLike} />
      ) : (
        <main>
          <Hero />
          <section className="shop-shell shop-collection" id="san-pham" ref={list} aria-labelledby="collection-title">
            <div className="shop-collection-title">
              <h2 id="collection-title">{favorites ? "Sản phẩm yêu thích" : searching ? "Kết quả tìm kiếm" : "Sản phẩm của GUO"}</h2>
              <div className="shop-filters">
                <FilterSelect price options={priceRanges.map(r => r.label)} value={range} update={value => {
                  setRange(value);
                  setLimit(pageSize);
                  const topic = priceRanges[value]?.topic;
                  if (topic) trackPriceTool(topic);
                }} />
                <FilterSelect options={sorts} value={sort} update={value => {
                  setSort(value);
                  setLimit(pageSize);
                  if (value) trackPriceTool(value === 1 ? "sort_asc" : "sort_desc");
                }} />
              </div>
            </div>
            {favorites || searching ? (
              <div className="shop-filter-summary">
                <span>{results.length} sản phẩm{searching && " cho “" + query + "”"}</span>
                <button onClick={() => browse("san-pham")}><X size={16} /> Bỏ lọc</button>
              </div>
            ) : (
              <div className="shop-tabs" role="group" aria-label="Danh mục">
                {categories.map(c => (
                  <button key={c.key} aria-pressed={category.key === c.key} onClick={() => {
                    setLimit(pageSize);
                    browse(c.key, false);
                  }}>{c.name}</button>
                ))}
              </div>
            )}
            <div className="shop-grid">
              {results.slice(0, limit).map(item => (
                <ProductCard key={item.product.id} {...item} liked={liked} toggleLike={toggleLike} />
              ))}
            </div>
            {!results.length && (
              <div className="shop-empty">
                <h3>{favorites && !liked.length ? "Bạn chưa lưu sản phẩm nào" : "Chưa tìm thấy sản phẩm phù hợp"}</h3>
                <p>{favorites && !liked.length ? "Nhấn vào trái tim để lưu sản phẩm bạn thích." : "Thử đổi khoảng giá hoặc chọn danh mục khác."}</p>
                <button className="guo-primary" onClick={() => browse("san-pham")}>Xem tất cả sản phẩm <ArrowRight size={18} /></button>
              </div>
            )}
            {results.length > limit && (
              <div className="shop-more">
                <span aria-live="polite">Đã xem {limit} trên {results.length} sản phẩm</span>
                <button onClick={() => setLimit(limit + pageSize)}>Xem thêm <ChevronDown size={17} /></button>
              </div>
            )}
          </section>
        </main>
      )}
      <ShopFooter onBrowse={browse} />
    </div>
  );
}
