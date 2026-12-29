import {useCustomer} from "./Customer";
import {validCustomerEmail} from "@/lib/customer-email";
import Image from "next/image";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft, ArrowRight, Check, LoaderCircle, LockKeyhole, Minus, Plus,
  ShoppingBag, Trash2, X,
} from "lucide-react";
import { trackCart, trackCheckout, trackLead } from "@/lib/analytics";
import type { CartLine, Product, Variant } from "@/lib/types";
import { currency as vnd, inStock, stockLabel } from "./ShopCatalog";
import styles from "./Cart.module.css";
import {
  type BasketLine, maxLines, maxQuantity, storageKey, toStoredLine, serializeCart,
  checkoutKey, checkoutIntent, resumeCheckout, restoreCart, groupCart, selectCartLines, selectedCartLines, afterCartPurchase,
} from "@/lib/cart-state";

type CartContextValue = {
  count: number;
  openCart: () => void;
  add: (product: Product, variant: Variant, quantity: number) => void;
  buyNow: (product: Product, variant: Variant, quantity: number) => void;
};

type RequestKind = "order" | "consultation";
type Screen = "cart" | RequestKind;
type Receipt = { kind: RequestKind; reference: string | null; canTrack: boolean };
type StoredLine = { productId: string; variantId: string; quantity: number };

const CartContext = createContext<CartContextValue | null>(null);
function readCart(products: ReadonlyMap<string, Product>): BasketLine[] {
  try {
    return restoreCart(JSON.parse(localStorage.getItem(storageKey) || "[]"), products);
  } catch { return []; }
}

function consultationNote(event: Event, products: ReadonlyMap<string, Product>) {
  const detail = (event as CustomEvent<Partial<StoredLine>>).detail;
  const product = detail?.productId && products.get(detail.productId);
  if (!product) return "";
  const option = product.variants.find(variant => variant.id === detail.variantId);
  const choice = option && product.variants.length > 1 ? " (" + option.name + ")" : "";
  // The CRM can disambiguate consultations about two sizes of the same item.
  return "Mình muốn được tư vấn về " + product.name + choice + (option ? " · " + option.id : "") + ".";
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart cần nằm trong CartProvider.");
  return cart;
}

type CartProps = {
  children: ReactNode;
  catalogue: Product[];
  refresh: (force?: boolean, soldOutId?: string) => void;
};

