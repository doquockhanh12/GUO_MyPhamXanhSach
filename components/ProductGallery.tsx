import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Product } from "@/lib/types";

type GalleryProps = {
  product: Product;
  photo: string;
  onChange: (src: string) => void;
};

export function ProductGallery({ product, photo, onChange }: GalleryProps) {
  const photos = Array.from(new Set([...product.images, ...product.variants.map(v => v.image)]));
  const index = photos.indexOf(photo);
  const multiple = photos.length > 1;
  const viewer = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [enlarged, setEnlarged] = useState(false);

  function label(src: string) {
    const matches = product.variants.filter(v => v.image === src);
    return matches.length === 1 && product.variants.length > 1 ? matches[0].name : "";
  }

  function step(delta: number) {
    setEnlarged(false);
    onChange(photos[(index + delta + photos.length) % photos.length]);
  }

  useEffect(() => {
    const row = strip.current;
    const button = row?.children[index] as HTMLButtonElement | undefined;
    if (button && row) row.scrollLeft = button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2;
  }, [index]);

  useEffect(() => {
    const el = stage.current;
    if (!el || !enlarged) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [enlarged]);

  const alt = [product.name, label(photo)].filter(Boolean).join(" · ");
  const arrows = multiple && (
    <>
      <button className="guo-icon prev" aria-label="Ảnh trước" onClick={() => step(-1)}><ChevronLeft /></button>
      <button className="guo-icon next" aria-label="Ảnh sau" onClick={() => step(1)}><ChevronRight /></button>
    </>
  );

  return (
    <section className="shop-photos" aria-label="Ảnh sản phẩm">
      <div className="shop-big-photo">
        <button className="shop-open-photo" aria-label={"Phóng to ảnh " + alt}
          aria-haspopup="dialog" onClick={() => viewer.current?.showModal()}>
          <img src={photo} alt={alt} width={600} height={600} fetchPriority="high" />
          <span><ZoomIn size={20} /></span>
        </button>
        {arrows}
      </div>
      {multiple && (
        <>
          <div className="shop-thumbnails" ref={strip}>
            {photos.map((src, i) => (
              <button key={src} aria-pressed={i === index} title={label(src) || product.name}
                aria-label={["Xem ảnh " + (i + 1), label(src)].filter(Boolean).join(" · ")}
                onClick={() => onChange(src)}>
                <Image src={src} alt="" width={72} height={72} quality={90} />
              </button>
            ))}
          </div>
          <p className="shop-photo-info" aria-live="polite">
            {index + 1} / {photos.length}{label(photo) && " · " + label(photo)}
          </p>
        </>
      )}
      <dialog className="shop-viewer" ref={viewer} aria-label={alt}
        onClose={() => setEnlarged(false)}
        onKeyDown={e => {
          if (!multiple || enlarged) return;
          if (e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowRight") step(1);
        }}>
        <div className="shop-viewer-bar">
          <span aria-live="polite">{index + 1} / {photos.length} · {alt}</span>
          <button className="guo-icon" aria-label="Đóng ảnh" onClick={() => viewer.current?.close()}><X /></button>
        </div>
        <div className="shop-viewer-stage" ref={stage}>
          <button className={enlarged ? "enlarged" : ""} aria-label={enlarged ? "Thu nhỏ" : "Xem cỡ gốc"}
            onClick={() => setEnlarged(value => !value)}>
            <img src={photo} alt={alt} />
          </button>
        </div>
        <div className="shop-viewer-actions">
          {arrows}
          <button className="guo-icon" aria-label={enlarged ? "Vừa màn hình" : "Phóng to thêm"}
            onClick={() => setEnlarged(value => !value)}>
            {enlarged ? <ZoomOut /> : <ZoomIn />}
          </button>
        </div>
      </dialog>
    </section>
  );
}
