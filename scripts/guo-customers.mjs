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
  if(method!=='search_read'&&!(method==='write'&&model==='ir.ui.menu'&&[452,453].includes(params.ids[0]))&&
    !(method==='create'&&model==='ir.actions.act_window'))throw Error('Unexpected operation');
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

const msg="Refresh GUO directory navigation using explicit admin-only window actions";
let step='verify';
const textDomain=d=>JSON.stringify(d).replace(/\bfalse\b/g,'False').replace(/\btrue\b/g,'True');
async function refresh(){
  const tag=await tagId(call);
  check(tag);
  const [admin]=await read('ir.model.data',[['module','=','base'],['name','=','group_system'],['model','=','res.groups']],['res_id']);
  check(admin?.res_id===5);
  const domains=directoryDomains(tag,admin.res_id);
  const views=[[2850,'list'],[2852,'form']];
  const targets=[[memberLabel,452,893,domains.registered],[guestLabel,453,894,domains.guest]];
  const updates=[];
  for(const [label,mid,oldId,domain] of targets){
    step='verify '+mid;
    const [menu]=await read(menuType,[['id','=',mid]],['name','parent_id','action','group_ids','active']);
    check(menu?.active&&menu.name===label&&menu.parent_id[0]===406&&menu.group_ids.length===1&&menu.group_ids[0]===5);
    const ref=menu.action.split(',');
    const current=Number(ref[1]);
    check(ref[0]===actionType&&current>=oldId);
    const fields=['name','res_model','domain','group_ids','views','limit'];
    const [old]=await read(actionType,[['id','=',current]],fields);
    check(old?.res_model===partner&&old.group_ids.length===1&&old.group_ids[0]===5&&JSON.stringify(old.views)===JSON.stringify(views));
    const desired=textDomain(domain);
    out('existing',{current,nameOK:old.name===label,domainOK:old.domain===desired});
    if(current!==oldId){check(old.name===label&&old.domain===desired);continue;}
    step='prepare '+mid;
    const [id]=await call(actionType,'create',{vals_list:[{
      name:label,res_model:partner,view_mode:'list,form',limit:old.limit,domain:desired,context:'{}',
      group_ids:[[6,0,[5]]],help:'<p>Không có dữ liệu</p>',
      view_ids:views.map(([view_id,view_mode],i)=>[0,0,{view_id,view_mode,sequence:i+1}])
    }],context:{lang:'vi_VN'}});
    check(Number.isInteger(id)&&id>894);
    const [created]=await read(actionType,[['id','=',id]],fields);
    check(created.name===label&&created.res_model===partner&&created.domain===desired&&
      JSON.stringify(created.views)===JSON.stringify(views)&&JSON.stringify(created.group_ids)==='[5]');
    updates.push([mid,id]);
  }
  for(const [mid,id] of updates){
    step='open '+mid;
    check(await call(menuType,'write',{ids:[mid],vals:{action:actionType+','+id}})===true);
    out('new navigation',{mid,id});
  }
  step='audit';
  await audit();
}
if(prod&&process.argv[2]==='--refresh-lists'&&process.env.VERCEL_GIT_COMMIT_REF==='main'&&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()===msg){
  try{await refresh()}catch{out('check needed',step);process.exitCode=1}
}
