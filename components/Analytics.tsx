"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChartNoAxesColumn, Check, Mail, ShieldCheck, Sparkles } from "lucide-react";
import {
  getAnalyticsPreference, restoreAnalyticsPreference, saveAnalyticsPreference, subscribeAnalytics,
} from "@/lib/analytics";
import {customerRequest} from "@/components/Customer";
import type {PrivacyChoices} from "@/lib/customer";
import styles from "./Analytics.module.css";

export const privacyHash = "#quyen-rieng-tu";

function usePreference() {
  return useSyncExternalStore(subscribeAnalytics, getAnalyticsPreference, () => undefined);
}

export function useAnalyticsConsent() {
  return usePreference()?.allowed === true;
}

const options = [
  {purpose:"personalize", title:"Cá nhân hóa", icon:Sparkles,
    description:"Cho phép GUO lưu và dùng lịch sử mua để gợi ý lúc mua lại."},
  {purpose:"offers", title:"Email ưu đãi", icon:Mail,
    description:"Nhận voucher và khuyến mãi từ GUO qua email."},
] as const;

function AccountChoices() {
  const [values, setValues] = useState<PrivacyChoices>();
  const [pending, setPending] = useState<keyof PrivacyChoices | "load" | null>("load");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<keyof PrivacyChoices>();
  const epoch = useRef(0);
  const writing = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const turn = ++epoch.current;
    setPending("load");
    setSaved(undefined);
    setError("");
    const res = await customerRequest({action:"privacy"});
    if (turn !== epoch.current) return;
    setValues(res.privacy);
    setPending(null);
    if (!res.privacy) setError(res.error || "Chưa tải được lựa chọn.");
  }, []);
  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    return () => { epoch.current++; document.removeEventListener("visibilitychange", visible); };
  }, [refresh]);

  async function choose(purpose:keyof PrivacyChoices, enabled:boolean) {
    if (!values || pending || writing.current || values[purpose] === enabled) return;
    const turn = ++epoch.current;
    writing.current = true;
    setSaved(undefined);
    setPending(purpose);
    const res = await customerRequest({action:"privacy-set", purpose, enabled});
    writing.current = false;
    if (epoch.current !== turn) return;
    setPending(null);
    setValues(res.privacy);
    if (res.privacy) setSaved(purpose);
    else setError(res.error || "Chưa xác nhận được thay đổi.");
  }

  return <>
    {options.map(({purpose, title, icon:Icon, description}) =>
      <div key={purpose} className={styles.setting}>
        <div>
          <h3><Icon size={20} aria-hidden/>{title}</h3>
          <p id={purpose+"-description"}>{description}</p>
        </div>
        <div className={styles.controls}>
          <div role="group" aria-label={title} aria-describedby={purpose+"-description"}>
            {[false, true].map(allow =>
              <button key={String(allow)} type="button" disabled={!!pending || !values}
                aria-pressed={values ? values[purpose] === allow : undefined}
                onClick={() => void choose(purpose, allow)}>
                {values?.[purpose] === allow && <Check size={16} aria-hidden/>}{allow ? "Bật" : "Tắt"}
              </button>
            )}
          </div>
          <span role="status">{pending === purpose ? "Đang lưu…" : saved === purpose ? "Đã lưu" : ""}</span>
        </div>
      </div>
    )}
    {pending === "load" && <p role="status">Đang tải lựa chọn…</p>}
    {error && <p className={styles.problem} role="alert">{error} <button type="button" onClick={() => void refresh()}>Tải lại</button></p>}
  </>;
}

export function PrivacySettings({guest = false, verified = false}: {guest?:boolean; verified?:boolean}) {
  const preference = usePreference();
  const choice = preference?.allowed;
  const Title = guest ? "h1" : "h2";
  return (
    <section className={styles.privacy} aria-labelledby="privacy-title">
      <Title id="privacy-title">Quyền riêng tư</Title>
      <p>{guest ? "Đăng nhập để quản lý cá nhân hóa và email ưu đãi." :
        verified ? "Bạn có thể thay đổi từng lựa chọn bất cứ lúc nào." : "Xác minh email để quản lý cá nhân hóa và email ưu đãi."}</p>
      <div className={styles.settings}>
        <div className={styles.setting}>
          <div>
            <h3><ChartNoAxesColumn size={20} aria-hidden/>Google Analytics</h3>
            <p id="analytics-description">Phân tích lượt xem và thêm vào giỏ trên trình duyệt này.</p>
          </div>
          <div className={styles.controls}>
            <div role="group" aria-label="Google Analytics" aria-describedby="analytics-description">
              {[false, true].map(allow =>
                <button key={String(allow)} type="button" disabled={!preference} aria-pressed={choice === allow}
                  onClick={() => saveAnalyticsPreference(allow)}>
                  {choice === allow && <Check size={16} aria-hidden/>}{allow ? "Bật" : "Tắt"}
                </button>
              )}
            </div>
            <span role="status">{!preference ? "Đang tải…" : choice === null ? "Đang tắt" :
              preference.persisted ? "" : "Chỉ trong lần mở này"}</span>
          </div>
        </div>
        {!guest && verified && <AccountChoices/>}
      </div>
      <div className={styles.essential}>
        <ShieldCheck size={19} aria-hidden/>
        <p>Tắt các mục này vẫn được mua hàng và tích Lá.</p>
      </div>
    </section>
  );
}

export default function Analytics() {
  const preference = usePreference();
  const choice = preference?.allowed;
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    restoreAnalyticsPreference();
    function reopen() { setReopened(true); }
    function sync(event: StorageEvent) {
      const previous = getAnalyticsPreference();
      restoreAnalyticsPreference(event);
      if (previous !== getAnalyticsPreference()) setReopened(false);
    }
    window.addEventListener("guo-consent", reopen);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("guo-consent", reopen);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function choose(allow: boolean) {
    saveAnalyticsPreference(allow);
    setReopened(false);
  }

  if (choice !== null && !reopened) return null;
  return (
    <section className={styles.notice} aria-label="Quyền riêng tư">
      <p>
        GUO dùng Google Analytics để hiểu sản phẩm và thông tin bạn quan tâm.
        Bạn có thể đổi lựa chọn ở mục <a href={"/tai-khoan" + privacyHash} target="_blank" rel="noopener">Quyền riêng tư</a>.
      </p>
      <div>
        <button type="button" onClick={() => choose(false)}>
          {choice ? "Tắt phân tích" : "Từ chối"}
        </button>
        <button type="button" onClick={() => choose(true)}>
          {choice ? "Giữ bật" : "Đồng ý"}
        </button>
      </div>
    </section>
  );
}
