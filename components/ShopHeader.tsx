import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowRight, ArrowUp, ChevronDown, Heart, Leaf, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { useCustomer } from "./Customer";
import { useCart } from "@/components/Cart";
import { trackSelect } from "@/lib/analytics";
import { categories, chooseVariant, consult, currency, detailsHash, giftCategory, matches, useCatalogue } from "./ShopCatalog";

type Popup = "search" | "menu" | "leaves";

const popupTitles: Record<Popup, string> = {
  search: "Tìm kiếm", menu: "Khám phá GUO", leaves: "Tích Lá cùng GUO",
};

type Props = {
  hasFavorites: boolean;
  onSearch: (query: string) => void;
  onBrowse: (key: string) => void;
};

function Logo() {
  return (
    <a className="guo-logo" href="#trang-chu" aria-label="GUO – Trang chủ">
      <span>GUO</span>
      <small>Mỹ phẩm xanh sạch</small>
    </a>
  );
}

type LeafPolicy = {unit: number; minimum: number; days: number; rewards: [number, number][]};

function Leaves() {
  const [policy, setPolicy] = useState<LeafPolicy | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/prices?view=leaves", {cache: "no-store", signal: controller.signal})
      .then(async res => res.ok ? (await res.json()).policy : null)
      .then(value => { if (!controller.signal.aborted) setPolicy(value || null); })
      .catch(() => { if (!controller.signal.aborted) setPolicy(null); });
    return () => controller.abort();
  }, []);
  if (policy === undefined) return <p role="status">Đang tải mức tích và đổi Lá…</p>;
  if (!policy) return <p role="status">Chưa tải được quy định Tích Lá. Vui lòng mở lại mục này sau.</p>;
  return (
    <div className="shop-leaves">
      <p>Mỗi {currency.format(policy.unit)} sau giảm giá được 1 Lá, tính riêng từng đơn và làm tròn xuống. Lá được cộng khi bạn xác nhận đã nhận hàng và không trả hàng.</p>
      <h3>Đổi Lá lấy voucher</h3>
      <dl>
        {policy.rewards.map(([points, amount]) => (
          <div key={points}>
            <dt><Leaf size={16} />{points} Lá</dt>
            <dd style={{textAlign:"right",margin:0}}>{currency.format(amount)}
              <small style={{display:"block",color:"var(--guo-muted)"}}>{policy.minimum>amount?"Đơn từ ":"Đơn trên "}{currency.format(Math.max(amount,policy.minimum))}</small>
            </dd>
          </div>
        ))}
      </dl>
      <p>Liên hệ GUO để đổi Lá. Báo nhân viên trước khi xác nhận đơn để dùng voucher. Mỗi voucher dùng một lần trong {policy.days} ngày, kể cả ngày cấp.</p>
      <p>GUO xét hạng vào tháng 1 và tháng 6 theo lịch sử Lá trong 36 tháng.</p>
    </div>
  );
}

function ShopSearch({ onSearch, close }: Pick<Props, "onSearch"> & { close: () => void }) {
  const { products } = useCatalogue();
  const [query, setQuery] = useState("");
  const results = products.filter(p => matches(p, query));
  return (
    <>
      <form className="shop-search" onSubmit={e => { e.preventDefault(); close(); onSearch(query.trim()); }}>
        <Search size={20} />
        <input
          autoFocus
          type="search"
          aria-label="Tên sản phẩm hoặc thành phần"
          placeholder="Tìm sản phẩm, thành phần…"
          autoComplete="off"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <button className="guo-icon" type="submit" aria-label="Tìm kiếm"><ArrowRight /></button>
      </form>
      <h3 aria-live="polite">{query.trim() ? results.length + " sản phẩm phù hợp" : "Gợi ý cho bạn"}</h3>
      <div className="shop-search-results">
        {results.slice(0, 5).map(product => {
          const variant = chooseVariant(product.variants);
          return (
            <a
              href={detailsHash(product)}
              key={product.id}
              onClick={() => { trackSelect(product, variant); close(); }}
            >
              <Image src={product.images[0]} alt="" width={52} height={52} quality={90} />
              <span>{product.name}<small>{currency.format(variant.price)}</small></span>
              <ArrowRight size={16} />
            </a>
          );
        })}
      </div>
      {results.length > 5 && (
        <button type="button" className="guo-primary" onClick={() => { close(); onSearch(query.trim()); }}>
          Xem tất cả {results.length} sản phẩm <ArrowRight size={18} />
        </button>
      )}
      {!results.length && <p>Thử tìm theo tên như “Body Oil” hoặc thành phần như “rau má”.</p>}
    </>
  );
}

