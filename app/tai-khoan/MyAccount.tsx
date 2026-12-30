"use client";
import {useState,useEffect,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,Check,CheckCircle2,Eye,EyeOff,KeyRound,Leaf,LogOut,Package,RefreshCw,ShieldCheck,Ticket,UserRound} from "lucide-react";
import {PrivacySettings,privacyHash} from "@/components/Analytics";
import {customerRequest,listenSession,notifySession} from "@/components/Customer";
import type {Profile,Purchases} from "@/lib/customer";
import {otpCountdown,otpLifetimeSeconds} from "@/lib/customer-otp";
import ReturnForm from "./ReturnForm";
import VerificationCode from "./VerificationCode";
import s from "./account.module.css";

type RecoveryMode="reset-send"|"reset-verify"|"reset";
type FormMode="login"|"register"|RecoveryMode;
const accountTabs=[
  ["details","Thông tin cá nhân",UserRound,""],
  ["password","Đổi mật khẩu",KeyRound,"#doi-mat-khau"],
  ["privacy","Quyền riêng tư",ShieldCheck,privacyHash],
  ["orders","Đơn hàng",Package,"#don-hang"],
  ["leaves","Tích Lá",Leaf,""],
  ["vouchers","Voucher",Ticket,""],
] as const;
const tabHash=(id:string)=>accountTabs.find(t=>t[0]===id)?.[3]??"";
const showsHistory=(id:string)=>id==="orders"||id==="leaves"||id==="vouchers";
const labels={"login":"Đăng nhập","register":"Đăng ký","reset-send":"Gửi mã xác minh","reset-verify":"Xác minh và tiếp tục","reset":"Lưu mật khẩu mới"};
const cash=new Intl.NumberFormat("vi-VN",{style:"currency",currency:"VND"});
const date=(v:string)=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toLocaleDateString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}):"";
function Password({repeat=false,login=false,current=false,changing=false}:{repeat?:boolean;login?:boolean;current?:boolean;changing?:boolean}){
  const [show,toggle]=useState(false);
  const id=current?"currentPassword":repeat?"again":"password";
  const label=current?"Mật khẩu hiện tại":repeat?(changing?"Nhập lại mật khẩu mới":"Nhập lại mật khẩu"):changing?"Mật khẩu mới":"Mật khẩu";
  return <div className={s.field}>
    <label htmlFor={id}>{label}</label>
    <div className={s.pass}>
      <input id={id} name={id} required type={show?"text":"password"} autoComplete={login||current?"current-password":"new-password"} placeholder={current?"Nhập mật khẩu đang dùng":login?"Mật khẩu GUO":repeat?"Nhập lại để xác nhận":"Từ 10 đến 128 ký tự"} minLength={10} maxLength={128}/>
      <button type="button" aria-label={(show?"Ẩn ":"Hiện ")+label.toLowerCase()} onClick={()=>toggle(!show)}>{show?<EyeOff size={19}/>:<Eye size={19}/>}</button>
    </div>
  </div>
}
const recoverySteps = ["reset-send","reset-verify","reset"] as const;
function useOtpTimer(issuedAt:number){
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(!issuedAt)return;
    // Recompute from the deadline, including after background tab throttling.
    let tick:number;
    const refresh=()=>{
      window.clearTimeout(tick);
      const time=Date.now();
      setNow(time);
      const elapsed=Math.max(0,time-issuedAt);
      if(elapsed<otpLifetimeSeconds*1000)tick=window.setTimeout(refresh,1000-elapsed%1000);
    };
    refresh();
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pageshow",refresh);
    return ()=>{
      window.clearTimeout(tick);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("pageshow",refresh);
    };
  },[issuedAt]);
  return otpCountdown(issuedAt,now);
}
function Resend({left,busy,resend}:{left:number;busy:boolean;resend:()=>void}){
  return <div className={s.resend}>
    <span>Chưa nhận được mã?</span>
    <button type="button" className={s.link} disabled={busy||left>0} onClick={resend}>
      Gửi lại mã{left>0&&<span> ({left}s)</span>}
    </button>
  </div>;
}

