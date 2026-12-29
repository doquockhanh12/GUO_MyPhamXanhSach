import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Match the default CRM search to GUO order numbers without changing other pipelines"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.ui.view'&&method==='write'&&params.ids.length===1&&params.ids[0]===3107&&Object.keys(params.vals).join()==='arch_db'))throw Error('scope');
  await pause(345);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const r=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify({context:ctx,...params}),signal:AbortSignal.timeout(15000)});
  if(r.status===429&&retry&&readOnly){await pause(2450);return rpc(model,method,params,false)}
  if(!r.ok){
    const e=await r.json().catch(()=>({})),s=String(e.message||'');
    if(model==='ir.ui.view'&&method==='create')log('view review',s.replace(/[\w.-]+@[a-zA-Z0-9.-]+/g,'...').replace(/https?:[^\s]+/g,'...').replace(/[a-zA-Z0-9_]{35,}/g,'...').slice(0,720));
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
 const m='crm.lead',id=3107;
 const [a]=await read('ir.actions.act_window',[['id','=',793]],['search_view_id','res_model','domain','views']);
 ok(a.res_model===m&&a.search_view_id[0]===id&&a.domain.includes('x_guo_order_id'),'action mismatch');
 const [s]=await read('ir.ui.view',[['id','=',id]],['model','arch_db','name','mode','active','inherit_id']);
 const routes=await read('ir.actions.act_window',[['search_view_id','=',id]],['id']);
 ok(routes.length===1&&routes[0].id===793,'shared search');
 ok(s.model===m&&s.mode==='primary'&&s.name==='guo.ec213.order.number.search'&&s.inherit_id[0]===2397&&s.active&&s.arch_db.includes('x_guo_order_id.name'),'view mismatch');
 const before=(await view(m,'search',id)).arch;
 const root=(await view(m,'search',2397)).arch;
 const getFirst=xml=>xml.match(/<field [^>]*>/g)?.[0]||'';
 log('first',getFirst(before).slice(0,180));
 const base=getFirst(root),domain=base.match(/filter_domain="([^"]+)"/)?.[1]?.trim();
 ok(base.includes('name="name"')&&domain?.startsWith('[')&&domain.endsWith(']')&&!domain.includes('x_guo_order_id'),'base filter');
 const more=['x_guo_order_id.name','x_guo_order_id.x_guo_web_ref','x_guo_buyer_name','x_guo_buyer_email','phone'];
 const filter='['+"'|', ".repeat(more.length)+more.map(k=>"('"+k+"', 'ilike', self), ").join('')+domain.slice(1);
 const arch_db='<xpath expr="//search/field[@name=\'name\']" position="attributes"><attribute name="string">Đơn hàng</attribute><attribute name="filter_domain">'+filter+'</attribute></xpath>';
 const params={ids:[id],vals:{arch_db},context:{lang:'en_US'}};
 if(!getFirst(before).includes('x_guo_order_id.name')||getFirst(before).includes('x_guo_order_no')){
   await rpc('ir.ui.view','write',params);
 }
 const vi=(await view(m,'search',id)).arch;
 const base2=(await view(m,'search',2397)).arch;
 log('filter active',[getFirst(vi).slice(0,240),root===base2]);
 ok(getFirst(vi).includes('x_guo_order_id.name')&&getFirst(vi).includes('x_guo_order_id.x_guo_web_ref')&&getFirst(vi).includes('partner_id')&&root===base2,'final view');
 const applied=await read('ir.actions.server',[['id','in',[784,785,786,788,891,892]]],['code']);
 log('final action hashes',applied.map(a=>[a.id,hash(a.code).slice(0,14)]));
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
