"use client";
import { useId, useState } from "react";
import { Clock3 } from "lucide-react";
import type { otpCountdown } from "@/lib/customer-otp";
import s from "./account.module.css";

// One native field keeps autofill, form validation, paste and keyboard navigation intact.
export default function VerificationCode({ invalid, timer }: { invalid: boolean; timer: ReturnType<typeof otpCountdown> }) {
  const expired = timer.remaining===0;
  const id = useId();
  const [digits, setDigits] = useState("");
  const [selection, setSelection] = useState([0, 0]);
  const track = (input: HTMLInputElement) =>
    setSelection([input.selectionStart ?? 0, input.selectionEnd ?? 0]);

  return <div className={s.codeField}>
    <div className={s.codeTop}>
      <label htmlFor={id}>Mã xác minh</label>
      <span id={id+"-hint"} role="timer" data-urgent={timer.remaining<=30}>
        <Clock3 size={16} aria-hidden/>{expired?"Hết hạn":"Còn"} {timer.clock}
      </span>
    </div>
    <div className={s.digits}>
      <input id={id} name="code" disabled={expired} required type="text" inputMode="numeric"
        pattern="[0-9]{8}" maxLength={8} autoComplete="one-time-code"
        aria-invalid={invalid} aria-describedby={id+"-hint"} value={digits}
        onChange={e=>{
          const input=e.currentTarget;
          const next=input.value.replace(/\D/g,"").slice(0,8);
          setDigits(next);
          track(input);
        }}
        onPaste={e=>{
          const pasted=e.clipboardData.getData("text").replace(/\D/g,"");
          if(pasted.length!==8)return;
          e.preventDefault();
          setDigits(pasted);
          setSelection([8,8]);
          const input=e.currentTarget;
          requestAnimationFrame(()=>input.setSelectionRange(8,8));
        }}
        onSelect={e=>track(e.currentTarget)}
        onClick={e=>{
          const input=e.currentTarget;
          if(!e.detail||input.selectionStart!==input.selectionEnd)return;
          const bounds=input.getBoundingClientRect();
          const i=Math.floor(8*(e.clientX-bounds.left)/bounds.width);
          const at=Math.min(digits.length,Math.max(0,i));
          input.setSelectionRange(at,Math.min(at+1,digits.length));
          track(input);
        }}/>
      {Array.from({length:8},(_,i)=><span key={i} aria-hidden
        data-active={selection[0]===selection[1]?i===Math.min(selection[0],7):i>=selection[0]&&i<selection[1]}>
        {digits[i]}
      </span>)}
    </div>
    {expired&&<p className={s.alert} role="alert">Mã đã hết hạn. Chọn “Gửi lại mã” để nhận mã mới.</p>}
  </div>;
}
