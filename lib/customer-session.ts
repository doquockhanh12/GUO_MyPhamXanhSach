import 'server-only';
import {createHash,timingSafeEqual} from 'node:crypto';
import {load,type Account} from '@/lib/customer-store';

// The storefront and checkout share one server-side session. An Odoo login,
// an email in a form, or client state cannot establish an account.
export const sid='__Host-guo_customer';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const equal=(s:string,d:string)=>/^[0-9a-f]{64}$/.test(d)&&timingSafeEqual(Buffer.from(s),Buffer.from(d));
export function cookie(req:Request,name:string){
  return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
}
export async function session(req:Request){
  const pair=cookie(req,sid);
  if(!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(pair))return;
  const [id,token]=pair.split('.');
  const key='users/'+id;
  const saved=await load<Account>(key);
  const stamp=hash(token);
  if(saved&&hash(saved.data.email)===id&&saved.data.sessions.some(s=>s.until>Date.now()&&equal(s.digest,stamp)))return {...saved,key,stamp};
}
