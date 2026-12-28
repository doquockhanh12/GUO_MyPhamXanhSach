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

type CartContextValue = {
  count: number;
  openCart: () => void;
  add: (product: Product, variant: Variant, quantity: number) => void;
};

type RequestKind = "order" | "consultation";
type Screen = "cart" | RequestKind;
type Receipt = { kind: RequestKind; reference: string };
type StoredLine = { productId: string; variantId: string; quantity: number };

const CartContext = createContext<CartContextValue | null>(null);
const storageKey = "guo.cart.v1";
const maxLines = 50;
const maxQuantity = 99;

function toStoredLine({ product, variant, quantity }: CartLine): StoredLine {
  return { productId: product.id, variantId: variant.id, quantity };
}

function readCart(products: ReadonlyMap<string, Product>): CartLine[] {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(stored)) return [];
    const items = new Map<string, CartLine>();
    for (const row of stored) {
      const product = products.get(row?.productId);
      const variant = product?.variants.find(option => option.id === row.variantId);
      if (!product || !variant) continue;
      if (!Number.isInteger(row.quantity) || row.quantity < 1) continue;
      items.set(variant.id, { product, variant, quantity: Math.min(row.quantity, maxQuantity) });
      if (items.size === maxLines) break;
    }
    return Array.from(items.values());
  } catch {
    return [];
  }
}