type RecoveryProps={
  step:RecoveryMode; email:string; busy:boolean; error:string; sentAt:number;
  update?:(value:string)=>void; submit:(event:FormEvent<HTMLFormElement>,action:string)=>void;
  restart:()=>void; resend:()=>void; back:()=>void; register?:()=>void;
};
function RecoveryForm({step,email,busy,error,sentAt,update,submit,restart,resend,back,register}:RecoveryProps){
  const index=recoverySteps.indexOf(step);
  const start=step==="reset-send",verify=step==="reset-verify";
  const timer=useOtpTimer(verify?sentAt:0);
  const expired=verify&&timer.remaining===0;
  const Heading=update?"h1":"h2";
  return <form key={step} className={s.recovery} onSubmit={e=>submit(e,step)}>
    <ol className={s.progress} aria-label="Các bước đặt lại mật khẩu">
      {["Email","Xác minh","Mật khẩu"].map((label,i)=>
        <li key={label} aria-current={i===index?"step":undefined} data-done={i<index}>
          <span>{i<index?<Check size={17} strokeWidth={2.5} aria-label="Hoàn tất"/>:i+1}</span>{label}
        </li>)}
    </ol>
    <div className={s.recoveryHead} aria-live="polite">
      <Heading>{start?"Quên mật khẩu":verify?"Xác minh email":"Đặt mật khẩu mới"}</Heading>
      <p>{start?"Nhập email đã đăng ký với GUO để nhận mã xác minh.":verify?"Nhập mã gồm 8 chữ số gửi đến":"Email đã được xác minh. Hãy đặt mật khẩu mới trong 5 phút."}</p>
      {verify&&<div className={s.recipient}>
        <strong>{email}</strong>
        {update&&<button type="button" className={s.link} onClick={restart} disabled={busy}>Đổi email</button>}
      </div>}
    </div>
    {start?<div className={s.field}>
      <label>Email<input type="email" required name="email" maxLength={254} autoComplete="username" value={email}
        onChange={e=>update?.(e.target.value)} readOnly={!update||busy} placeholder="ban@example.com"
        aria-describedby={error?"recovery-email-error":undefined}/></label>
      {error&&<p id="recovery-email-error" role="alert" className={s.alert}>{error}</p>}
    </div>
      :verify?<VerificationCode key={sentAt} timer={timer} invalid={!!error}/>
      :<><input type="hidden" name="username" autoComplete="username" value={email}/><Password changing/><Password repeat changing/></>}
    {!start&&error&&<p role="alert" className={s.alert}>{error}</p>}
    <div className={s.actions}>
      <button type="submit" className="guo-primary" disabled={busy||expired}>
        {busy?"Đang xử lý…":labels[step]}<ArrowRight size={20} aria-hidden/>
      </button>
      {start&&register&&<div className={s.resend}>
        <span>Chưa có tài khoản?</span>
        <button type="button" className={s.link} onClick={register} disabled={busy}>Đăng ký ngay</button>
      </div>}
      {verify&&<Resend left={timer.resendIn} busy={busy} resend={resend}/>}
      {step==="reset"&&<button className={s.link} type="button" onClick={restart} disabled={busy}>Xác minh lại email</button>}
    </div>
    <button type="button" className={s.returnLink} onClick={back} disabled={busy}>
      <ArrowLeft size={18} aria-hidden/>{update?"Quay lại đăng nhập":"Dùng mật khẩu hiện tại"}
    </button>
  </form>;
}
function VerifyEmail({sentAt,busy,submit,resend}:{sentAt:number;busy:boolean;submit:RecoveryProps["submit"];resend:()=>void}){
  const timer=useOtpTimer(sentAt);
  return <form onSubmit={e=>submit(e,"verify")}>
    <VerificationCode key={sentAt} invalid={false} timer={timer}/>
    <button className="guo-primary" type="submit" disabled={busy||!timer.remaining}>Xác minh</button>
    <Resend left={timer.resendIn} busy={busy} resend={resend}/>
  </form>;
}
function History({history,tab,refresh,updating}:{history:Purchases,tab:string,refresh:()=>void,updating:boolean}){
  const [returning,openReturn]=useState("");
  const [pending,waitForReceipt]=useState(""),[problem,report]=useState("");
  async function receive(ref:string){
    if(pending||updating||!window.confirm("Bạn đã nhận đủ hàng của đơn "+ref+" và không yêu cầu trả hàng?"))return;
    waitForReceipt(ref);report("");
    const r=await customerRequest({action:"receive",ref});
    waitForReceipt("");report(r.error||"");refresh();
  }
  const orders=tab==="orders", list=history.events.filter(e=>e.type===(tab==="leaves"?"Earn":"Redeem"));
  return <>
    <div className={s.historyHead}>
      <h2>{orders?"Đơn hàng của tôi":tab==="leaves"?"Lịch sử tích Lá":"Lịch sử đổi voucher"}</h2>
      <button type="button" className={s.text} disabled={updating||!!pending} onClick={()=>{report("");refresh();}}>
        <RefreshCw size={15} aria-hidden/>{updating?"Đang cập nhật…":"Cập nhật"}
      </button>
    </div>
    {orders&&problem&&<p role="alert">{problem}</p>}
    {orders?(history.orders.length?history.orders.map(o=><div className={s.row+" "+s.orderRow} key={o.ref}>
      <div><b>{o.ref}</b><small>{date(o.date)} · {o.status}</small>
        {o.feedback&&<small className={s.orderNote}>GUO từ chối yêu cầu trả hàng. {o.feedback}</small>}
        {o.returnItems&&<small className={s.orderNote}>{o.returnItems}</small>}
        {o.status==="Chờ duyệt trả hàng"&&<small>Chờ GUO duyệt trước khi gửi lại hàng.</small>}
        {o.status==="Đã duyệt trả hàng"&&<small>Liên hệ GUO để gửi lại sản phẩm đã duyệt.</small>}
        {o.earned!==undefined&&<small className={s.award}>{o.earned>0?"+"+o.earned:"0"} Lá</small>}
      </div><b>{cash.format(o.total)}</b>
      {o.canReceive&&returning!==o.ref&&<div className={s.orderButtons}><button type="button" className="guo-primary" disabled={updating||!!pending}
        aria-label={"Đã nhận hàng đơn "+o.ref} onClick={()=>receive(o.ref)}>
        {pending===o.ref?"Đang xác nhận…":"Đã nhận hàng"}
      </button>
        {o.items?.length?<button type="button" className={s.text} disabled={updating||!!pending||!!returning} onClick={()=>openReturn(o.ref)}>Trả hàng</button>:<small>Hãy cập nhật danh sách để tải sản phẩm trả hàng.</small>}
      </div>}
      {o.canReceive&&o.items?.length&&returning===o.ref?<ReturnForm number={o.ref} items={o.items} cancel={()=>openReturn("")} done={()=>{openReturn("");report("");refresh();}}/>:null}
    </div>):<p>Chưa có đơn hàng.</p>):(list.length?list.map((e,i)=><div className={s.row} key={i}>
      <div><b>{e.type==="Earn"?e.orderRef||"Tích Lá":e.code||"Đổi voucher"}</b><small>{date(e.date)}{e.total!==undefined?" · "+cash.format(e.total):""}{e.type==="Redeem"?e.status==="Used"?" · Đã dùng":e.status==="Expired"?" · Hết hạn":"":""}</small></div>
      <b>{e.points>0?"+":""}{e.points} Lá</b>
    </div>):<p>Không có dữ liệu.</p>)}
  </>;
}
export default function MyAccount(){
  const [profile,set]=useState<Profile|null>();
  const [checkout,showCheckout]=useState(false);
  const accountUrl=checkout?"/tai-khoan?checkout=1":"/tai-khoan";
  const [tab,choose]=useState("details");
  const [mode,change]=useState<FormMode>("login");
  const [busy,wait]=useState(false),[email,address]=useState("");
  const [error,fail]=useState(""),[note,info]=useState("");
  const [sent,sending]=useState(false);
  const [sentAt,setSentAt]=useState(0);
  const [recover,recoverWithCode]=useState<RecoveryMode|null>(null),[formId,clearPasswords]=useState(0);
  const [history,records]=useState<Purchases>(),[issue,show]=useState("");
  const [retry,again]=useState(0),[updating,setUpdating]=useState(false);
  const refresh=()=>again(n=>n+1);
  useEffect(()=>{
    let alive=true;
    showCheckout(new URLSearchParams(window.location.search).get("checkout")==="1");
    const readMode=()=>{
      const hash=window.location.hash;
      choose(accountTabs.find(t=>t[3]===hash)?.[0]??"details");
      recoverWithCode(null);
      change(hash==="#dang-ky"?"register":hash==="#quen-mat-khau"?"reset-send":"login");
      fail("");info("");
    };
    readMode();
    window.addEventListener("hashchange",readMode);
    void customerRequest().then(r=>{if(alive){set(r.profile??null);fail(r.error||"");}});
    const stop=listenSession(()=>location.reload());
    return ()=>{alive=false;stop();window.removeEventListener("hashchange",readMode);};
  },[]);
  useEffect(()=>{
    if(checkout&&profile?.verified){window.location.replace("/?checkout=1");return;}
    if(!profile?.verified){records(undefined);show("");setUpdating(false);return;}
    let alive=true;
    setUpdating(true);show("");
    void customerRequest(undefined,true).then(r=>{
      if(!alive)return;
      if(r.history)records(r.history);show(r.error||"");setUpdating(false);
    });
    return ()=>{alive=false;};
  },[checkout,profile?.verified,profile?.email,retry]);
  useEffect(()=>{
    if(!profile?.verified||!showsHistory(tab))return;
    // Recheck after returning from another tab, e.g. the confirmation email.
    // A hidden tab only refreshes on resume.
    const resume=()=>{if(document.visibilityState==="visible")again(n=>n+1);};
    document.addEventListener("visibilitychange",resume);
    return ()=>document.removeEventListener("visibilitychange",resume);
  },[profile?.verified,tab]);
  useEffect(()=>{
    if(!profile?.verified||tab!=="orders"||updating||!history?.orders.some(o=>["Đang giao","Chờ duyệt trả hàng","Đã duyệt trả hàng"].includes(o.status)))return;
    const timer=window.setTimeout(()=>{if(document.visibilityState==="visible")again(n=>n+1);},15000);
    return ()=>window.clearTimeout(timer);
  },[history,tab,updating,profile?.verified]);
  function switchMode(next:FormMode){
    if(busy)return;
    change(next);info("");fail("");
    window.history.replaceState(null,"",accountUrl+(next==="register"?"#dang-ky":next==="reset-send"?"#quen-mat-khau":"#dang-nhap"));
  }
  async function act(action:string,values:Record<string,string>={}){
    if(busy)return;
    info("");fail("");wait(true);
    const requestedAt=Date.now();
    const result=await customerRequest({action,...values,email:profile?.email||values.email||email});
    wait(false);
    if(action==="reset-send"&&result.sent===false){
      // A previously registered account can also disappear before a resend.
      setSentAt(0);
      if(profile)recoverWithCode("reset-send");else change("reset-send");
    }
    if(result.error){fail(result.error);return;}
    if(result.resetAuthorized){
      if(profile)recoverWithCode("reset");else change("reset");
      return;
    }
    if(result.sent){
      // Bound the server timestamp to the request window if the device clock differs.
      setSentAt(Math.min(Date.now(),Math.max(requestedAt,result.issuedAt??requestedAt)));
      if(action==="reset-send"){
        if(profile){recoverWithCode("reset-verify");sending(false);}else change("reset-verify");
        return;
      }
      sending(true);
      info("Kiểm tra hộp thư đến và thư rác. Nhập mã trên trình duyệt này.");
      return;
    }
    if(result.profile!==undefined){
      set(result.profile);sending(false);notifySession();
      if(action==="logout"){
        choose("details");change("login");address("");recoverWithCode(null);records(undefined);info("Bạn đã đăng xuất khỏi GUO.");
        window.history.replaceState(null,"",accountUrl);
      }else if(action==="change-password"||(action==="reset"&&profile)){
        recoverWithCode(null);clearPasswords(n=>n+1);
        info("Đã đổi mật khẩu. Các thiết bị khác đã đăng xuất.");
      }else if(action==="edit")info("Đã lưu thông tin nhận hàng.");
      else {
        window.history.replaceState(null,"",checkout?accountUrl:accountUrl+tabHash(tab));
        info(action==="register"?"Đã tạo tài khoản GUO.":action==="verify"?"Đã xác minh email.":action==="reset"?"Đã cập nhật mật khẩu.":"");
      }
    }
  }
  function submit(e:FormEvent<HTMLFormElement>,action:string){
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
    if((action==="reset"||action==="register"||action==="change-password")&&values.again!==values.password){fail("Hai mật khẩu chưa khớp.");return;}
    if(action==="change-password"&&values.currentPassword===values.password){fail("Mật khẩu mới phải khác mật khẩu hiện tại.");return;}
    delete values.again;
    delete values.username;
    if(values.email)address(values.email);
    void act(action,values);
  }
  const alert=error?<p role="alert" className={s.alert}>{error}</p>:note?<p role="status" className={s.success}>{note}</p>:null;
  const reset=mode!=="login"&&mode!=="register";
  function chooseRecovery(step:RecoveryMode|null){
    fail("");info("");recoverWithCode(step);
  }
  const recoveryProps={busy,error,sentAt,submit,resend:()=>act("reset-send")};
  return <main className={"guo-shop "+s.main}>
    <header className={s.top}>
      <a className="guo-logo" href="/"><span>GUO</span><small>Mỹ phẩm xanh sạch</small></a>
      <a className={s.back} href={checkout?"/?checkout=1":"/"}><ArrowLeft size={17}/>{checkout?"Quay lại đơn hàng":"Về cửa hàng"}</a>
    </header>
    {profile===undefined?<p className={s.pending} role="status">Đang tải tài khoản…</p>:!profile&&tab==="privacy"?
    <section className={s.panel+" "+s.guestPrivacy}>
      <PrivacySettings guest/>
      <a className={s.back} href="#dang-nhap"><ArrowLeft size={17}/>Quay lại đăng nhập</a>
    </section>:!profile?
    <section className={reset?s.access+" "+s.resetAccess:s.access}>
      <div className={s.visual} aria-hidden="true"/>
      <div className={s.entry}>
        {reset?<RecoveryForm {...recoveryProps} step={mode} email={email}
          update={value=>{address(value);fail("");}} register={()=>switchMode("register")}
          restart={()=>switchMode("reset-send")} back={()=>switchMode("login")}/>:<>
          <small className={s.kicker}>{checkout?"TIẾP TỤC ĐẶT HÀNG":"TÀI KHOẢN GUO"}</small>
          <h1>{mode==="login"?"Đăng nhập GUO":"Đăng ký tài khoản"}</h1>
          <div className={s.tabs}>
            {(["login","register"] as const).map(t=><button key={t} type="button" aria-pressed={mode===t} onClick={()=>switchMode(t)}>{labels[t]}</button>)}
          </div>
          <form key={mode} onSubmit={e=>submit(e,mode)}>
            {mode==="register"&&<label>Họ và tên<input name="name" required autoComplete="name" placeholder="Họ và tên của bạn" minLength={2} maxLength={100}/></label>}
            {mode==="register"&&<label>Số điện thoại (ưu tiên nhập số đã đăng kí với cửa hàng nếu có)<input name="phone" type="tel" autoComplete="tel" maxLength={25} placeholder="Số đã dùng tại cửa hàng"/></label>}
            <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username" value={email} onChange={e=>address(e.target.value)} placeholder="ban@example.com"/></label>
            <Password login={mode==="login"}/>
            {mode==="register"&&<Password repeat/>}
            {mode==="login"&&<button type="button" className={s.text} onClick={()=>switchMode("reset-send")}>Quên mật khẩu?</button>}
            {alert}
            <button className="guo-primary" type="submit" disabled={busy}>{busy?"Đang xử lý…":labels[mode]}<ArrowRight size={18}/></button>
          </form>
          {mode==="register"&&<p className={s.hint}>Dùng mật khẩu riêng cho GUO. Sau khi đăng ký, hãy xác minh email để đặt hàng và tích Lá.</p>}
          <a className={s.privacyLink} href={privacyHash} target="_blank" rel="noopener"><ShieldCheck size={17}/>Quyền riêng tư</a>
        </>}
      </div>
    </section>:
    <section className={s.profile}>
      <div className={s.intro}>
        <div><small className={s.kicker}>TÀI KHOẢN GUO</small><h1>Chào {profile.name}</h1></div>
        <button className={s.text} onClick={()=>act("logout")} disabled={busy}><LogOut size={17}/>Đăng xuất</button>
      </div>
      <div className={s.workspace}>
        <aside>
          {history&&<div className={s.rewards}><Leaf size={24}/><strong>{history.points} Lá</strong><span>{history.rank}</span></div>}
          <nav aria-label="Trang cá nhân">
            {accountTabs.map(([id,label,Icon,hash])=>
              <button key={id} aria-pressed={tab===id} disabled={busy} onClick={()=>{
                if(id===tab)return;
                choose(id);fail("");info("");recoverWithCode(null);
                window.history.replaceState(null,"",accountUrl+hash);
                if(showsHistory(id)&&profile.verified&&!updating)refresh();
              }}><Icon size={19}/>{label}</button>)}
          </nav>
        </aside>
        <div className={s.panel}>
          {!profile.verified&&tab!=="password"&&tab!=="privacy"&&<section className={s.verify}>
            <b>{checkout?"Xác minh email để tiếp tục đặt hàng":"Xác minh email để đặt hàng, xem Lá và voucher"}</b><p>{profile.email}</p>
            {sent?<VerifyEmail sentAt={sentAt} busy={busy} submit={submit} resend={()=>act("verify-send")}/>
              :<button type="button" className={s.text} disabled={busy} onClick={()=>act("verify-send")}>Gửi mã xác minh</button>}
          </section>}
          {tab!=="password"&&tab!=="privacy"&&alert}
          {tab==="privacy"?<PrivacySettings key={profile.email} verified={profile.verified}/>:tab==="password"?recover?<RecoveryForm {...recoveryProps} step={recover} email={profile.email}
            restart={()=>chooseRecovery("reset-send")} back={()=>chooseRecovery(null)}/>:<>
            <h2>Đổi mật khẩu</h2>
            <form className={s.security} key={formId} onSubmit={e=>submit(e,"change-password")}>
              <input type="hidden" name="username" autoComplete="username" value={profile.email}/>
              <Password current/>
              {profile.verified&&<button type="button" className={s.text} disabled={busy} onClick={()=>chooseRecovery("reset-send")}>Quên mật khẩu hiện tại?</button>}
              <Password changing/><Password changing repeat/>
              <p className={s.hint}>Sau khi đổi mật khẩu, bạn sẽ cần đăng nhập lại trên các thiết bị khác.</p>
              {alert}
              <button className="guo-primary" type="submit" disabled={busy}>{busy?"Đang xử lý…":"Lưu mật khẩu mới"}<ArrowRight size={18}/></button>
            </form>
          </>:tab==="details"?<>
            <h2>Thông tin cá nhân</h2>
            <form onSubmit={e=>submit(e,"edit")}>
              <label>Họ và tên<input name="name" required autoComplete="name" minLength={2} maxLength={100} defaultValue={profile.name}/></label>
              <label>Email<input name="email" readOnly value={profile.email}/></label>
              {profile.verified&&<span className={s.verified}><CheckCircle2 size={16}/>Đã xác minh</span>}
              <label>Số điện thoại<input name="phone" type="tel" autoComplete="tel" maxLength={25} placeholder="Số điện thoại nhận hàng" defaultValue={profile.phone}/></label>
              <label>Địa chỉ giao hàng<textarea rows={2} name="address" autoComplete="street-address" minLength={6} maxLength={400} defaultValue={profile.address} placeholder="Số nhà, tên đường, phường/xã, tỉnh/thành phố"/></label>
              <p className={s.hint}>GUO sẽ điền sẵn thông tin này khi bạn đặt hàng. Bạn có thể đổi người nhận cho từng đơn.</p>
              <button className="guo-primary" type="submit" disabled={busy}>{busy?"Đang xử lý…":"Lưu thay đổi"}</button>
            </form></>:profile.verified?(history?<History history={history} tab={tab} refresh={refresh} updating={updating}/>:issue?<><p role="alert">{issue}</p><button className={s.text} onClick={refresh}>Thử lại</button></>:<p>Đang tải dữ liệu…</p>):null}
        </div>
      </div>
    </section>}
  </main>
}