export function CartProvider({ children, catalogue, refresh }: CartProps) {
  const profile = useCustomer();
  const products = useMemo(() => new Map(catalogue.map(p => [p.id, p])), [catalogue]);
  const [lines, setLines] = useState<BasketLine[]>([]);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState<{ message: string; success: boolean } | null>(null);
  const [direct, setDirect] = useState<CartLine | null>(null);
  const directRef = useRef<CartLine | null>(null);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);
  const [review, setReview] = useState("");
  const [draft, setDraft] = useState<FormData | null>(null);
  useEffect(() => { setDraft(null); }, [profile?.email]);
  const [accountIssue, setAccountIssue] = useState("");
  useEffect(() => { setAccountIssue(""); }, [profile?.email, profile?.verified]);
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [posting, setPosting] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<{ body: string; id: string } | null>(null);
  const latestLines = useRef<BasketLine[]>([]);
  const hydrated = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const selected = selectedCartLines(lines);
  const directProduct = direct && products.get(direct.product.id);
  const directVariant = directProduct && directProduct.variants.find(v => v.id === direct?.variant.id);
  const directCurrent = direct && directProduct && directVariant
    ? { product: directProduct, variant: directVariant, quantity: direct.quantity } : null;
  const orderLines: CartLine[] = direct ? (directCurrent ? [directCurrent] : []) : selected;
  const directChanged = !!direct && (!directCurrent || directCurrent.variant.price !== direct.variant.price ||
    directCurrent.variant.status !== direct.variant.status);
  const unavailable = orderLines.some(line => !inStock(line.variant));

  useEffect(() => {
    function restore() {
      latestLines.current = readCart(products);
      setLines(latestLines.current);
    }
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      restore();
      if (!directRef.current) setReview("Giỏ hàng vừa thay đổi ở một cửa sổ khác. Vui lòng xem lại trước khi đặt hàng.");
    }
    function consult(event: Event) {
      if (pending.current) return;
      directRef.current = null;
      setDirect(null);
      setNotice("");
      setNote(consultationNote(event, products));
      setScreen("consultation");
    }
    if (!hydrated.current) {
      restore();
      hydrated.current = true;
      const url = new URL(window.location.href);
      if (url.searchParams.get("checkout") === "1") {
        url.searchParams.delete("checkout");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        let intent: string|null = null;
        try {
          intent = sessionStorage.getItem(checkoutKey);
          sessionStorage.removeItem(checkoutKey);
        } catch { /* Return to the current basket for manual review. */ }
        const resume = resumeCheckout(intent, latestLines.current, products);
        if (resume) {
          directRef.current = resume.direct;
          setDirect(resume.direct);
          setScreen("order");
        } else {
          setScreen("cart");
          setReview("Vui lòng kiểm tra lại các sản phẩm trước khi thanh toán.");
        }
      }
    } else {
      // Retain sold-out lines until the shopper removes them or the variant returns.
      const previous = latestLines.current;
      const next = previous.flatMap(line => {
        const product = products.get(line.product.id);
        const variant = product?.variants.find(item => item.id === line.variant.id);
        return product && variant
          ? [{ ...line, product, variant }] : [];
      });
      if (previous.length !== next.length || next.some(({ variant }, i) =>
        variant.price !== previous[i].variant.price || variant.status !== previous[i].variant.status
      )) {
        // A change to an unselected cart item must not block a selected-only checkout.
        if (!directRef.current && previous.some(line => line.selected && !next.some(n =>
          n.variant.id === line.variant.id && n.variant.price === line.variant.price && n.variant.status === line.variant.status
        ))) setReview("Giá hoặc tình trạng sản phẩm đã chọn vừa thay đổi. Vui lòng xem lại.");
        // Price and availability are never part of the persisted cart.
        if (previous.length !== next.length) saveCart(next);
        else {
          latestLines.current = next;
          setLines(next);
        }
      }
    }
    window.addEventListener("storage", sync);
    window.addEventListener("guo-consult", consult);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("guo-consult", consult);
    };
  }, [products]);

  const isOpen = screen !== null;
  useEffect(() => {
    const panel = dialog.current;
    if (!isOpen || !panel) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.showModal();
    return () => {
      panel.close();
      document.body.style.overflow = overflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (screen) title.current?.focus();
  }, [screen, receipt]);

  function saveCart(next: BasketLine[]) {
    latestLines.current = next;
    setLines(next);
    try {
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(serializeCart(next)));
      else localStorage.removeItem(storageKey);
    } catch {
      // Buying still works in a tab with local storage disabled.
    }
  }

  function changeQuantity(product: Product, variant: Variant, delta: number, quiet = false) {
    if (pending.current || !Number.isInteger(delta) || !delta) return;
    const current = latestLines.current;
    const existing = current.find(line => line.variant.id === variant.id);
    function report(message: string, success = false) {
      if (quiet) setToast({ message, success });
      else setNotice(success ? "" : message);
    }
    if (!inStock(variant) && delta > 0) return report("Sản phẩm đã hết hàng.");
    if (!existing && current.length >= maxLines) {
      return report("Giỏ hàng có tối đa 50 lựa chọn. Hãy bớt một sản phẩm trước khi thêm.");
    }
    const previous = existing?.quantity ?? 0;
    const quantity = Math.max(0, Math.min(maxQuantity, previous + delta));
    if (quantity === previous) {
      if (delta > 0) report("Giỏ hàng đã đạt giới hạn 99 sản phẩm cho lựa chọn này.");
      return;
    }
    setReview("");
    const updated: BasketLine = {
      product, variant, quantity,
      addedAt: existing ? existing.addedAt : new Date().toISOString(),
      selected: existing ? existing.selected : true,
    };
    const next = existing
      ? current.map(line => line === existing ? updated : line).filter(line => line.quantity > 0)
      : [...current, updated];
    saveCart(next);
    trackCart(quantity > previous ? "add_to_cart" : "remove_from_cart", {
      ...updated, quantity: Math.abs(quantity - previous),
    });
    if (previous + delta > maxQuantity) report("Đã thêm đến giới hạn 99 sản phẩm.", quiet);
    else report(quantity > previous ? "Đã thêm vào giỏ hàng" : "", true);
  }

  function selectLines(items: BasketLine[], checked: boolean) {
    if (pending.current) return;
    saveCart(selectCartLines(latestLines.current, new Set(items.map(line => line.variant.id)), checked));
    setNotice("");
    setReview("");
  }

  function openCart() {
    directRef.current = null;
    setDirect(null);
    setToast(null);
    setNotice("");
    setScreen("cart");
    refresh();
  }

  function add(product: Product, variant: Variant, quantity: number) {
    if (pending.current || !Number.isInteger(quantity) || quantity < 1) return;
    changeQuantity(product, variant, quantity, true);
  }

  function buyNow(product: Product, variant: Variant, quantity: number) {
    if (pending.current || !inStock(variant) || !Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) return;
    const line = { product, variant, quantity };
    directRef.current = line;
    setDirect(line);
    setToast(null);
    setNotice("");
    setReview("");
    setDraft(null);
    setScreen("order");
    refresh();
    trackCheckout([line]);
  }

  function close() {
    if (pending.current) return;
    setScreen(null);
    directRef.current = null;
    setDirect(null);
    setReceipt(null);
    setDraft(null);
    setNotice("");
    setNote("");
    attempt.current = null;
  }

  function continueWithAccount(register = false) {
    const accountPath = "/tai-khoan" + (register ? "#dang-ky" : "#dang-nhap");
    try {
      if (!direct && checkoutIntent(null,readCart(products)) !== checkoutIntent(null,latestLines.current))
        throw Error("Cart unavailable");
      sessionStorage.setItem(checkoutKey, checkoutIntent(direct,latestLines.current));
    } catch {
      // Keep this in-memory basket alive if the browser blocks storage.
      window.open(accountPath,"_blank","noopener");
      setAccountIssue("Sau khi đăng nhập và xác minh email ở tab tài khoản, hãy quay lại đây.");
      return;
    }
    window.location.assign("/tai-khoan?checkout=1" + (register ? "#dang-ky" : "#dang-nhap"));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !screen || screen === "cart") return;
    const isOrder = screen === "order";
    if (isOrder && (!profile?.verified || accountIssue)) return;
    if (isOrder && (!orderLines.length || unavailable || review || directChanged)) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (field: string) => String(data.get(field) ?? "").trim();
    const name = read("name");
    const phone = read("phone").replace(/[\s().-]/g, "");
    const address = read("address");
    const email = isOrder ? profile!.email : read("email");
    const message = read("message");
    function invalid(field: string, reason: string) {
      const input = form.elements.namedItem(field) as HTMLInputElement | HTMLTextAreaElement;
      input.setCustomValidity(reason);
      input.reportValidity();
    }

    setNotice("");
    if (name.length < 2) return invalid("name", "Nhập họ tên có ít nhất 2 ký tự.");
    if (!/^(?:0|\+84)(?:[35789]\d{8}|2\d{9})$/.test(phone)) {
      return invalid("phone", "Nhập số điện thoại Việt Nam bắt đầu bằng 0 hoặc +84.");
    }
    if (!email) return invalid("email", isOrder ? "Nhập email để nhận xác nhận đơn hàng." : "Nhập email để GUO liên hệ tư vấn.");
    if (!validCustomerEmail(email)) {
      return invalid("email", "Kiểm tra lại địa chỉ email của bạn.");
    }
    if (isOrder && address.length < 6) return invalid("address", "Nhập địa chỉ giao hàng đầy đủ.");
    const payload = {
      kind: screen, name, phone,
      email,
      address: isOrder ? address : undefined,
      message: message || undefined,
      lines: isOrder ? orderLines.map(line => ({ ...toStoredLine(line), price: line.variant.price })) : [],
    };
    const body = JSON.stringify(payload);
    if (attempt.current?.body !== body) {
      attempt.current = { body, id: crypto.randomUUID() };
    }
    pending.current = true;
    setPosting(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch("/api/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: attempt.current.id }),
        signal: controller.signal,
      });
      const result = await response.json();
      const pendingNumber = isOrder && result?.reference === null;
      if (!response.ok || result?.ok !== true || (!pendingNumber && (typeof result.reference !== "string" || !result.reference))) {
        if (isOrder && ["LOGIN_REQUIRED", "EMAIL_UNVERIFIED", "ACCOUNT_CHANGED"].includes(result?.code)) {
          setDraft(null);
          setAccountIssue(result.error);
          return;
        }
        if (isOrder && response.status === 409 &&
            ["OUT_OF_STOCK", "INSUFFICIENT_STOCK", "STALE_PRICE"].includes(result?.code)) {
          const line = orderLines.find(item => item.variant.id === result.variantId);
          const choice = line && line.product.variants.length > 1 ? " (" + line.variant.name + ")" : "";
          const item = line ? line.product.name + choice : "Sản phẩm";
          const soldOut = result.code === "OUT_OF_STOCK";
          setReview(soldOut ? item + " · Hết hàng" : result.code === "INSUFFICIENT_STOCK"
            ? "Vui lòng điều chỉnh số lượng " + (line ? "của " + item : "trong giỏ hàng") + "."
            : "Giá vừa thay đổi. Vui lòng xem lại giỏ hàng.");
          refresh(true, soldOut ? line?.variant.id : undefined);
          return;
        }
        if (isOrder && result?.code === "INVENTORY_UNAVAILABLE") {
          setNotice("GUO chưa thể nhận đơn lúc này. Vui lòng thử lại sau.");
          refresh(true);
          return;
        }
        setNotice(typeof result?.error === "string" ? result.error : "GUO chưa nhận được yêu cầu. Vui lòng thử lại.");
        return;
      }
      if (isOrder) {
        // A second tab may have added items while the order was being submitted.
        if (!direct) saveCart(afterCartPurchase(latestLines.current, orderLines));
        setReview("");
        setDraft(null);
        refresh();
      }
      attempt.current = null;
      if (!isOrder) {
        // The customer can continue straight into checkout. Keep the three
        // contact fields in this dialog only, never in cart storage or a URL.
        const contact = new FormData();
        contact.set("name", name);
        contact.set("phone", phone);
        contact.set("email", email);
        setDraft(contact);
      }
      setReceipt({ kind: screen, reference: result.reference,
        canTrack: !profile || profile.email.toLowerCase() === email.toLowerCase() });
    } catch {
      setNotice(isOrder ? "Chưa xác nhận được kết quả. Vui lòng kiểm tra Đơn hàng trong tài khoản trước khi gửi lại."
          : "Chưa nhận được xác nhận từ GUO. Hãy kiểm tra kết nối và gửi lại yêu cầu này.");
      return;
    } finally {
      window.clearTimeout(timer);
      pending.current = false;
      setPosting(false);
    }
    trackLead(screen);
  }

  const count = lines.reduce((total, line) => total + line.quantity, 0);
  const orderCount = orderLines.reduce((total, line) => total + line.quantity, 0);
  const subtotal = orderLines.reduce((total, line) =>
    total + (inStock(line.variant) ? line.variant.price * line.quantity : 0), 0);
  const order = screen === "order";
  const needsAccount = order && (!profile?.verified || !!accountIssue) && !posting;
  const formVisible = order || screen === "consultation";
  const warning = screen === "consultation" ? notice : directChanged
    ? "Giá hoặc tồn kho vừa thay đổi. Hãy quay lại sản phẩm và kiểm tra lựa chọn."
    : unavailable ? (direct ? "Sản phẩm đã hết hàng." : "Vui lòng bỏ chọn sản phẩm hết hàng trước khi thanh toán.") : review || notice;
  const mustReview = order && (unavailable || !!review || directChanged) && !posting;
  const heading = { cart: "Giỏ hàng", order: "Thông tin đặt hàng", consultation: "Tư vấn sản phẩm" };
  const displayEmpty = (!lines.length && screen === "cart" || !orderLines.length && order && !directChanged) && !posting;

  function draftValue(field: "name"|"phone"|"address"|"email"|"message") {
    const saved = order ? draft?.get(field) : null;
    return String(saved ?? (field !== "message" ? profile?.[field] ?? "" : ""));
  }

  function goBack() {
    if (direct) { close(); return; }
    if (formRef.current) setDraft(new FormData(formRef.current));
    setNotice("");
    setScreen("cart");
  }

  return (
    <CartContext.Provider value={{ count, openCart, add, buyNow }}>
      {children}
      <div className={styles.toastRegion} role="status" aria-live="polite" aria-atomic="true">
        {toast && <div className={styles.toast}>{toast.success ? <Check size={19} /> : <ShoppingBag size={19} />}{toast.message}</div>}
      </div>
      {screen && (
        <dialog
          ref={dialog}
          aria-labelledby="guo-cart-title"
          className={styles.dialog}
          onCancel={event => { event.preventDefault(); close(); }}
          onClick={event => { if (event.target === event.currentTarget) close(); }}
        >
          <div className={styles.panel}>
            <header className={styles.head}>
              {order && !receipt && (
                <button type="button" className={styles.icon} onClick={goBack} disabled={posting} aria-label={direct ? "Về sản phẩm" : "Về giỏ hàng"}>
                  <ArrowLeft size={21} />
                </button>
              )}
              <h2 id="guo-cart-title" ref={title} tabIndex={-1}>
                {receipt ? "Đã nhận yêu cầu" : needsAccount ? "Tiếp tục đặt hàng" : heading[screen]}
                {screen === "cart" && count > 0 && <span> ({count})</span>}
              </h2>
              <button type="button" className={styles.icon} onClick={close} disabled={posting} aria-label="Đóng">
                <X size={21} />
              </button>
            </header>

            {receipt ? (
              <div className={styles.message} role="status">
                <span className={styles.emblem}><Check size={32} /></span>
                <strong>Cảm ơn bạn đã chọn GUO</strong>
                {receipt.reference
                  ? <p>{receipt.kind === "order" ? "Mã đơn hàng" : "Mã tư vấn"} <b>{receipt.reference}</b></p>
                  : <p>GUO đã nhận đơn. Bạn có thể xem mã trong mục Đơn hàng, không cần đặt lại.</p>}
                <p>{receipt.kind === "order"
                  ? "Đơn đang chờ xác nhận. GUO sẽ gửi email khi nhân viên xác nhận đơn."
                  : "GUO sẽ liên hệ theo số điện thoại bạn đã cung cấp để tư vấn sản phẩm."}</p>
                {receipt.kind === "order" && (!profile?.verified || !receipt.canTrack) &&
                  <p>Dùng tài khoản GUO đã xác minh bằng email đặt hàng để xem đơn và Lá.</p>}
                {receipt.kind === "order" && receipt.canTrack &&
                  <a className={styles.primary} href="/tai-khoan#don-hang">Theo dõi đơn hàng <ArrowRight size={18}/></a>}
                {receipt.kind === "consultation" && lines.length > 0 &&
                  <button className={styles.primary} type="button" onClick={() => {
                    setReceipt(null);
                    setNote("");
                    openCart();
                  }}>Xem giỏ hàng <ShoppingBag size={18}/></button>}
                <button type="button" className={(receipt.kind === "order" ? receipt.canTrack : lines.length > 0) ? styles.secondary : styles.primary}
                  onClick={close}>Tiếp tục mua sắm</button>
              </div>
            ) : needsAccount ? (
              <div className={styles.message} role="status">
                <span className={styles.emblem}><LockKeyhole size={30}/></span>
                {profile === undefined ? <p>Đang kiểm tra tài khoản…</p> : <>
                  <strong>{accountIssue || (profile ? "Xác minh email để đặt hàng" : "Đăng nhập GUO để đặt hàng")}</strong>
                  <p>{profile ? "Email đã xác minh giúp GUO gắn đơn và Lá vào đúng tài khoản."
                    : "Đăng nhập hoặc đăng ký, sau đó xác minh email. GUO sẽ giữ lại các sản phẩm bạn đã chọn."}</p>
                  <button type="button" className={styles.primary} onClick={() => continueWithAccount()}>
                    {accountIssue ? "Kiểm tra tài khoản" : profile ? "Xác minh email" : "Đăng nhập"} <ArrowRight size={18}/>
                  </button>
                  {!profile && <button type="button" className={styles.secondary} onClick={() => continueWithAccount(true)}>Tạo tài khoản</button>}
                </>}
              </div>
            ) : displayEmpty ? (
              <div className={styles.message}>
                <span className={styles.emblem}><ShoppingBag size={30} /></span>
                <strong>Giỏ hàng đang trống</strong>
                {warning && <p role="alert">{warning}</p>}
                <a href="#san-pham" className={styles.primary} onClick={close}>Khám phá sản phẩm <ArrowRight size={18} /></a>
              </div>
            ) : (
              <>
                <div className={styles.scroll} key={screen}>
                  {screen === "cart" && (
                    <div className={styles.basket}>
                      <div className={styles.selectAll}>
                        <GroupCheckbox items={lines} label="Chọn tất cả" change={selectLines} />
                        <span>{selected.length}/{lines.length} đã chọn</span>
                      </div>
                      {groupCart(lines).map(group => {
                        const date = group.day ? group.day.split("-").reverse().join("/") : "Ngày thêm chưa xác định";
                        return <section className={styles.dayGroup} key={group.day}>
                          <h3 className={styles.date}>{group.day ? "Ngày " + date : date}</h3>
                          {group.categories.map(category => (
                            <section className={styles.category} key={category.name}>
                              <div className={styles.categoryHead}>
                                <GroupCheckbox items={category.items} label={category.name} change={selectLines} />
                                <span>{category.items.length} lựa chọn</span>
                              </div>
                              <ul className={styles.list}>
                                {category.items.map(line => <BasketItem key={line.variant.id} line={line}
                                  change={changeQuantity} select={checked => selectLines([line], checked)} />)}
                              </ul>
                            </section>
                          ))}
                        </section>;
                      })}
                    </div>
                  )}
                  {formVisible && (
                    <>
                      {order && (
                        <details className={styles.overview}>
                          <summary>Xem {orderCount} sản phẩm trong đơn</summary>
                          {orderLines.map(({ product, variant, quantity }) => (
                            <div className={styles.row} key={variant.id}>
                              <span>{product.name} {product.variants.length > 1 && (" · " + variant.name)} × {quantity}</span>
                              <b>{inStock(variant) ? vnd.format(variant.price * quantity) : stockLabel(variant)}</b>
                            </div>
                          ))}
                        </details>
                      )}
                      <form
                        id="guo-request"
                        ref={formRef}
                        noValidate
                        onSubmit={submit}
                        onInput={event => {
                          (event.target as HTMLInputElement).setCustomValidity("");
                          if (notice) setNotice("");
                        }}
                      >
                        <fieldset className={styles.form} key={profile?.email || "guest"} disabled={posting}>
                          {!order && <p>Để lại thông tin để GUO liên hệ và cùng bạn chọn sản phẩm phù hợp.</p>}
                          <label>Họ và tên <span>(bắt buộc)</span>
                            <input name="name" autoComplete="name" required maxLength={100} defaultValue={draftValue("name")} />
                          </label>
                          <label>Số điện thoại <span>(bắt buộc)</span>
                            <input name="phone" type="tel" autoComplete="tel" required maxLength={25} defaultValue={draftValue("phone")} />
                          </label>
                          {order && (
                            <label>Địa chỉ giao hàng <span>(bắt buộc)</span>
                              <textarea name="address" rows={2} autoComplete="street-address" required maxLength={400}
                                defaultValue={draftValue("address")}
                                placeholder="Số nhà, đường, phường hoặc xã, tỉnh hoặc thành phố" />
                            </label>
                          )}
                          <label>{order ? "Email nhận xác nhận đơn" : "Email"} <span>(bắt buộc)</span>
                            {order ? <input type="email" name="email" readOnly value={profile?.email ?? ""} />
                              : <input type="email" name="email" required autoComplete="email" maxLength={254} defaultValue={draftValue("email")} />}
                            {order && <small>Email đã xác minh dùng để nhận xác nhận đơn và tích Lá.</small>}
                          </label>
                          <label>{order ? "Ghi chú giao hàng" : "Nội dung tư vấn"} <span>(tuỳ chọn)</span>
                            <textarea name="message" rows={order ? 2 : 3} maxLength={2000} defaultValue={order ? draftValue("message") : note} />
                          </label>
                        </fieldset>
                      </form>
                    </>
                  )}
                </div>
                <footer className={styles.footer}>
                  {screen !== "consultation" && (
                    <div className={styles.total}><span>Tạm tính{screen === "cart" && <small> ({orderCount} sản phẩm)</small>}</span><b>{vnd.format(subtotal)}</b></div>
                  )}
                  {formVisible ? (
                    <p className={styles.privacy}>
                      <LockKeyhole size={16} />
                      <span>Đây là trang thực hành. Thông tin được lưu trên Odoo để {order
                        ? "xử lý yêu cầu đặt hàng. Chưa phát sinh thanh toán."
                        : "xử lý yêu cầu tư vấn. Vui lòng không gửi thông tin sức khỏe."}</span>
                    </p>
                  ) : (
                    <p>GUO sẽ liên hệ xác nhận đơn hàng và phí giao hàng. Bạn chưa cần thanh toán.</p>
                  )}
                  {warning && <p className={styles.alert} role="alert">{warning}</p>}
                  {mustReview ? (
                    <button type="button" className={styles.primary} onClick={goBack}>{direct ? "Xem lại sản phẩm" : "Xem lại giỏ hàng"}</button>
                  ) : formVisible ? (
                    <button className={styles.primary} type="submit" form="guo-request" disabled={posting || (order && !orderLines.length)}>
                      {posting ? <><LoaderCircle size={18} className={styles.spin} /> Đang gửi…</>
                        : order ? "Gửi yêu cầu đặt hàng" : "Gửi yêu cầu tư vấn"}
                    </button>
                  ) : (
                    <>
                      <button type="button" className={styles.primary} disabled={!selected.length || unavailable} onClick={() => {
                        setNotice("");
                        setReview("");
                        setScreen("order");
                        refresh();
                        trackCheckout(selected);
                      }}>Thanh toán <ArrowRight size={18} /></button>
                      <button type="button" className={styles.secondary} onClick={close}>Tiếp tục mua sắm</button>
                    </>
                  )}
                </footer>
              </>
            )}
          </div>
        </dialog>
      )}
    </CartContext.Provider>
  );
}

