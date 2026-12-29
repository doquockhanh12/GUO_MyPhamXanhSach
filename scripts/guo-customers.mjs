// Optional private audit. No website route, scheduled build hook or Odoo writes.
// In the project's production environment: node scripts/guo-customers.mjs --check
import {list,get} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {tagId,directoryDomains,memberLabel,guestLabel} from '../lib/customer-directory.ts';

const site='https://edu-uit-crm-guo-ec213.odoo.com';
const prod=process.env.VERCEL_ENV==='production' && process.env.VERCEL==='1'
  && process.env.ODOO_URL?.replace(/\/$/,'')===site && !!process.env.ODOO_CUSTOMER_API_KEY?.trim();
const out=(name,summary)=>console.info('[GUO directory]',name,JSON.stringify(summary));
async function call(model,method,params,retry=true) {
  if(method!=='search_read')throw Error('Only read operations permitted');
  await pause(310);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const result=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});
  if(result.status===429&&retry&&['search_read','fields_get','search_count'].includes(method)){
    await pause(2200);return call(model,method,params,false);
  }
  if(!result.ok){out(model+'/'+method,result.status);throw Error('unavailable');}
  return result.json();
}
const read=(model,domain,fields,limit=4)=>call(model,'search_read',{domain,fields,limit,context:{lang:'vi_VN',active_test:false}});
const actionType='ir.actions.act_window',menuType='ir.ui.menu';
const partner='res.partner';

function check(ok){if(!ok)throw Error('Check failed');}
async function audit(){
  const accounts=new Set();
  let cursor;
  do{
    const page=await list({prefix:'guo/v1/users/',limit:1000,cursor});
    for(const file of page.blobs){
      const key=file.pathname.match(/^guo\/v1\/users\/([a-f0-9]{64})\.json$/)?.[1];
      if(key)accounts.add(key);
    }
    cursor=page.cursor;
  }while(cursor);
  const tag=await tagId(call);
  check(tag);
  const [admin]=await read('ir.model.data',[['module','=','base'],['name','=','group_system'],['model','=','res.groups']],['res_id']);
  check(admin?.res_id);
  const domains=directoryDomains(tag,admin.res_id);
  const menus=await read(menuType,[['parent_id','=',406]],['name','action','group_ids','active']);
  check(menus.length===2);
  for(const [label,domain] of [[memberLabel,domains.registered],[guestLabel,domains.guest]]){
    const menu=menus.find(m=>m.name===label);
    check(menu?.active&&menu.group_ids.length===1&&menu.group_ids[0]===admin.res_id);
    const [model,id]=menu.action.split(',');
    check(model===actionType);
    const [a]=await read(actionType,[['id','=',Number(id)]],['domain','res_model','group_ids','views']);
    check(a.res_model===partner&&a.group_ids.length===1&&a.group_ids[0]===admin.res_id&&
      JSON.stringify(a.views)==='[[2850,"list"],[2852,"form"]]'&&
      a.domain===JSON.stringify(domain).replace(/\bfalse\b/g,'False').replace(/\btrue\b/g,'True'));
  }
  const sets={};
  for(const [key,d] of Object.entries(domains)){
    sets[key]=await read(partner,d,['id','email','sale_order_ids'],1001);
    check(sets[key].length<=1000);
  }
  const {registered:r,guest:g,all}=sets;
  const hash=p=>createHash('sha256').update(String(p.email).trim().toLowerCase()).digest('hex');
  const ids=new Set([...r,...g].map(p=>p.id));
  const coverage=new Set(r.map(hash).filter(k=>accounts.has(k))).size;
  const guestWithAccount=g.filter(p=>p.email&&accounts.has(hash(p))).length;
  out('audit',{accounts:accounts.size,registered:r.length,withoutOrders:r.filter(p=>!p.sale_order_ids.length).length,
    guest:g.length,all:all.length,coverage,guestWithAccount,overlap:r.length+g.length-ids.size});
  check(coverage===accounts.size&&coverage===r.length&&!guestWithAccount&&g.every(p=>p.sale_order_ids.length));
  check(ids.size===r.length+g.length&&ids.size===all.length&&all.every(p=>ids.has(p.id)));
}
const log=data=>console.log('[GUO check]',JSON.stringify(data));