function consultationNote(event: Event, products: ReadonlyMap<string, Product>) {
  const detail = (event as CustomEvent<Partial<StoredLine>>).detail;
  const product = detail?.productId && products.get(detail.productId);
  if (!product) return "";
  const option = product.variants.find(variant => variant.id === detail.variantId);
  const choice = option && product.variants.length > 1 ? " (" + option.name + ")" : "";
  return "Mình muốn được tư vấn về " + product.name + choice + ".";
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
  const [lines, setLines] = useState<CartLine[]>([]);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState("");
  const [draft, setDraft] = useState<FormData | null>(null);
  useEffect(() => { setDraft(null); }, [profile?.email]);
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [posting, setPosting] = useState(false);
  const pending = useRef(false);
  const attempt = useRef<{ body: string; id: string } | null>(null);
  const latestLines = useRef<CartLine[]>([]);
  const hydrated = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const unavailable = lines.some(line => !inStock(line.variant));

  useEffect(() => {
    function restore() {
      latestLines.current = readCart(products);
      setLines(latestLines.current);
    }
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      restore();
      setReview("Giỏ hàng vừa thay đổi ở một cửa sổ khác. Vui lòng xem lại trước khi đặt hàng.");
    }
    function consult(event: Event) {
      if (pending.current) return;
      setNote(consultationNote(event, products));
      setScreen("consultation");
    }
    if (!hydrated.current) {
      restore();
      hydrated.current = true;
    } else {
      // Retain sold-out lines until the shopper removes them or the variant returns.
      const previous = latestLines.current;
      const next = previous.flatMap(line => {
        const product = products.get(line.product.id);
        const variant = product?.variants.find(item => item.id === line.variant.id);
        return product && variant
          ? [{ product, variant, quantity: line.quantity }] : [];
      });
      if (previous.length !== next.length || next.some(({ variant }, i) =>
        variant.price !== previous[i].variant.price || variant.status !== previous[i].variant.status
      )) {
        setReview("Giá hoặc tình trạng sản phẩm vừa thay đổi. Vui lòng xem lại giỏ hàng.");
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

  function saveCart(next: CartLine[]) {
    latestLines.current = next;
    setLines(next);
    try {
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(next.map(toStoredLine)));
      else localStorage.removeItem(storageKey);
    } catch {
      // Buying still works in a tab with local storage disabled.
    }
  }

  function changeQuantity(product: Product, variant: Variant, delta: number) {
    if (pending.current || !Number.isInteger(delta) || !delta) return;
    const current = latestLines.current;
    const existing = current.find(line => line.variant.id === variant.id);
    setNotice("");
    if (!inStock(variant) && delta > 0) {
      setNotice("Hết hàng");
      return;
    }
    if (!existing && current.length >= maxLines) {
      setNotice("Một đơn có tối đa 50 lựa chọn. Bạn hãy bớt một sản phẩm trước khi thêm.");
      return;
    }
    const previous = existing?.quantity ?? 0;
    const quantity = Math.max(0, Math.min(maxQuantity, previous + delta));
    if (previous + delta > maxQuantity) {
      setNotice("Giỏ hàng đã đạt giới hạn 99 sản phẩm cho lựa chọn này.");
    }
    if (quantity === previous) return;
    setReview("");
    const updated = { product, variant, quantity };
    const next = existing
      ? current.map(line => line === existing ? updated : line).filter(line => line.quantity > 0)
      : [...current, updated];
    saveCart(next);
    trackCart(quantity > previous ? "add_to_cart" : "remove_from_cart", {
      ...updated, quantity: Math.abs(quantity - previous),
    });
  }

  function openCart() {
    setScreen("cart");
    refresh();
  }

  function add(product: Product, variant: Variant, quantity: number) {
    if (pending.current || quantity < 1) return;
    changeQuantity(product, variant, quantity);
    openCart();
  }

  function close() {
    if (pending.current) return;
    setScreen(null);
    setReceipt(null);
    setDraft(null);
    setNotice("");
    setNote("");
    attempt.current = null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !screen || screen === "cart") return;
    const isOrder = screen === "order";
    if (isOrder && (!lines.length || unavailable || review)) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (field: string) => String(data.get(field) ?? "").trim();
    const name = read("name");
    const phone = read("phone").replace(/[\s().-]/g, "");
    const address = read("address");
    const email = read("email");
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
      lines: isOrder ? lines.map(line => ({ ...toStoredLine(line), price: line.variant.price })) : [],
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
      if (!response.ok || result?.ok !== true || typeof result.reference !== "string" || !result.reference) {
        if (isOrder && response.status === 409 &&
            ["OUT_OF_STOCK", "INSUFFICIENT_STOCK", "STALE_PRICE"].includes(result?.code)) {
          const line = lines.find(item => item.variant.id === result.variantId);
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
        const submitted = new Map(lines.map(line => [line.variant.id, line.quantity]));
        const remaining = latestLines.current.map(line => ({
          ...line, quantity: line.quantity - (submitted.get(line.variant.id) ?? 0),
        }));
        saveCart(remaining.filter(line => line.quantity > 0));
        setReview("");
        setDraft(null);
        refresh();
      }
      attempt.current = null;
      setReceipt({ kind: screen, reference: result.reference });
    } catch {
      setNotice("Chưa nhận được xác nhận từ GUO. Hãy kiểm tra kết nối và gửi lại yêu cầu này.");
      return;
    } finally {
      window.clearTimeout(timer);
      pending.current = false;
      setPosting(false);
    }
    trackLead(screen);
  }

  const count = lines.reduce((total, line) => total + line.quantity, 0);
  const subtotal = lines.reduce((total, line) =>
    total + (inStock(line.variant) ? line.variant.price * line.quantity : 0), 0);
  const order = screen === "order";
  const formVisible = order || screen === "consultation";
  const warning = screen === "consultation" ? notice : unavailable
    ? "Vui lòng xóa sản phẩm hết hàng khỏi giỏ trước khi đặt hàng." : review || notice;
  const mustReview = order && (unavailable || !!review) && !posting;
  const heading = { cart: "Giỏ hàng", order: "Thông tin đặt hàng", consultation: "Tư vấn sản phẩm" };
  const displayEmpty = !lines.length && screen !== "consultation" && !posting;

  function draftValue(field: "name"|"phone"|"address"|"email"|"message") {
    const saved = order ? draft?.get(field) : null;
    return String(saved ?? (field !== "message" ? profile?.[field] ?? "" : ""));
  }

  function goBack() {
    if (formRef.current) setDraft(new FormData(formRef.current));
    setNotice("");
    setScreen("cart");
  }

  return (
    <CartContext.Provider value={{ count, openCart, add }}>
      {children}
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
                <button type="button" className={styles.icon} onClick={goBack} disabled={posting} aria-label="Về giỏ hàng">
                  <ArrowLeft size={21} />
                </button>
              )}
              <h2 id="guo-cart-title" ref={title} tabIndex={-1}>
                {receipt ? "Đã nhận yêu cầu" : heading[screen]}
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
                <p>Mã yêu cầu <b>{receipt.reference}</b></p>
                <p>{receipt.kind === "order"
                  ? "GUO sẽ liên hệ để xác nhận đơn hàng, phí giao hàng và cách thanh toán."
                  : "GUO sẽ liên hệ theo số điện thoại bạn đã cung cấp để tư vấn sản phẩm."}</p>
                <button type="button" className={styles.primary} onClick={close}>Tiếp tục mua sắm</button>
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
                    <ul className={styles.list}>
                      {lines.map(line => (
                        <BasketItem line={line} key={line.variant.id} change={changeQuantity} />
                      ))}
                    </ul>
                  )}
                  {formVisible && (
                    <>
                      {order && (
                        <details className={styles.overview}>
                          <summary>Xem {count} sản phẩm trong đơn</summary>
                          {lines.map(({ product, variant, quantity }) => (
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
                            <input type="email" name="email" required autoComplete="email" maxLength={254} defaultValue={draftValue("email")} />
                            {order && <small>GUO sẽ gửi thư đến địa chỉ này khi nhân viên xác nhận đơn.</small>}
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
                    <div className={styles.total}><span>Tạm tính</span><b>{vnd.format(subtotal)}</b></div>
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
                    <button type="button" className={styles.primary} onClick={goBack}>Xem lại giỏ hàng</button>
                  ) : formVisible ? (
                    <button className={styles.primary} type="submit" form="guo-request" disabled={posting}>
                      {posting ? <><LoaderCircle size={18} className={styles.spin} /> Đang gửi…</>
                        : order ? "Gửi yêu cầu đặt hàng" : "Gửi yêu cầu tư vấn"}
                    </button>
                  ) : (
                    <>
                      <button type="button" className={styles.primary} disabled={unavailable} onClick={() => {
                        setNotice("");
                        setReview("");
                        setScreen("order");
                        refresh();
                        trackCheckout(lines);
                      }}>Tiếp tục đặt hàng <ArrowRight size={18} /></button>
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

function BasketItem({ line, change }: {
  line: CartLine;
  change: (product: Product, variant: Variant, delta: number) => void;
}) {
  const { product, variant, quantity } = line;
  const available = inStock(variant);
  const label = product.variants.length > 1 ? product.name + " " + variant.name : product.name;
  return (
    <li className={styles.item}>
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
