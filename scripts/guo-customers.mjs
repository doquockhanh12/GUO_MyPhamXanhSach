import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Check GUO receipt and shipping display fields against existing sales"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly)throw Error('read only');
  await pause(345);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const r=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify({context:ctx,...params}),signal:AbortSignal.timeout(15000)});
  if(r.status===429&&retry&&readOnly){await pause(2450);return rpc(model,method,params,false)}
  if(!r.ok){
    const e=await r.json().catch(()=>({})),s=String(e.message||'');
    log('rpc',[model,method,r.status,/^[\w.]+$/.test(e.name)?e.name:'error',s.match(/Invalid field '[\w.]+'|xpath[^<>]{0,4}|cannot be located|not found|Invalid view|AccessError|forbidden opcode|does not exist|invalid syntax|ValidationError/gi)?.slice(0,3)]);
    throw Error('rpc-'+model+'-'+method);
  }
  return r.json();
}
const read=(m,domain,fields,limit=100)=>rpc(m,'search_read',{domain,fields,limit});
const view=(m,view_type='form',view_id=false)=>rpc(m,'get_view',{view_id,view_type,context:{lang:'vi_VN'}});
const codeDomain=[['x_guo_web_ref','=like','GUO-%']];
const orderFields=['name','x_guo_web_ref','client_order_ref','opportunity_id','picking_ids','state'];
const inspect=async()=>{
 const sales=await read('sale.order',codeDomain,orderFields,2000);
 const valid=sales.filter(o=>/^GUO-[A-F0-9]{16}$/.test(o.x_guo_web_ref)&&/^S\d{5,}$/.test(o.name));
 log('orders',{total:sales.length,valid:valid.length,unique:new Set(valid.map(v=>v.name)).size,exact:sales.filter(o=>o.client_order_ref===o.x_guo_web_ref).length,crm:valid.filter(v=>v.opportunity_id).length,linked:valid.filter(v=>v.picking_ids.length).length});
 const ss=await read('ir.actions.server',[['state','=','code'],'|',['code','ilike','x_guo_web_ref'],['code','ilike','x_guo_order_id']],['code','model_name'],60);
 for(const a of ss)log('action',[a.id,a.model_name,hash(a.code),a.code.split('\n').length,['ref=','o.name','order.name','lead.name','x_guo_web_ref','x_guo_order_id','action_confirm','send_after_commit','activity_schedule'].filter(p=>a.code.includes(p))]);
};
async function main(){
 const vs=await read('ir.ui.view',[['id','in',[2847,2848,2849,3077,2846]]],['arch_db','model']);
 for(const v of vs){
   log('base',[v.id,hash(v.arch_db)]);
   for(const ln of v.arch_db.split('\n').filter(l=>/x_guo_(ref|order_id|web_ref)|order_line|product_uom_qty|qty_delivered|qty_invoiced|<h1|<h2|name="(name|quantity|origin|client_order_ref|sale_id)"|x_guo_offer|<button/.test(l)))log('xml'+v.id,ln.trim().slice(0,390));
 }
 for(const [m,ns] of [['stock.picking',['name','origin','sale_id']],['sale.order',['name','client_order_ref','origin']],['crm.lead',['x_guo_ref','x_guo_offer']]]){
   const v=await view(m);
   for(const n of ns){const s=v.arch.indexOf('name="'+n+'"');if(s>=0)log(m+n,v.arch.slice(s-100,s+170).replace(/\s+/g,' '))}
 }
 const fs=await read('ir.model.fields',[['model','=','crm.lead'],['name','in',['x_guo_ref','x_guo_offer','x_guo_status_label']]],['related','name','ttype','store','compute','depends']);
 for(const f of fs)log('fields',[f.name,f.ttype,f.store,f.related,f.depends,f.compute?.split?.('\n').filter(s=>s.includes('ref')||s.includes('qty'))]);
 const as=await read('ir.actions.server',[['id','in',[781,783,789,790,791,792,796,797,787]]],['code']);
 for(const a of as)log('uses'+a.id,a.code.split('\n').filter(s=>/ref|\.name\b|\.origin\b|sale_id|action_/.test(s)).map(s=>s.trim().slice(0,230)).slice(0,10));
 const web=await read('sale.order',codeDomain,[...orderFields,'x_guo_confirm_email'],100);
 const grouped=await read('stock.picking',[['sale_id','in',web.map(o=>o.id)]],['origin','sale_id','picking_type_code'],200);
 const crm=await read('crm.lead',[['id','in',web.map(o=>o.opportunity_id[0])]],['name','x_guo_ref','x_guo_order_id','type'],100);
 log('identity',{count:web.length,mail:web.filter(v=>v.x_guo_confirm_email).length,deal:crm.length,full:crm.filter(l=>l.name.includes(l.x_guo_ref)&&l.x_guo_ref?.length===20).length,auto:crm.filter(l=>/^\[GUO-[A-F0-9]{16}\] (Đặt hàng chờ xác nhận|Đơn hàng GUO)$/.test(l.name)).length,short:crm.filter(l=>/^S\d+$/.test(l.x_guo_order_id[1])).length,out:grouped.length,origin:grouped.filter(g=>web.some(o=>o.id===g.sale_id[0]&&g.origin===o.name)).length});
 const related=await read('ir.model.fields',[['model','in',['stock.picking','sale.order','crm.lead']],['name','=like','x_guo_%']],['model','name','related','ttype','store']);
 for(const m of ['stock.picking','sale.order','crm.lead'])log('custom'+m,related.filter(f=>f.model===m).map(f=>f.name));
}

if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
