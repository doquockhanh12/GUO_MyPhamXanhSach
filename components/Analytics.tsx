"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { setAnalyticsConsent } from "@/lib/analytics";
import styles from "./Analytics.module.css";

const key = "guo-analytics-v1";
type Choice = boolean | null;
let selection: Choice | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function apply(choice: Choice) {
  if (selection === choice) return;
  selection = choice;
  setAnalyticsConsent(choice === true);
  listeners.forEach(listener => listener());
}

function restore() {
  try {
    const saved = localStorage.getItem(key);
    apply(saved === null ? null : saved === "yes");
  } catch {
    apply(selection ?? null);
  }
}

function useChoice() {
  return useSyncExternalStore(subscribe, () => selection, () => undefined);
}

export function useAnalyticsConsent() {
  return useChoice() === true;
}

export default function Analytics() {
  const choice = useChoice();
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    restore();
    function reopen() { setReopened(true); }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) restore();
    }
    window.addEventListener("guo-consent", reopen);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("guo-consent", reopen);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function choose(allow: boolean) {
    try {
      localStorage.setItem(key, allow ? "yes" : "no");
    } catch {
      // Private browsing can limit consent storage to the current page.
    }
    apply(allow);
    setReopened(false);
  }

  if (choice !== null && !reopened) return null;
  return (
    <section className={styles.notice} aria-label="Quyền riêng tư">
      <p>
        GUO dùng Google Analytics để hiểu sản phẩm và thông tin bạn quan tâm.
        Bạn có thể đổi lựa chọn ở mục Quyền riêng tư.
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
