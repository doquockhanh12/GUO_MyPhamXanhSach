// One-time operator command, never part of a web route. Restrict changes to
// the existing GUO customer menu and the dedicated account tag. No role edits.
import {list,get} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {directoryTag,tagId,syncBuyer,directoryDomains} from '../lib/customer-directory.ts';

const site='https://edu-uit-crm-guo-ec213.odoo.com';
const prod=process.env.VERCEL_ENV==='production' && process.env.VERCEL==='1'
  && process.env.ODOO_URL?.replace(/\/$/,'')===site && !!process.env.ODOO_CUSTOMER_API_KEY?.trim();
const out=(name,summary)=>console.info('[GUO directory]',name,JSON.stringify(summary));
async function call(model,method,params,retry=true) {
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
const original=794,parent=406;
const registered='Khách có tài khoản',guest='Khách không tài khoản';
const expectedViews=[[2850,'list'],[2852,'form']];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const id=n=>Number.isSafeInteger(n)&&n>0;
let step='init';
function requireSafe(ok){if(!ok)throw Error('Check failed');}
async function create(model,values){
  const ids=await call(model,'create',{vals_list:[values],context:{lang:'vi_VN',tracking_disable:true,mail_create_nosubscribe:true}});
  requireSafe(ids.length===1&&id(ids[0]));
  return ids[0];
}
async function staffMenu(){
  step='existing menu';
  const [menu]=await read(menuType,[['id','=',parent]],['name','parent_id','group_ids','action','child_id','active']);
  const [a]=await read(actionType,[['id','=',original]],['name','res_model','views','limit','context','search_view_id']);
  requireSafe(menu.active&&menu.name==='Khách hàng GUO'&&menu.parent_id[0]===315&&
    (!menu.action||menu.action===actionType+','+original)&&menu.group_ids.length===2&&
    menu.group_ids.includes(31)&&menu.group_ids.includes(5)&&a.name===menu.name&&
    a.res_model===partner&&same(a.views,expectedViews)&&a.context==='{}'&&!a.search_view_id);
  step='administrator group';
  const [admin]=await read('ir.model.data',[['module','=','base'],['name','=','group_system'],['model','=','res.groups']],['res_id']);
  requireSafe(id(admin?.res_id));
  const meta=await call(actionType,'fields_get',{allfields:['group_ids','groups_id'],attributes:['type']});
  const groupKey=meta.group_ids?'group_ids':meta.groups_id?'groups_id':null;
  out('configuration',{system:admin.res_id,groupKey,limit:a.limit,children:menu.child_id.length});
  requireSafe(groupKey);
  const children=await read(menuType,[['parent_id','=',parent]],['name','group_ids','action','active']);
  requireSafe(children.every(c=>c.active&&[registered,guest].includes(c.name)&&same(c.group_ids,[admin.res_id])));
  return {menu,admin:admin.res_id,groupKey,limit:Math.max(1000,a.limit||0)};
}
async function accounts(){
  step='private accounts';
  const page=await list({prefix:'guo/v1/users/',limit:100});
  requireSafe(!page.hasMore);
  const result=[];
  for(const file of page.blobs){
    const match=file.pathname.match(/^guo\/v1\/users\/([a-f0-9]{64})\.json$/);
    if(!match)continue;
    const record=await get(file.pathname,{access:'private',useCache:false});
    requireSafe(record?.statusCode===200);
    const {email,name,phone,address,verified}=await new Response(record.stream).json();
    requireSafe([email,name,phone,address].every(s=>typeof s==='string')&&typeof verified==='boolean'&&
      createHash('sha256').update(email).digest('hex')===match[1]);
    result.push({email,name,phone,address,verified});
  }
  out('store',{count:result.length,verified:result.filter(x=>x.verified).length});
  return result;
}
async function setupTag(apply){
  step='dedicated tag';
  let tag=await tagId(call);
  if(!tag&&apply){
    tag=await create('res.partner.category',{name:directoryTag});
    requireSafe(tag===await tagId(call));
  }
  return tag;
}
function domainText(domain){return JSON.stringify(domain).replace(/\bfalse\b/g,'False').replace(/\btrue\b/g,'True')}
async function sheet(label,domain,seq,config,apply){
  const {groupKey,admin,limit}=config;
  const groups=[[6,0,[admin]]],filter=domainText(domain);
  const actionFields=['name','res_model','domain','views',groupKey];
  step='action '+seq;
  let actions=await read(actionType,[['name','=',label],['res_model','=',partner]],actionFields);
  if(!actions.length&&apply){
    const aid=await create(actionType,{name:label,res_model:partner,view_mode:'list,form',domain:filter,
      context:'{}',limit,[groupKey]:groups,view_ids:expectedViews.map(([view_id,view_mode],i)=>[0,0,{view_id,view_mode,sequence:i+1}])});
    actions=await read(actionType,[['id','=',aid]],actionFields);
  }
  const [a]=actions;
  requireSafe(actions.length===1&&a.name===label&&a.res_model===partner&&a.domain===filter&&
    same(a.views,expectedViews)&&same(a[groupKey],[admin]));
  step='menu '+seq;
  const action=actionType+','+a.id;
  const menuFields=['action','group_ids','name','active'];
  let entries=await read(menuType,[['parent_id','=',parent],['name','=',label]],menuFields);
  if(!entries.length&&apply){
    const mid=await create(menuType,{name:label,parent_id:parent,sequence:seq,action,group_ids:groups});
    entries=await read(menuType,[['id','=',mid]],menuFields);
  }
  const [m]=entries;
  requireSafe(entries.length===1&&m.active&&m.name===label&&m.action===action&&same(m.group_ids,[admin]));
  out('sheet '+seq,{action:a.id,menu:m.id,adminOnly:true});
  return m.id;
}
async function validate(domains,profiles){
  step='verify coverage';
  const sets={};
  for(const [k,d] of Object.entries(domains))sets[k]=await read(partner,d,['id','email','sale_order_ids'],1000);
  const {registered:r,guest:g,all}=sets;
  const unique=new Set([...r,...g].map(p=>p.id));
  const covered=profiles.filter(p=>r.filter(x=>String(x.email).trim().toLowerCase()===p.email).length===1).length;
  const overlap=g.filter(p=>r.some(q=>q.id===p.id)).length;
  out('verified counts',{registered:r.length,withoutOrders:r.filter(x=>!x.sale_order_ids.length).length,
    guest:g.length,all:all.length,covered,overlap});
  requireSafe(covered===profiles.length&&!overlap&&unique.size===all.length&&all.every(x=>unique.has(x.id))
    &&g.every(p=>p.sale_order_ids.length)&&r.length===profiles.length);
}
async function run(apply){
  const profiles=await accounts();
  const config=await staffMenu();
  const tag=await setupTag(apply);
  requireSafe(id(tag));
  const domains=directoryDomains(tag);
  if(apply){
    step='backfill';
    const counts={created:0,linked:0,current:0,conflict:0};
    for(const profile of profiles)counts[await syncBuyer(call,tag,profile)]++;
    out('backfill',counts);
    requireSafe(!counts.conflict);
  }
  await validate(domains,profiles);
  const one=await sheet(registered,domains.registered,10,config,apply);
  const two=await sheet(guest,domains.guest,20,config,apply);
  step='verify parent';
  const [p]=await read(menuType,[['id','=',parent]],['child_id','action']);
  requireSafe(p.child_id.length===2&&p.child_id.includes(one)&&p.child_id.includes(two));
  if(apply&&p.action===actionType+','+original)
    requireSafe(await call(menuType,'write',{ids:[parent],vals:{action:false}})===true);
  const [final]=await read(menuType,[['id','=',parent]],['child_id','action','group_ids']);
  requireSafe(!final.action&&final.child_id.length===2&&same(final.group_ids,config.menu.group_ids));
  out('complete',true);
}
if(prod&&['--check','--apply'].includes(process.argv[2])){
  const apply=process.argv[2]==='--apply'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
    &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==='Configure the two administrator GUO customer lists and link existing web accounts';
  if(apply||process.argv[2]==='--check')try{await run(apply)}catch{out('stopped at',step);process.exitCode=1}
  else out('skipped','not the operator commit');
}
