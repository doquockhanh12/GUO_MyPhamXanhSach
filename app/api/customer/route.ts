import {createHash,randomBytes,randomInt,scrypt,timingSafeEqual} from 'node:crypto';
import {otpLifetimeSeconds,otpResendSeconds} from '@/lib/customer-otp';
import {validCustomerEmail} from '@/lib/customer-email';
import {load,save,Conflict,type Account} from '@/lib/customer-store';
import {session,sid,cookie} from '@/lib/customer-session';
import {queueCustomerSync} from '@/lib/customer-reconcile';
import {accountPrivacy,purchases,sendCustomerCode,confirmReceipt} from '@/lib/customer-odoo';
import type {CustomerResponse,Profile,ReturnRequest} from '@/lib/customer';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const proof='__Host-guo_proof';
const duration=7*86400;
const hex=(n=32)=>randomBytes(n).toString('hex');
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const equal=(s:string,d:string)=>s.length===d.length && timingSafeEqual(Buffer.from(s),Buffer.from(d));
const safe=(v:unknown)=>typeof v==='string'?v.trim():'';
function passwordHash(password:string,salt:string){
  return new Promise<string>((resolve,reject)=>{
    scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key.toString('hex')));
  });
}
const validPassword=(v:unknown):v is string=>typeof v==='string'&&v.length>=10&&v.length<=128&&!!v.trim();
const invalidPassword=()=>failure('Mật khẩu cần từ 10 đến 128 ký tự.');
const tooManyFailures=(a:Account)=>Number(a.failures)>=8&&Number(a.lastFailure)>Date.now()-900000;
async function failedPassword(key:string,a:Account,etag:string){
  a.failures=(Number(a.lastFailure)>Date.now()-900000?(a.failures||0):0)+1;
  a.lastFailure=Date.now();
  await save(key,a,etag);
}
async function replacePassword(a:Account,password:string,etag:string){
  a.salt=hex(16);
  a.digest=await passwordHash(password,a.salt);
  a.sessions=[];
  delete a.challenge;
  delete a.lastFailure;
  return setCookie(await signIn(a,etag),proof,'',0);
}
function reply(body:CustomerResponse,status=200){
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
}
const failure=(msg:string,status=400)=>reply({error:msg},status);
const busy=()=>failure('Có nhiều yêu cầu cùng lúc. Vui lòng thử lại sau ít phút.',429);
const locked=()=>failure('Vui lòng đăng nhập lại để tiếp tục.',401);
const invalid=()=>failure('Email hoặc mật khẩu chưa đúng.',401);
function setCookie(res:Response,name:string,value:string,seconds:number){
  res.headers.append('Set-Cookie',name+'='+value+'; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age='+seconds);
  return res;
}
function view(a:Account):Profile {
  const {name,email,phone,address,verified}=a;
  return {name,email,phone,address,verified};
}
async function signIn(a:Account,etag?:string){
  const token=hex(),id=hash(a.email);
  a.sessions=[...a.sessions.filter(s=>s.until>Date.now()).slice(-3),{digest:hash(token),until:Date.now()+duration*1000}];
  a.failures=0;
  await save('users/'+id,a,etag);
  queueCustomerSync(a.email);
  return setCookie(reply({profile:view(a)}),sid,id+'.'+token,duration);
}
async function rateLimit(req:Request,bucket:string,limit:number){
  const addr=req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-real-ip')||'local';
  const key='limits/'+hash(bucket+'|'+addr);
  const r=await load<{count:number;until:number}>(key);
  const record=r&&r.data.until>Date.now()?r.data:{count:0,until:Date.now()+15*60000};
  if(record.count>=limit)return false;
  record.count++;
  await save(key,record,r?.etag,true);
  return true;
}
function handleError(e:unknown) {
  if(e instanceof Conflict)return failure('Tài khoản vừa được cập nhật. Hãy tải lại trang.',409);
  return failure('Chưa kết nối được dịch vụ tài khoản. Vui lòng thử lại sau.',503);
}
export async function GET(req:Request){
  try{
    const current=await session(req);
    if(new URL(req.url).searchParams.get('view')==='history'){
      if(!current)return locked();
      if(!current.data.verified)return failure('Vui lòng xác minh email trước khi xem đơn hàng.',403);
      try{return reply({history:await purchases(view(current.data))});}
      catch{return failure('Chưa tải được đơn hàng và Lá. Hãy thử lại sau.',503);}
    }
    if(current)queueCustomerSync(current.data.email);
    return reply({profile:current?view(current.data):null});
  }catch(e){return handleError(e);}
}
type Input=Record<string,unknown>;
function details(b:Input){
  const name=safe(b.name),phone=safe(b.phone).replace(/[ ().-]/g,''),address=safe(b.address);
  if(name.length<2||name.length>100||/[\x00-\x1f<>]/.test(name)||address.length>400||
     (address&&address.length<6)||(phone&&!/^(?:0|\+84)(?:[35789]\d{8}|2\d{9})$/.test(phone)))return;
  return {name,phone,address};
}
async function validateReturn(b:Input):Promise<ReturnRequest|undefined>{
  if(Object.keys(b).some(k=>!['action','ref','reason','items','photos'].includes(k)))return;
  const reason=safe(b.reason);
  if(!reason||reason.length>400||/[\x00-\x08\x0b-\x1f<>]/.test(reason)||!Array.isArray(b.items)||!b.items.length||b.items.length>50||
    !Array.isArray(b.photos)||b.photos.length>2)return;
  const items:ReturnRequest['items']=[];
  for(const i of b.items){
    if(!i||typeof i.sku!=='string'||!/^[-A-Za-z0-9_.]{1,64}$/.test(i.sku)||!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>99||
        items.some(x=>x.sku===i.sku))return;
    items.push({sku:i.sku,qty:i.qty});
  }
  const photos:string[]=[];
  for(const encoded of b.photos){
    if(typeof encoded!=='string'||encoded.length>450000||!encoded.startsWith('/9j/')||!/^[A-Za-z0-9+/]+=*$/.test(encoded))return;
    const {default:sharp}=await import('sharp');
    const photo=await sharp(Buffer.from(encoded,'base64'),{limitInputPixels:2000000,failOn:'error'})
      .rotate().resize(1024,1024,{fit:'inside',withoutEnlargement:true}).jpeg({quality:78}).toBuffer();
    if(photo.length>330000)return;
    photos.push(photo.toString('base64'));
  }
  return {reason,items,photos};
}
async function post(req:Request){
  const url=new URL(req.url);
  const host=req.headers.get('host')||url.host;
  const protocol=req.headers.get('x-forwarded-proto')==='https'?'https:':url.protocol;
  if(req.headers.get('origin')!==protocol+'//'+host||req.headers.get('sec-fetch-site')==='cross-site')return failure('Hãy thao tác trên website GUO.',403);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return failure('Yêu cầu không hợp lệ.',415);
  const sizeLimit=url.searchParams.get('view')==='return'?950000:8192;
  if(Number(req.headers.get('content-length'))>sizeLimit)return failure('Dữ liệu quá dài.',413);
  const text=await req.text();
  if(Buffer.byteLength(text)>sizeLimit)return failure('Dữ liệu quá dài.',413);
  let b:Input;
  try{b=JSON.parse(text);if(!b||Array.isArray(b)||typeof b!=='object')throw new Error();}
  catch{return failure('Dữ liệu không hợp lệ.');}
  const action=safe(b.action);
  if(sizeLimit>8192&&action!=='return')return failure('Yêu cầu không hợp lệ.');
  if(action==='privacy'||action==='privacy-set'){
    const current=await session(req);
    if(!current)return locked();
    if(!current.data.verified)return failure('Xác minh email để đổi lựa chọn.',403);
    const profile=view(current.data);
    if(action==='privacy'){
      if(Object.keys(b).length!==1)return failure('Yêu cầu không hợp lệ.');
      try{return reply({privacy:await accountPrivacy(profile)});}
      catch{return failure('Chưa tải được lựa chọn.',503);}
    }
    const {purpose,enabled}=b;
    if(Object.keys(b).length!==3||(purpose!=='personalize'&&purpose!=='offers')||typeof enabled!=='boolean')
      return failure('Lựa chọn không hợp lệ.');
    if(!await rateLimit(req,'privacy',60))return busy();
    // A short, private per-account lease prevents two tabs creating two plans.
    // No choice or email is written to Blob.
    const key='privacy-lock/'+hash(profile.email);
    const lock=await load<{until:number}>(key);
    if(lock&&lock.data.until>Date.now())return failure('Đang lưu lựa chọn khác. Hãy tải lại.',409);
    const until=Date.now()+65000;
    await save(key,{until},lock?.etag,true);
    try{return reply({privacy:await accountPrivacy(profile,{purpose,enabled})});}
    catch{return failure('Chưa xác nhận được thay đổi. Hãy tải lại để kiểm tra.',503);}
    finally{
      try{
        const latest=await load<{until:number}>(key);
        if(latest?.data.until===until)await save(key,{until:0},latest.etag,true);
      }catch{/* The lease also expires automatically. */}
    }
  }
  if(action==='return'){
    const current=await session(req);
    if(!current)return locked();
    if(!current.data.verified)return failure('Cần xác minh email.',403);
    if(typeof b.ref!=='string'||!/^S[0-9]{5,15}$/.test(b.ref))return failure('Mã đơn không hợp lệ.');
    if(!await rateLimit(req,'return',20))return busy();
    const request=await validateReturn(b).catch(()=>undefined);
    if(!request)return failure('Kiểm tra sản phẩm, số lượng, lý do và ảnh đính kèm.');
    try{
      if(!await confirmReceipt(view(current.data),b.ref,request))return failure('Đơn hoặc số lượng trả không còn phù hợp. Hãy cập nhật danh sách.',409);
      return reply({});
    }catch{return failure('Hãy cập nhật đơn hàng để kiểm tra yêu cầu trước khi gửi lại.',503);}
  }
  if(action==='receive'){
    const current=await session(req);
    if(!current)return locked();
    if(!current.data.verified)return failure('Hãy xác minh email trước khi xác nhận nhận hàng.',403);
    if(Object.keys(b).some(k=>k!=='action'&&k!=='ref')||typeof b.ref!=='string'||!/^S[0-9]{5,15}$/.test(b.ref))
      return failure('Mã đơn không hợp lệ.');
    if(!await rateLimit(req,'receipt',30))return busy();
    try{
      if(!await confirmReceipt(view(current.data),b.ref))return failure('Chưa thể xác nhận đơn này. Hãy cập nhật danh sách đơn hàng.',409);
      return reply({});
    }catch{return failure('Hãy cập nhật đơn hàng để kiểm tra kết quả xác nhận.',503);}
  }
  if(action==='change-password'){
    const current=await session(req);
    if(!current)return locked();
    const {data:a,key,etag}=current;
    if(b.email!==undefined&&safe(b.email).toLowerCase()!==a.email)return locked();
    const {currentPassword,password}=b;
    if(!validPassword(currentPassword))return failure('Vui lòng kiểm tra mật khẩu hiện tại.');
    if(!validPassword(password))return invalidPassword();
    if(password===currentPassword)return failure('Mật khẩu mới phải khác mật khẩu hiện tại.');
    if(tooManyFailures(a)||!await rateLimit(req,'auth',36))return busy();
    if(!equal(await passwordHash(currentPassword,a.salt),a.digest)){
      await failedPassword(key,a,etag);
      return failure('Mật khẩu hiện tại chưa đúng.',401);
    }
    return replacePassword(a,password,etag);
  }
  if(action==='logout'||action==='edit'){
    const current=await session(req);
    if(action==='logout'){
      if(current){
        const {data,stamp,key,etag}=current;
        data.sessions=data.sessions.filter(s=>s.digest!==stamp);
        if(data.challenge?.purpose==='verify')delete data.challenge;
        await save(key,data,etag);
      }
      return setCookie(setCookie(reply({profile:null}),sid,'',0),proof,'',0);
    }
    if(!current)return locked();
    const values=details(b);
    if(!values)return failure('Kiểm tra họ tên, số điện thoại Việt Nam và địa chỉ giao hàng.');
    Object.assign(current.data,values);
    await save(current.key,current.data,current.etag);
    queueCustomerSync(current.data.email);
    return reply({profile:view(current.data)});
  }
  if(!['register','login','verify-send','verify','reset-send','reset-verify','reset'].includes(action))return failure('Yêu cầu không hợp lệ.');
  const email=safe(b.email).toLowerCase();
  if(!validCustomerEmail(email)||!/^[-.a-z0-9_+]+@[a-z0-9.-]+$/.test(email))return failure('Vui lòng kiểm tra lại email.');
  const key='users/'+hash(email);
  if(action.startsWith('verify')){
    const current=await session(req);
    if(!current||current.key!==key)return locked();
  }
  const password=typeof b.password==='string'?b.password:'';
  if(['register','login','reset'].includes(action)&&!validPassword(password))return invalidPassword();
  if(action==='login'||action==='register'){
    if(!await rateLimit(req,'auth',36))return busy();
    const prev=await load<Account>(key);
    if(action==='register'){
      const contact=details(b);
      if(!contact)return failure('Vui lòng kiểm tra họ tên và thông tin liên hệ.');
      if(prev)return failure('Email đã đăng ký trên GUO. Hãy đăng nhập hoặc chọn Quên mật khẩu.',409);
      const salt=hex(16);
      return signIn({...contact,email,verified:false,sessions:[],salt,digest:await passwordHash(password,salt)});
    }
    const a=prev?.data;
    if(a&&tooManyFailures(a))return busy();
    const digest=await passwordHash(password,a?.salt||hex(16));
    if(!a||!prev)return invalid();
    if(!equal(digest,a.digest)){
      await failedPassword(key,a,prev.etag);
      return invalid();
    }
    return signIn(a,prev.etag);
  }
  const purpose=action.startsWith('verify')?'verify':'reset';
  const isSend=action.endsWith('-send');
  if(isSend&&!await rateLimit(req,'mail',5))return busy();
  const saved=await load<Account>(key);
  const badCode=()=>failure('Mã không đúng hoặc hết hạn. Nhập mã trong cùng trình duyệt đã yêu cầu.');
  const a=saved?.data;
  if(isSend){
    // The mail limit above also applies to requests for unknown addresses.
    if(!saved||!a){
      if(purpose==='verify')return locked();
      return reply({sent:false,error:'Email này chưa đăng ký với GUO.'},400);
    }
    if(purpose==='verify'&&a.verified)return reply({profile:view(a)});
    const issuedAt=Date.now();
    if(Number(a.lastSend)>issuedAt-otpResendSeconds*1000)return failure('Vui lòng chờ một phút trước khi gửi lại mã.',429);
    const nonce=hex();
    const code=randomInt(10000000,100000000).toString();
    a.lastSend=issuedAt;
    a.challenge={purpose,expires:issuedAt+otpLifetimeSeconds*1000,tries:0,digest:hash(nonce+':'+purpose+':'+code)};
    await save(key,a,saved.etag);
    try{await sendCustomerCode(email,code,purpose==='reset');}
    catch{return failure('Không thể xác nhận việc gửi mã. Vui lòng kiểm tra hộp thư hoặc thử lại sau một phút.',503);}
    return setCookie(reply({sent:true,issuedAt}),proof,nonce,otpLifetimeSeconds);
  }
  const nonce=cookie(req,proof);
  const c=a?.challenge;
  if(action==='reset'){
    if(!a||!saved||!c||c.purpose!=='reset-authorized'||c.expires<=Date.now()||
       !/^[0-9a-f]{64}$/.test(nonce)||!equal(hash('reset-authorized:'+nonce),c.digest)){
      return failure('Vui lòng xác minh lại email trước khi đặt mật khẩu mới.',403);
    }
    if(!a.verified){a.name='Khách GUO';a.phone='';a.address='';}
    a.verified=true;
    return replacePassword(a,password,saved.etag);
  }
  if(!a||!saved||!c||!/^[0-9a-f]{64}$/.test(nonce)||c.purpose!==purpose||c.expires<=Date.now()||c.tries>=5)return badCode();
  if(!equal(hash(nonce+':'+purpose+':'+safe(b.code)),c.digest)){
    c.tries++;
    await save(key,a,saved.etag);
    return badCode();
  }
  if(action==='reset-verify'){
    // Exchange the OTP once for a short-lived, browser-bound proof. No session
    // or password change is issued until the final form is submitted.
    const grant=hex();
    a.challenge={purpose:'reset-authorized',expires:Date.now()+300000,tries:0,digest:hash('reset-authorized:'+grant)};
    await save(key,a,saved.etag);
    return setCookie(reply({resetAuthorized:true}),proof,grant,300);
  }
  delete a.challenge;
  a.sessions=[];
  a.verified=true;
  return setCookie(await signIn(a,saved.etag),proof,'',0);
}
export async function POST(req:Request){
  try{return await post(req);}catch(e){return handleError(e);}
}
