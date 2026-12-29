import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Inspect GUO order references and view formatting before rollout"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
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
 await inspect();
 const match=tag=>Object.fromEntries([...tag.matchAll(/ (name|widget|options|digits|invisible|column_invisible|readonly|class|string)="([^"]*)"/g)].map(m=>[m[1],m[2].slice(0,185)]));
 const action=await read('ir.actions.act_window',[['id','=',793]],['views','res_model','domain']);
 log('CRM view',action[0].views);
 log('CRM domain checks',['name','x_guo_order_id','GUO-'].map(k=>action[0].domain.includes(k)));
 const custom=await read('ir.ui.view',[['model','in',['sale.order','stock.picking','crm.lead','sale.order.line','stock.move']],['active','=',true],'|',['arch_db','ilike','x_guo_'],['name','ilike','guo']],['model','type','arch_db','inherit_id','priority'],100);
 for(const v of custom)log('custom',[v.id,v.model,v.type,v.inherit_id?.[0],v.priority,[...new Set(v.arch_db.match(/x_guo_\w+/g)||[])]]);
 for(const [m,t,id] of [['stock.picking','form'],['stock.picking','list'],['sale.order','form'],['sale.order','list'],...action[0].views.filter(v=>['list','form'].includes(v[1])).map(([id,k])=>['crm.lead',k,id])]){
  const v=await view(m,t,id);
  log('view',[m,v.id,t,v.arch.length]);
  for(const a of v.arch.match(/<field [^>]*>/g)||[]){
   const f=match(a);
   if(['quantity','product_uom_qty','quantity_done','qty_delivered','qty_invoiced','name','origin','sale_id','order_line','move_ids','x_guo_web_ref','client_order_ref','x_guo_order_id','picking_type_code'].includes(f.name))log('field',f)
  }
 }
}

if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