function GroupCheckbox({ items, label, change }: {
  items: BasketLine[]; label: string; change: (items: BasketLine[], checked: boolean) => void;
}) {
  const eligible = items.filter(line => inStock(line.variant));
  const checked = eligible.length > 0 && eligible.every(line => line.selected) &&
    !items.some(line => !inStock(line.variant) && line.selected);
  const mixed = !checked && items.some(line => line.selected);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (input.current) input.current.indeterminate = mixed; }, [mixed]);
  return <label className={styles.groupCheck}>
    <input ref={input} type="checkbox" checked={checked} disabled={!eligible.length && !mixed}
      onChange={() => change(items, !checked && eligible.length > 0)} />
    <span>{label}</span>
  </label>;
}

function BasketItem({ line, change, select }: {
  line: BasketLine;
  select: (checked: boolean) => void;
  change: (product: Product, variant: Variant, delta: number) => void;
}) {
  const { product, variant, quantity } = line;
  const available = inStock(variant);
  const label = product.variants.length > 1 ? product.name + " " + variant.name : product.name;
  return (
    <li className={styles.item}>
      <input className={styles.itemCheck} type="checkbox" checked={line.selected}
        disabled={!available && !line.selected} aria-label={"Chọn " + label}
        onChange={e => select(e.target.checked)} />
      <Image
        src={variant.image || product.images[0]}
        alt=""
        width={96}
        height={110}
        quality={90}
        className={styles.image}
      />
      <div className={styles.itemDetails}>
        <div className={styles.name}>
          <h3>{product.name}</h3>
          <button type="button" onClick={() => change(product, variant, -quantity)}
            aria-label={"Xoá " + label} className={styles.remove}>
            <Trash2 size={17} />
          </button>
        </div>
        {product.variants.length > 1 && <p>{variant.name}</p>}
        <div className={styles.controls}>
          <div className={styles.stepper}>
            <button type="button" onClick={() => change(product, variant, -1)}
              aria-label={"Giảm số lượng " + label} disabled={!available || quantity <= 1}><Minus size={14} /></button>
            <span aria-live="polite">{quantity}</span>
            <button type="button" onClick={() => change(product, variant, 1)}
              aria-label={"Tăng số lượng " + label} disabled={!available || quantity >= maxQuantity}><Plus size={14} /></button>
          </div>
          <strong>{available ? vnd.format(variant.price * quantity) : stockLabel(variant)}</strong>
        </div>
      </div>
    </li>
  );
}
