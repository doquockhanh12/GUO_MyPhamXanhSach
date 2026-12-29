// Optional private audit. No website route, scheduled build hook or Odoo writes.
// In the project's production environment: node scripts/guo-customers.mjs --check
import {list} from '@vercel/blob';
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
if(prod&&process.argv[2]==='--check'){
  try{await audit()}catch{out('audit','review required');process.exitCode=1}
}
