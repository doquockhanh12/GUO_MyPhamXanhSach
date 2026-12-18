import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Heart, MessageCircle, Minus, Plus, ShoppingBag } from "lucide-react";
import { useCart } from "@/components/Cart";
import { useAnalyticsConsent } from "@/components/Analytics";
import {
  trackInterest, trackPriority, trackSelect, trackVariant, trackView,
  type InterestTopic, type PriorityTopic
} from "@/lib/analytics";
import type { Product, Variant } from "@/lib/types";
import { categories, chooseVariant, consult, currency, detailsHash, discount, useCatalogue } from "./ShopCatalog";
import coverUrls from "@/data/cover-urls.json";

const ingredients: Record<string, string> = {
  "44499": "Arbutin, dẫn xuất vitamin C, glutathione và acetyl tyrosine.",
  "43600": "Dẫn xuất vitamin C, alpha arbutin, Melazero và hyaluronic acid.",
  "43115": "Panthenol (vitamin B5) và peptide đồng.",
  "38315": "Vitamin B5 và allantoin.",
  "8973": "Than tre và tràm trà.",
  "38980": "Đất sét và tràm trà.",
  "20673": "Tràm trà và nghệ.",
  "17404": "AHA, BHA và tràm trà.",
  "18664": "Vitamin C và niacinamide.",
  "26613": "5% AHA và 1% BHA.",
  "7016": "Tràm trà và chiết xuất hoa cúc.",
  "8982": "Tràm trà và dầu thực vật.",
  "18194": "Hoa hồng và cúc La Mã.",
  "9470": "Chiết xuất tơ tằm và tripeptide-29.",
  "7005": "Kaolin.",
  "18658": "Collagen.",
  "19555": "Chiết xuất vi tảo đỏ.",
  "38147": "Rau má, niacinamide và chiết xuất cúc La Mã.",
  "42737": "Alpha arbutin, niacinamide và kojic acid.",
  "43736": "Retinol dạng bọc và axit salicylic (BHA).",
  "42129": "Rau má, vitamin E, dầu hạnh nhân, dầu argan và dầu jojoba.",
  "43558": "Hạt cà phê Robusta và yến mạch nghiền mịn.",
  "43408": "Muối khoáng alum.",
  "9631": "Dầu và bơ thực vật.",
  "24094": "Dầu hạt nho, argan và bơ thực vật.",
  "20866": "Dầu jojoba và bơ hạt mỡ.",
};

const topicNames: Record<PriorityTopic, string> = {
  price: "Giá bán", ingredients: "Thành phần", benefits: "Công dụng",
  reviews: "Đánh giá", promotion: "Ưu đãi", shipping: "Giao hàng", other: "Khác",
};

