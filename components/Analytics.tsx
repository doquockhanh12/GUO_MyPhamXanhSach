"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChartNoAxesColumn, Check, ShieldCheck } from "lucide-react";
import {
  getAnalyticsPreference, restoreAnalyticsPreference, saveAnalyticsPreference, subscribeAnalytics,
} from "@/lib/analytics";
import styles from "./Analytics.module.css";

export const privacyHash = "#quyen-rieng-tu";

function usePreference() {
  return useSyncExternalStore(subscribeAnalytics, getAnalyticsPreference, () => undefined);
}

export function useAnalyticsConsent() {
  return usePreference()?.allowed === true;
}

export function PrivacySettings({ guest = false }: { guest?: boolean }) {
  const preference = usePreference();
  const choice = preference?.allowed;
  const Title = guest ? "h1" : "h2";
  return (
    <section className={styles.privacy} aria-labelledby="privacy-title">
      <Title id="privacy-title">Quyền riêng tư</Title>
      <p>Lựa chọn của bạn chỉ áp dụng trên trình duyệt này. Bạn có thể thay đổi bất cứ lúc nào.</p>
      <div className={styles.setting}>
        <h3><ChartNoAxesColumn size={22} aria-hidden />Google Analytics</h3>
        <p id="analytics-description">Khi bạn bật, GUO dùng Google Analytics để biết bạn xem sản phẩm nào, mở thông tin gì và thêm món nào vào giỏ.</p>
        <div className={styles.controls}>
          <div role="group" aria-label="Google Analytics" aria-describedby="analytics-description">
            {[false, true].map(allow =>
              <button key={String(allow)} type="button" disabled={!preference} aria-pressed={choice === allow}
                onClick={() => saveAnalyticsPreference(allow)}>
                {choice === allow && <Check size={17} aria-hidden />}{allow ? "Bật" : "Tắt"}
              </button>
            )}
          </div>
          <span role="status">
            {!preference ? "Đang tải…" : choice === null ? "Chưa chọn, phân tích đang tắt." :
              (choice ? "Đã bật. " : "Đã tắt. ") + (preference.persisted ? "Đã lưu lựa chọn." : "Chỉ áp dụng cho lần mở trang này.")}
          </span>
        </div>
      </div>
      <div className={styles.essential}>
        <ShieldCheck size={21} aria-hidden />
        <p>Dù tắt phân tích, bạn vẫn có thể đăng nhập, sử dụng giỏ hàng, đặt hàng và tích Lá.</p>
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
