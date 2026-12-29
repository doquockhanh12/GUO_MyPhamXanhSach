// Both email verification and password recovery use the same OTP policy.
// The separate grant to choose a password starts after verification.
export const otpLifetimeSeconds = 120;
export const otpResendSeconds = 60;

export function otpCountdown(issuedAt:number, now:number) {
  const elapsed=Math.max(0,Math.floor((now-issuedAt)/1000));
  const remaining=Math.max(0,otpLifetimeSeconds-elapsed);
  const resendIn=Math.max(0,otpResendSeconds-elapsed);
  const pad=(n:number)=>String(n).padStart(2,"0");
  return {remaining,resendIn,clock:pad(Math.floor(remaining/60))+":"+pad(remaining%60)};
}
