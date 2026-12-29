import 'server-only';
import {after} from 'next/server';
import {createHash,randomUUID} from 'node:crypto';
import {load,save,Conflict,type Account} from '@/lib/customer-store';
import {linkCustomer} from '@/lib/customer-odoo';
import type {Profile} from '@/lib/customer';

type Receipt={done?:string; validUntil?:number; owner?:string; busyUntil?:number};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');

// Only authenticated server code schedules this work. Re-read the canonical
// account under a private, per-email lease. Never queue a password or OTP.
export function queueCustomerSync(email:string){
  if(process.env.VERCEL_ENV!=='production'||!process.env.ODOO_CUSTOMER_API_KEY?.trim())return;
  const id=digest(email);
  after(async()=>{
    try{await reconcile(id);}
    catch(e){if(!(e instanceof Conflict))console.warn('[GUO directory] retry on next account visit');}
  });
}
async function reconcile(id:string){
  const key='directory/'+id;
  const previous=await load<Receipt>(key);
  if((previous?.data.busyUntil??0)>Date.now())return;
  const account=await load<Account>('users/'+id);
  if(!account||digest(account.data.email)!==id)return;
  const {email,name,phone,address,verified}=account.data;
  const profile:Profile={email,name,phone,address,verified};
  const version=digest(JSON.stringify(profile));
  if(previous?.data.done===version&&(previous.data.validUntil??0)>Date.now())return;
  const owner=randomUUID();
  await save(key,{owner,busyUntil:Date.now()+60_000},previous?.etag);
  const lease=await load<Receipt>(key);
  if(lease?.data.owner!==owner)return;
  const status=await linkCustomer(profile);
  if(status==='conflict'){
    console.warn('[GUO directory] ambiguous contact, review required');
    return;
  }
  await save(key,{done:version,validUntil:Date.now()+86400_000},lease.etag);
  // Handle verification or an edit that arrived while Odoo was responding.
  const latest=await load<Account>('users/'+id);
  if(latest&&latest.etag!==account.etag)await reconcile(id);
}