export function ShopHeader({ hasFavorites, onSearch, onBrowse }: Props) {
  const profile = useCustomer();
  const { count, openCart } = useCart();
  const [popup, setPopup] = useState<Popup | null>(null);
  const [dropdown, setDropdown] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const categoriesMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (popup && el) {
      if (!el.open) el.showModal();
      el.scrollTop = 0;
      if (popup === "search") el.querySelector("input")?.focus();
    }
  }, [popup]);

  useEffect(() => {
    if (!dropdown) return;
    const closeOutside = (event: Event) => {
      if (!categoriesMenu.current?.contains(event.target as Node)) setDropdown(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setDropdown(false); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [dropdown]);

  function close() {
    dialog.current?.close();
    setPopup(null);
    setDropdown(false);
  }
  function browse(key: string) {
    close();
    onBrowse(key);
  }
  function categoryButtons() {
    return categories.map(c => (
      <button key={c.key} type="button" onClick={() => browse(c.key)}>
        {c.key === "san-pham" ? "Tất cả sản phẩm" : c.name}
      </button>
    ));
  }
  const title = popup && popupTitles[popup];

  return (
    <header className="shop-header">
      <div className="shop-shell shop-header-inner">
        <button className="guo-icon shop-menu-trigger" aria-label="Mở danh mục" onClick={() => setPopup("menu")}><Menu /></button>
        <Logo />
        <nav aria-label="Chính">
          <div className="shop-categories" ref={categoriesMenu}>
            <button type="button" aria-expanded={dropdown} onClick={() => setDropdown(!dropdown)}>
              Sản phẩm <ChevronDown size={15} />
            </button>
            {dropdown && <div className="shop-dropdown">{categoryButtons()}</div>}
          </div>
          <button onClick={() => browse("bo-san-pham")}>Bộ sản phẩm</button>
          <button onClick={() => browse(giftCategory.key)}>{giftCategory.name}</button>
          <button onClick={() => setPopup("leaves")}><Leaf size={16} /> Tích Lá</button>
          <button onClick={() => consult()}>Tư vấn</button>
        </nav>
        <div className="shop-actions">
          <button className="guo-icon shop-search-trigger" aria-label="Tìm kiếm" onClick={() => setPopup("search")}><Search /></button>
          <button className="guo-icon shop-favorites" aria-label="Sản phẩm yêu thích" onClick={() => browse("yeu-thich")}>
            <Heart fill={hasFavorites ? "currentColor" : "none"} />
          </button>
          <a className="guo-icon shop-account-trigger" aria-label="Tài khoản" href="/tai-khoan">
            <UserRound /><span>{profile ? profile.name.split(/\s+/).at(-1)?.slice(0,16) : "Tài khoản"}</span>
          </a>
          <button className="guo-icon" aria-label={"Giỏ hàng, " + count + " sản phẩm"} onClick={openCart}>
            <ShoppingBag /><span className="shop-count">{count}</span>
          </button>
        </div>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="shop-dialog-title"
        className="shop-dialog"
        onClose={() => setPopup(null)}
        onClick={e => { if (e.target === dialog.current) close(); }}
      >
        <div className="shop-dialog-inner">
          <div className="shop-modal-heading">
            <h2 id="shop-dialog-title">{title}</h2>
            <button className="guo-icon" aria-label="Đóng" onClick={close}><X /></button>
          </div>
          {popup === "search" && <ShopSearch onSearch={onSearch} close={close} />}
          {popup === "leaves" && <Leaves />}
          {popup === "menu" && (
            <div className="shop-mobile-menu">
              <a className="guo-account-mobile" href="/tai-khoan"><UserRound size={17} /> Tài khoản</a>
              {categoryButtons()}
              <button onClick={() => browse("yeu-thich")}><Heart size={17} /> Sản phẩm yêu thích</button>
              <button onClick={() => setPopup("leaves")}><Leaf size={17} /> Tích Lá</button>
              <button onClick={() => { close(); consult(); }}>Tư vấn <ArrowRight size={17} /></button>
            </div>
          )}
        </div>
      </dialog>
    </header>
  );
}

function BackToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > 280);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  if (!visible) return null;
  return (
    <button type="button" className="shop-back-top" aria-label="Lên đầu trang" onClick={() => {
      document.querySelector<HTMLElement>(".shop-header .guo-logo")?.focus({ preventScroll: true });
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
    }}>
      <ArrowUp size={24} aria-hidden />
    </button>
  );
}

export function ShopFooter({ onBrowse }: Pick<Props, "onBrowse">) {
  return (
    <footer className="shop-footer">
      <div className="shop-shell shop-footer-inner">
        <Logo />
        <button onClick={() => onBrowse("san-pham")}>Tất cả sản phẩm</button>
        <button onClick={() => onBrowse("yeu-thich")}>Yêu thích</button>
        <button onClick={() => consult()}>Liên hệ tư vấn</button>
        <button onClick={() => window.dispatchEvent(new Event("guo-consent"))}>Quyền riêng tư</button>
      </div>
      <p className="shop-project-note">Website thực hành thuộc đồ án EC213. Yêu cầu được ghi nhận trong hệ thống Odoo phục vụ học tập.</p>
      <BackToTop />
    </footer>
  );
}
