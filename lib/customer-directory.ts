import type {Profile} from '@/lib/customer';

// Deliberately do not use res.users, portal access or customer_rank as an
// indication of a GUO account. The only source is the private storefront store.
export const directoryTag='GUO · Tài khoản web';
export type Rpc=(model:string,method:string,params:object)=>Promise<unknown>;
type Row=Record<string,unknown>;
const quiet={active_test:false,tracking_disable:true,mail_create_nosubscribe:true,mail_create_nolog:true};
const validId=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
async function rows(rpc:Rpc,model:string,domain:unknown[],fields:string[]):Promise<Row[]>{
  const result=await rpc(model,'search_read',{domain,fields,limit:3,context:quiet});
  if(!Array.isArray(result)||result.some(p=>!validId(p?.id)))throw Error('Directory unavailable');
  return result;
}
export async function tagId(rpc:Rpc){
  const found=await rows(rpc,'res.partner.category',[['name','=',directoryTag]],['id','active']);
  if(!found.length)return null;
  if(found.length!==1||found[0].active!==true)throw Error('Ambiguous tag');
  return found[0].id as number;
}
export const buyerDomain=[
  ['active','=',true],['is_company','=',false],['type','=','contact'],['parent_id','=',false],
  ['user_ids','not any',[['share','=',false]]]
];
// The store lane is deliberately opt-in. Historic web orders, coursework,
// and unrelated CRM sales are not evidence that someone visited the store.
export const storeLabel='GUO · Tại cửa hàng';
export const memberLabel='Khách hàng thân thiết';
export const guestLabel='Khách hàng vãng lai';
export function storeSalesDomain(adminGroup:number){
  if(!validId(adminGroup))throw Error('Missing administrator group');
  return [['state','=','sale'],['tag_ids.name','=',storeLabel],
    ['create_uid.group_ids','in',[adminGroup]],['x_guo_web_ref','=',false],
    ['client_order_ref','not ilike','WC-'],['client_order_ref','not ilike','GUO-']];
}
export function directoryDomains(tag:number,adminGroup:number){
  if(!validId(tag))throw Error('Missing tag');
  const order=['sale_order_ids','any',storeSalesDomain(adminGroup)];
  const member=['category_id','in',[tag]],guest=['category_id','not in',[tag]];
  return {registered:[...buyerDomain,member],guest:[...buyerDomain,guest,order],
    all:[...buyerDomain,'|',member,order]};
}
// Only for finding a possible in-store contact. A phone number is never
// proof of identity, authorization to read orders, or a reason to transfer Lá.
export function loyaltyPhone(phone:string){
  const value=phone.replace(/[ ().-]/g,'').replace(/^\+84/,'0');
  return /^(?:0(?:[35789]\d{8}|2\d{9}))$/.test(value)?value:'';
}
export async function syncBuyer(rpc:Rpc,tag:number,profile:Profile){
  const email=profile.email.trim().toLowerCase();
  const name=profile.name.trim();
  if(!validId(tag)||!email||!name||/[\x00-\x1f<>]/.test(name))throw Error('Invalid profile');
  const model='res.partner';
  const found=await rows(rpc,model,[['email_normalized','=',email],...buyerDomain],
    ['id','email','name','category_id','phone','street','sale_order_ids']);
  // Never guess between shared addresses or change a course exercise contact.
  if(found.length>1||found.some(p=>String(p.email).trim().toLowerCase()!==email||
    / - \d{8}$/.test(String(p.name))||!Array.isArray(p.category_id)||!Array.isArray(p.sale_order_ids)))return 'conflict';
  const attach=[[4,tag,0]];
  if(found.length===0){
    const vals={name,email,phone:loyaltyPhone(profile.phone)||false,street:profile.address||false,
      type:'contact',is_company:false,category_id:attach};
    const created=await rpc(model,'create',{vals_list:[vals],context:quiet});
    if(!Array.isArray(created)||created.length!==1||!validId(created[0]))throw Error('Directory create failed');
    return 'created';
  }
  const p=found[0],vals:Row={};
  if(!(p.category_id as number[]).includes(tag))vals.category_id=attach;
  // Registration alone cannot change another buyer's contact details. Preserve
  // names already used on sales documents and never touch invoices, orders or points.
  if(profile.verified&&name!=='Khách GUO'){
    if(!(p.sale_order_ids as number[]).length&&name!==p.name)vals.name=name;
    if(!p.phone&&loyaltyPhone(profile.phone))vals.phone=loyaltyPhone(profile.phone);
    if(!p.street&&profile.address)vals.street=profile.address;
  }
  if(!Object.keys(vals).length)return 'current';
  if(await rpc(model,'write',{ids:[p.id],vals,context:quiet})!==true)throw Error('Directory update failed');
  return 'linked';
}
