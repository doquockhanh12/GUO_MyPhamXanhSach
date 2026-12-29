"use client";
import {useState,useEffect,type FormEvent} from "react";
import {ArrowLeft,ArrowRight,CheckCircle2,Eye,EyeOff,KeyRound,Leaf,LogOut,Package,RefreshCw,Ticket,UserRound} from "lucide-react";
import {customerRequest,listenSession,notifySession} from "@/components/Customer";
import type {Profile,Purchases} from "@/lib/customer";
import s from "./account.module.css";

type RecoveryMode="reset-send"|"reset-verify"|"reset";
type FormMode="login"|"register"|RecoveryMode;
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
function Code(){
  return <label>Mã xác minh<input name="code" required pattern="[0-9]{8}" maxLength={8} autoComplete="one-time-code" inputMode="numeric" placeholder="8 chữ số trong email"/></label>;
}
function RecoveryFields({step,email,update}:{step:RecoveryMode;email:string;update?:(v:string)=>void}){
  const start=step==="reset-send",verify=step==="reset-verify";
  return <>
    <div className={s.step}>
      <span className={s.kicker}>BƯỚC {start?1:verify?2:3} / 3</span>
      <p>{start?"Nhận mã xác minh qua email đã đăng ký với GUO.":verify?"Nhập mã gồm 8 chữ số gửi đến "+email+".":"Email đã được xác minh. Hãy đặt mật khẩu mới trong 5 phút."}</p>
    </div>
    {start?<label>Email<input type="email" name="email" required maxLength={254} autoComplete="username" value={email} onChange={e=>update?.(e.target.value)} readOnly={!update} placeholder="ban@example.com"/></label>
      :verify?<Code/>:<><input type="hidden" name="username" autoComplete="username" value={email}/><Password changing/><Password repeat changing/></>}
  </>;
}
function History({history,tab,refresh,updating}:{history:Purchases,tab:string,refresh:()=>void,updating:boolean}){
  const orders=tab==="orders", list=history.events.filter(e=>e.type===(tab==="leaves"?"Earn":"Redeem"));
  return <>
    <div className={s.historyHead}>
      <h2>{orders?"Đơn hàng của tôi":tab==="leaves"?"Lịch sử tích Lá":"Lịch sử đổi voucher"}</h2>
      <button type="button" className={s.text} disabled={updating} onClick={refresh}>
        <RefreshCw size={15} aria-hidden/>{updating?"Đang cập nhật…":"Cập nhật"}
      </button>
    </div>
    {orders?(history.orders.length?history.orders.map(o=><div className={s.row} key={o.ref}>
      <div><b>{o.ref}</b><small>{date(o.date)} · {o.status}</small>
        {o.earned!==undefined&&<small className={s.award}>{o.earned>0?"+"+o.earned:"0"} Lá</small>}
      </div><b>{cash.format(o.total)}</b>
    </div>):<p>Chưa có đơn hàng.</p>):(list.length?list.map((e,i)=><div className={s.row} key={i}>
      <div><b>{e.type==="Earn"?e.orderRef||"Tích Lá":e.code||"Đổi voucher"}</b><small>{date(e.date)}{e.total!==undefined?" · "+cash.format(e.total):""}{e.type==="Redeem"?e.status==="Used"?" · Đã dùng":e.status==="Expired"?" · Hết hạn":"":""}</small></div>
      <b>{e.points>0?"+":""}{e.points} Lá</b>
    </div>):<p>Không có dữ liệu.</p>)}
  </>;
}
export default function MyAccount(){
  const [profile,set]=useState<Profile|null>();
  const [tab,choose]=useState("details");
  const [mode,change]=useState<FormMode>("login");
  const [busy,wait]=useState(false),[email,address]=useState("");
  const [error,fail]=useState(""),[note,info]=useState("");
  const [sent,sending]=useState(false);
  const [recover,recoverWithCode]=useState<RecoveryMode|null>(null),[formId,clearPasswords]=useState(0);
  const [history,records]=useState<Purchases>(),[issue,show]=useState("");
  const [retry,again]=useState(0),[updating,setUpdating]=useState(false);
  const refresh=()=>again(n=>n+1);
  useEffect(()=>{
    let alive=true;
    const readMode=()=>{
      const hash=window.location.hash;
      choose(hash==="#don-hang"?"orders":hash==="#doi-mat-khau"?"password":"details");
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
    if(!profile?.verified){records(undefined);show("");setUpdating(false);return;}
    let alive=true;
    setUpdating(true);show("");
    void customerRequest(undefined,true).then(r=>{
      if(!alive)return;
      records(r.history);show(r.error||"");setUpdating(false);
    });
    return ()=>{alive=false;};
  },[profile?.verified,profile?.email,retry]);
  useEffect(()=>{
    if(!profile?.verified||tab==="details"||tab==="password")return;
    // Recheck after returning from another tab, e.g. the confirmation email.
    // Do not poll Odoo in the background.
    const resume=()=>{if(document.visibilityState==="visible")again(n=>n+1);};
    document.addEventListener("visibilitychange",resume);
    return ()=>document.removeEventListener("visibilitychange",resume);
  },[profile?.verified,tab]);
  function switchMode(next:FormMode){
    if(busy)return;
    change(next);info("");fail("");
    window.history.replaceState(null,"","/tai-khoan"+(next==="register"?"#dang-ky":next==="reset-send"?"#quen-mat-khau":"#dang-nhap"));
  }
  async function act(action:string,values:Record<string,string>={}){
    if(busy)return;
    info("");fail("");wait(true);
    const result=await customerRequest({action,...values,email:profile?.email||values.email||email});
    wait(false);
    if(result.error){fail(result.error);return;}
    if(result.resetAuthorized){
      if(profile)recoverWithCode("reset");else change("reset");
      return;
    }
    if(result.sent){
      if(action==="reset-send"){
        if(profile){recoverWithCode("reset-verify");sending(false);}else change("reset-verify");
      }else sending(true);
      info("Kiểm tra email và thư rác. Mã có hiệu lực 10 phút trên trình duyệt này.");
      return;
    }
    if(result.profile!==undefined){
      set(result.profile);sending(false);notifySession();
      if(action==="logout"){
        choose("details");change("login");address("");recoverWithCode(null);records(undefined);info("Bạn đã đăng xuất khỏi GUO.");
        window.history.replaceState(null,"","/tai-khoan");
      }else if(action==="change-password"||(action==="reset"&&profile)){
        recoverWithCode(null);clearPasswords(n=>n+1);
        info("Đã đổi mật khẩu. Các thiết bị khác đã đăng xuất.");
      }else if(action==="edit")info("Đã lưu thông tin nhận hàng.");
      else {
        window.history.replaceState(null,"",tab==="orders"?"/tai-khoan#don-hang":tab==="password"?"/tai-khoan#doi-mat-khau":"/tai-khoan");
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
  return <main className={"guo-shop "+s.main}>
    <header className={s.top}>
      <a className="guo-logo" href="/"><span>GUO</span><small>Mỹ phẩm xanh sạch</small></a>
      <a className={s.back} href="/"><ArrowLeft size={17}/>Về cửa hàng</a>
    </header>
    {profile===undefined?<p className={s.pending} role="status">Đang tải tài khoản…</p>:!profile?
    <section className={s.access}>
      <div className={s.visual} aria-hidden="true"/>
      <div className={s.entry}>
        <small className={s.kicker}>TÀI KHOẢN GUO</small>
        <h1>{reset?(mode==="reset"?"Đặt mật khẩu mới":mode==="reset-verify"?"Xác minh email":"Quên mật khẩu"):mode==="login"?"Đăng nhập GUO":"Đăng ký tài khoản"}</h1>
        {!reset?<div className={s.tabs}>
          {(["login","register"] as const).map(t=><button key={t} type="button" aria-pressed={mode===t} onClick={()=>switchMode(t)}>{labels[t]}</button>)}
        </div>:null}
        <form key={mode} onSubmit={e=>submit(e,mode)}>
          {reset?<RecoveryFields step={mode} email={email} update={address}/>:<>
            {mode==="register"&&<label>Họ và tên<input name="name" required autoComplete="name" placeholder="Họ và tên của bạn" minLength={2} maxLength={100}/></label>}
            <label>Email<input type="email" name="email" required maxLength={254} autoComplete="username" value={email} onChange={e=>address(e.target.value)} placeholder="ban@example.com"/></label>
            <Password login={mode==="login"}/>
            {mode==="register"&&<Password repeat/>}
          </>}
          {mode==="login"&&<button type="button" className={s.text} onClick={()=>switchMode("reset-send")}>Quên mật khẩu?</button>}
          {alert}
          <button className="guo-primary" type="submit" disabled={busy}>{busy?"Đang xử lý…":labels[mode]}<ArrowRight size={18}/></button>
          {mode==="reset-verify"&&<button className={s.text} type="button" onClick={()=>act("reset-send")} disabled={busy}>Gửi lại mã</button>}
          {reset&&mode!=="reset-send"&&<button className={s.text} type="button" onClick={()=>switchMode("reset-send")} disabled={busy}>{mode==="reset"?"Xác minh lại email":"Đổi email"}</button>}
          {reset&&<button type="button" className={s.text} onClick={()=>switchMode("login")}>Quay lại đăng nhập</button>}
        </form>
        {mode==="register"&&<p className={s.hint}>Dùng mật khẩu riêng cho GUO. Bạn có thể xác minh email sau khi đăng ký để xem đơn hàng và Lá.</p>}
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
            {([["details","Thông tin cá nhân",UserRound],["password","Đổi mật khẩu",KeyRound],["orders","Đơn hàng",Package],["leaves","Tích Lá",Leaf],["vouchers","Voucher",Ticket]] as const).map(([id,label,Icon])=>
              <button key={id} aria-pressed={tab===id} disabled={busy} onClick={()=>{
                if(id===tab)return;
                choose(id);fail("");info("");recoverWithCode(null);
                window.history.replaceState(null,"",id==="orders"?"/tai-khoan#don-hang":id==="password"?"/tai-khoan#doi-mat-khau":"/tai-khoan");
                if(id!=="details"&&id!=="password"&&profile.verified&&!updating)refresh();
              }}><Icon size={19}/>{label}</button>)}
          </nav>
        </aside>
        <div className={s.panel}>
          {!profile.verified&&tab!=="password"&&<section className={s.verify}>
            <b>Xác minh email để xem đơn hàng, Lá và voucher</b><p>{profile.email}</p>
            {sent&&<form onSubmit={e=>submit(e,"verify")}><Code/><button className="guo-primary" type="submit" disabled={busy}>Xác minh</button></form>}
            <button type="button" className={s.text} disabled={busy} onClick={()=>act("verify-send")}>{sent?"Gửi lại mã":"Gửi mã xác minh"}</button>
          </section>}
          {tab!=="password"&&alert}
          {tab==="password"?<>
            <h2>{recover==="reset-verify"?"Xác minh email":recover==="reset"?"Đặt mật khẩu mới":recover?"Quên mật khẩu":"Đổi mật khẩu"}</h2>
            <form className={s.security} key={String(recover)+formId} onSubmit={e=>submit(e,recover||"change-password")}>
              {recover?<RecoveryFields step={recover} email={profile.email}/>:<>
                <input type="hidden" name="username" autoComplete="username" value={profile.email}/>
                <Password current/>
                {profile.verified&&<button type="button" className={s.text} disabled={busy} onClick={()=>chooseRecovery("reset-send")}>Quên mật khẩu hiện tại?</button>}
                <Password changing/><Password changing repeat/>
              </>}
              {(!recover||recover==="reset")&&<p className={s.hint}>Sau khi đổi mật khẩu, bạn sẽ cần đăng nhập lại trên các thiết bị khác.</p>}
              {alert}
              <button className="guo-primary" type="submit" disabled={busy}>{busy?"Đang xử lý…":recover?labels[recover]:"Lưu mật khẩu mới"}<ArrowRight size={18}/></button>
              {recover&&<div className={s.options}>
                <button type="button" className={s.text} disabled={busy} onClick={()=>chooseRecovery(null)}>Dùng mật khẩu hiện tại</button>
                {recover==="reset-verify"&&<button type="button" className={s.text} disabled={busy} onClick={()=>act("reset-send")}>Gửi lại mã</button>}
                {recover==="reset"&&<button type="button" className={s.text} disabled={busy} onClick={()=>chooseRecovery("reset-send")}>Xác minh lại email</button>}
              </div>}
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
