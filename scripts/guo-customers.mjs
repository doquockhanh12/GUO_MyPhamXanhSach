// Operator-only inventory. Never return or log individual accounts or API errors.
import {list} from '@vercel/blob';

const site='https://edu-uit-crm-guo-ec213.odoo.com';
const prod=process.env.VERCEL_ENV==='production' && process.env.VERCEL==='1'
  && process.env.ODOO_URL?.replace(/\/$/,'')===site && !!process.env.ODOO_CUSTOMER_API_KEY?.trim();
const out=(name,summary)=>console.info('[GUO directory]',name,JSON.stringify(summary));
async function call(model,method,params) {
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const result=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});
  if(!result.ok){out(model+'/'+method,result.status);throw Error('unavailable');}
  return result.json();
}
const read=(model,domain,fields,limit=4)=>call(model,'search_read',{domain,fields,limit,context:{lang:'vi_VN',active_test:false}});
const actionType='ir.actions.act_window',menuType='ir.ui.menu';
const partner='res.partner';
const contact=[['active','=',true],['is_company','=',false],['type','=','contact'],['parent_id','=',false],
  ['user_ids','not any',[['share','=',false]]]];
const ordered=['sale_order_ids','any',['|','|',['state','=','sale'],['x_guo_web_ref','=like','GUO-%'],['client_order_ref','=like','WC-%']]];
async function inventory(){
  const jobs={
    accounts:async()=>{const page=await list({prefix:'guo/v1/users/',limit:100});
      return {count:page.blobs.filter(b=>/^guo\/v1\/users\/[a-f0-9]{64}\.json$/.test(b.pathname)).length,more:page.hasMore}},
    action:async()=>{const [a]=await read(actionType,[['id','=',794]],['name','res_model','view_mode','view_id','views','search_view_id','domain','context','view_ids']);
      if(a?.res_model!==partner)return {found:false};
      const clean=x=>typeof x==='string'&&/^[\w\s=:,.\-<>()'\[\]{}|&!]+$/.test(x)&&x.length<450?x:!!x;
      return {correct:a.name==='Khách hàng GUO',mode:a.view_mode,view:a.view_id?.[0],views:a.views,
        search:a.search_view_id?.[0],domain:clean(a.domain),context:clean(a.context),lines:a.view_ids}},
    menu:async()=>{const meta=await call(menuType,'fields_get',{attributes:['type']});
      const groups=meta.group_ids?'group_ids':'groups_id';
      const rows=await read(menuType,['|',['action','=',actionType+',794'],['name','=','Khách hàng GUO']],
        ['name','parent_id','sequence','action',groups,'active','child_id']);
      return rows.map(r=>({id:r.id,correct:r.name==='Khách hàng GUO',parent:r.parent_id?.[0],sequence:r.sequence,
        action:r.action,groups,allowed:r[groups],active:r.active,children:r.child_id}))},
    buyers:()=>call(partner,'search_count',{domain:[...contact,ordered]}),
    tags:async()=>{const tags=await read('res.partner.category',[['name','=','GUO · Tài khoản web']],['id']);return tags.length},
    fields:async()=>{const fields=await call(partner,'fields_get',{attributes:['type'],allfields:['category_id','sale_order_ids','x_guo_web_account','x_guo_membership']});
      return Object.keys(fields).filter(k=>['category_id','sale_order_ids','x_guo_web_account','x_guo_membership'].includes(k))}
  };
  await Promise.all(Object.entries(jobs).map(async([name,job])=>{try{out(name,await job())}catch{out(name,'unavailable')}}));
}
if(prod&&process.argv[2]==='--check')await inventory();