const sha=s=>createHash('sha256').update(s).digest('hex');
const users='guo/v1/users/',test='Khách hàng kiểm thử GUO';
let stage='site';
async function privateRow(key){
 const r=await get(key,{access:'private',useCache:false});
 if(!r)return null;
 check(r.statusCode===200&&(!r.blob.pathname||r.blob.pathname===key)&&r.blob.etag);
 const {name,email,verified,busyUntil}=await new Response(r.stream).json();
 return {key,etag:r.blob.etag,name,email,verified,busyUntil};
}
async function inspect(){
 check(process.env.VERCEL_ENV==='production'&&process.env.ODOO_URL?.replace(/\/$/,'')==='https://edu-uit-crm-guo-ec213.odoo.com');
 stage='list';
 const page=await list({prefix:users,limit:20});
 log({count:page.blobs.length,more:!!page.hasMore});
 check(!page.hasMore);
 const rows=[];
 for(const f of page.blobs){
  stage='profile';
  check(/^guo\/v1\/users\/[0-9a-f]{64}\.json$/.test(f.pathname));
  const p=await privateRow(f.pathname);
  check(p&&p.email&&p.key===users+sha(p.email)+'.json');
  rows.push(p);
 }
 const targets=rows.filter(p=>p.name===test);
 const keep=rows.filter(p=>p.name!==test);
 const stamp=a=>sha(a.map(r=>r.key+':'+r.etag).sort().join('|'));
 log({test:targets.length,eligible:targets.filter(p=>p.email.endsWith('@gmail.com')&&p.verified===false).length,protectedUIT:keep.filter(p=>p.email.endsWith('@gm.uit.edu.vn')).length,verifiedUIT:keep.filter(p=>p.verified&&p.email.endsWith('@gm.uit.edu.vn')).length});
 stage='identify';
 check(keep.length===2&&keep.every(p=>p.email.endsWith('@gm.uit.edu.vn')));
 check(targets.every(p=>p.email.endsWith('@gmail.com')&&p.verified===false));
 return {keep,targets,stamp};
}
async function verifyRetained(keep,targets){
 stage='link';
 const tag=await tagId(call);
 const rows=await read('res.partner',directoryDomains(tag,5).registered,['name','email'],10);
 const linked=keep.filter(p=>rows.filter(r=>r.name===p.name&&String(r.email).trim().toLowerCase()===p.email).length===1);
 log({odoo:rows.length,retainedMatches:linked.length,testContacts:rows.filter(p=>p.name===test).length});
 check(rows.length===2&&linked.length===2&&!rows.some(p=>p.name===test));
 check(targets.every(t=>!keep.some(p=>t.key===p.key||t.email===p.email)));
}
async function layout(){
 const panels=await read('ir.actions.act_window',[['name','ilike','GUO']],['name','res_model','views'],45);
 for(const a of panels)log({panel:a.id,label:a.name,model:a.res_model,views:a.views});
 const custom=await read('ir.ui.view',[['active','=',true],'|',['name','ilike','guo'],['arch_db','ilike','x_guo_']],['name','type','model','inherit_id','arch_db'],140);
 for(const a of custom){
   const arch=String(a.arch_db);
   if(a.type==='list'||a.type==='kanban')log({view:a.id,type:a.type,model:a.model,label:a.name,parent:a.inherit_id?.[0],top:arch.match(/<(?:list|kanban)\b[^>]{0,420}>/)?.[0]?.slice(0,200),fields:[...arch.matchAll(/<field[^>]*? name="([\w_]+)"/g)].map(m=>m[1]).slice(0,15)});
   else if(a.type==='qweb')log({template:a.id,label:a.name,hasPager:/o_pager|\.o_list_view/.test(arch)});
 }
 const crm=await read('ir.ui.view',[['model','in',['crm.lead','res.partner','sale.order','product.template']],['type','=','list'],['mode','=','primary'],['active','=',true]],['model','name','priority','inherit_id'],50);
 for(const m of ['crm.lead','res.partner','sale.order','product.template'])log({model:m,primary:crm.filter(x=>x.model===m).map(x=>[x.id,x.name,x.priority])});
 const fields=await read('ir.model.fields',[['state','=','manual'],'|',['name','ilike','sort'],['name','ilike','x_guo%name']],['name','model','store','ttype'],50);
 log({sortFields:fields.map(f=>[f.model,f.name,f.ttype,f.store])});
}
if(prod&&process.argv[2]==='--maintenance'&&process.env.VERCEL_GIT_COMMIT_REF==='main'&&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Check storefront test profiles against Odoo and inventory GUO administrative lists"){
 try{
  const {keep,targets,stamp}=await inspect();
  await verifyRetained(keep,targets);
  check(targets.length===2);
  stage='receipts';
  const receipts=await Promise.all(targets.map(p=>privateRow(p.key.replace('/users/','/directory/'))));
  check(receipts.every(r=>!r?.busyUntil||r.busyUntil<Date.now()));
  log({ready:true,receipts:receipts.filter(Boolean).length,selection:stamp(targets),retained:stamp(keep)});
 }catch{log({stopped:stage})}
 try{await layout()}catch{log({layout:'incomplete'})}
}