function PriorityPoll({ product }: { product: Product }) {
  const key = "guo-priority-" + product.id;
  const [answered, setAnswered] = useState(() => {
    try { return !!sessionStorage.getItem(key); } catch { return false; }
  });
  const [choices] = useState(() => {
    // Vary the position of the choices so the first option is not always price.
    const values = Object.keys(topicNames) as PriorityTopic[];
    for (let i = values.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  });

  function respond(value: PriorityTopic) {
    if (answered) return;
    trackPriority(product, value);
    try { sessionStorage.setItem(key, "sent"); } catch { /* Keep the answer on this page. */ }
    setAnswered(true);
  }
  return (
    <section className="shop-poll" aria-label="Khảo sát tự nguyện">
      {answered ? <p role="status"><Check size={17} /> Cảm ơn bạn đã chia sẻ!</p> : (
        <>
          <h2>Điều gì quan trọng nhất khi bạn cân nhắc sản phẩm này?</h2>
          <p>Khảo sát tự nguyện. Chọn một yếu tố để gửi phản hồi.</p>
          <div>
            {choices.map(key => <button key={key} onClick={() => respond(key)}>{topicNames[key]}</button>)}
          </div>
        </>
      )}
    </section>
  );
}

export type Favorites = {
  liked: string[];
  toggleLike: (id: string) => void;
};

function HeartButton({ product, liked, toggleLike }: Favorites & { product: Product }) {
  const active = liked.includes(product.id);
  return (
    <button
      className="guo-icon shop-heart"
      aria-pressed={active}
      aria-label={(active ? "Bỏ yêu thích " : "Yêu thích ") + product.name}
      onClick={() => toggleLike(product.id)}
    >
      <Heart fill={active ? "currentColor" : "none"} />
    </button>
  );
}

type ProductProps = Favorites & { product: Product; variant: Variant };

export function ProductCard({ product, variant, ...favorites }: ProductProps) {
  const { add } = useCart();
  const available = variant.status === "Còn hàng";
  const simple = product.variants.length === 1 && available;
  const priceDrop = discount(variant);
  const href = detailsHash(product, variant);
  const open = () => trackSelect(product, variant);

  return (
    <article className="shop-card">
      <a href={href} onClick={open} className="shop-card-link">
        <div className="shop-card-art" data-item={product.id}>
          <img src={variant.image || product.images[0]} alt="" loading="lazy" width="360" height="360" />
          {!available && <small>{variant.status}</small>}
        </div>
        <div className="shop-card-copy">
          <span>{product.category}</span>
          <h3>{product.name}</h3>
          {product.variants.length > 1 && <small className="shop-card-variant">{variant.name}</small>}
          <div className="shop-prices">
            <strong>{currency.format(variant.price)}</strong>
            {priceDrop > 0 && <del>{currency.format(variant.originalPrice!)}</del>}
          </div>
        </div>
      </a>
      <HeartButton product={product} {...favorites} />
      {simple ? (
        <button className="guo-icon shop-card-action" aria-label={"Thêm vào giỏ " + product.name}
          onClick={() => add(product, variant, 1)}><Plus /></button>
      ) : (
        <a href={href} onClick={open} className="guo-icon shop-card-action" aria-label={"Xem " + product.name}>
          <ChevronRight />
        </a>
      )}
    </article>
  );
}

function Info({ product, topic, title, children }: {
  product: Product; topic: InterestTopic; title: string; children: ReactNode;
}) {
  return (
    <details onToggle={e => { if (e.currentTarget.open) trackInterest(product, topic); }}>
      <summary>{title}<Plus size={18} /></summary>
      <div>{children}</div>
    </details>
  );
}

function PriceDetails({ product }: { product: Product }) {
  return (
    <div className="shop-price-breakdown">
      {product.variants.map(v => {
        const measure = v.name.match(/^(\d+)\s*(ml|g)$/i);
        return <div key={v.id}>
          <span>{v.name === "Một quy cách" ? "Giá bán" : v.name}</span>
          <strong>{currency.format(v.price)}</strong>
          {measure && Number(measure[1]) > 0 && (
            <small>{currency.format(v.price / Number(measure[1]))}/{measure[2]}</small>
          )}
        </div>;
      })}
    </div>
  );
}

export function ShopProduct({ product, variant: initial, back, ...favorites }: ProductProps & { back: () => void }) {
  const { products } = useCatalogue();
  const { add } = useCart();
  const consent = useAnalyticsConsent();
  const [variantId, setVariantId] = useState(initial.id);
  const variant = product.variants.find(v => v.id === variantId) ?? initial;
  const [quantity, setQuantity] = useState(1);
  const illustration = product.id === "42129" ? "/hero.webp" : "";
  const photos = Array.from(new Set([illustration, ...product.images, ...product.variants.map(v => v.image)].filter(Boolean)));
  const [photo, setPhoto] = useState(() => illustration ? 0 : Math.max(0, photos.indexOf(initial.image)));
  const category = categories.find(c => c.name === product.category);
  const available = variant.status === "Còn hàng";
  const savings = discount(variant);
  const viewed = useRef(false);

  useEffect(() => {
    if (consent && !viewed.current) {
      trackView(product, variant);
      viewed.current = true;
    }
  }, [consent, product, variant]);

  function select(next: Variant) {
    if (variant.id === next.id) return;
    setVariantId(next.id);
    setQuantity(1);
    if (variant.image !== next.image) setPhoto(Math.max(0, photos.indexOf(next.image)));
    trackVariant(product, next);
  }

  const alternatives = products.filter(
    candidate => candidate.id !== product.id && candidate.category === product.category
  ).slice(0, 4);

  return (
    <main className="shop-shell shop-detail">
      <nav aria-label="Vị trí sản phẩm" className="shop-crumbs">
        <button onClick={back}><ArrowLeft size={17} /> Trở về</button>
        <span>/</span>
        <a href={"#" + (category?.key || "san-pham")}>{product.category}</a>
      </nav>
      <div className="shop-detail-columns">
        <div className="shop-photos">
          <div className="shop-big-photo">
            <img src={photos[photo]} alt={product.name} width="550" height="550"
              className={photos[photo] === illustration ? "shop-illustration" : undefined} />
            {photos[photo] === illustration && <span className="shop-caption">Ảnh minh họa</span>}
            {photos[photo] === product.images[0] && <img src={(coverUrls as Record<string, string>)[product.id]}
              className="shop-original" referrerPolicy="no-referrer" alt=""
              width="550" height="550"
              onLoad={event => { event.currentTarget.style.opacity = "1"; }} />}
            {photos.length > 1 && (
              <>
                <button className="guo-icon prev" aria-label="Ảnh trước"
                  onClick={() => setPhoto((photo + photos.length - 1) % photos.length)}><ChevronLeft /></button>
                <button className="guo-icon next" aria-label="Ảnh sau"
                  onClick={() => setPhoto((photo + 1) % photos.length)}><ChevronRight /></button>
              </>
            )}
          </div>
          {photos.length > 1 && <div className="shop-thumbnails">
            {photos.map((src, i) => (
              <button key={src} aria-label={"Xem ảnh " + (i + 1)} aria-pressed={i === photo} onClick={() => setPhoto(i)}>
                <img src={src} alt="" width="72" height="72" loading="lazy" />
              </button>
            ))}
          </div>}
        </div>
        <div className="shop-buy">
          <p className="shop-meta">{product.sku}</p>
          <h1>{product.name}</h1>
          <div className="shop-prices" aria-live="polite">
            <strong>{currency.format(variant.price)}</strong>
            {savings > 0 && <del>{currency.format(variant.originalPrice!)}</del>}
            <span className={available ? "is-available" : ""}>{variant.status}</span>
          </div>
          {product.variants.length > 1 && <fieldset className="shop-options">
            <legend>Lựa chọn</legend>
            {product.variants.map(v => <button
              key={v.id}
              aria-pressed={variant.id === v.id}
              onClick={() => select(v)}
            >{v.name}{v.status !== "Còn hàng" && " · " + v.status}</button>)}
          </fieldset>}
          <div className="shop-buy-actions">
            {available ? (
              <>
                <div className="shop-quantity">
                  <button aria-label="Giảm số lượng" onClick={() => setQuantity(quantity - 1)} disabled={quantity <= 1}><Minus size={16} /></button>
                  <output aria-label="Số lượng">{quantity}</output>
                  <button aria-label="Tăng số lượng" onClick={() => setQuantity(quantity + 1)} disabled={quantity >= 99}><Plus size={16} /></button>
                </div>
                <button className="guo-primary" onClick={() => add(product, variant, quantity)}>
                  <ShoppingBag size={18} /> Thêm vào giỏ
                </button>
              </>
            ) : (
              <button className="guo-primary" onClick={() => consult(product, variant)}>
                <MessageCircle size={18} /> Hỏi về tình trạng hàng
              </button>
            )}
            <HeartButton product={product} {...favorites} />
          </div>
          {available && (
            <button className="shop-ask" onClick={() => consult(product, variant)}>
              <MessageCircle size={17} /> Tư vấn về sản phẩm này
            </button>
          )}
          <div className="shop-info">
            <Info product={product} topic="benefits" title={product.category === "Bộ sản phẩm" || product.category === "Quà tặng" ? "Thông tin sản phẩm" : "Công dụng"}>
              {product.description}
            </Info>
            {ingredients[product.id] && (
              <Info product={product} topic="ingredients" title="Thành phần nổi bật">{ingredients[product.id]}</Info>
            )}
            <Info product={product} topic="price" title="Chi tiết giá"><PriceDetails product={product} /></Info>
            {savings > 0 && (
              <Info product={product} topic="promotion" title="Ưu đãi">
                Bạn tiết kiệm {currency.format(savings)} so với giá gốc {currency.format(variant.originalPrice!)}.
              </Info>
            )}
            <Info product={product} topic="shipping" title="Giao hàng">
              Sau khi nhận yêu cầu đặt hàng, GUO sẽ liên hệ xác nhận địa chỉ, phí vận chuyển và tổng tiền trước khi thanh toán.
            </Info>
          </div>
          {consent && <PriorityPoll product={product} />}
        </div>
      </div>
      <section className="shop-related">
        <h2>Cùng danh mục</h2>
        <div className="shop-grid">
          {alternatives.map(other => <ProductCard key={other.id} product={other} variant={chooseVariant(other.variants)} {...favorites} />)}
        </div>
      </section>
    </main>
  );
}
