import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Verify receipt lookups and keep the internal request key out of future sales labels"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.actions.server'&&method==='write'&&params.ids.length===1&&params.ids[0]===784&&Object.keys(params.vals).join()==='code'))throw Error('scope');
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
const field="x_guo_order_no";const verifyNumbers=async()=>{
 const orders=await read('sale.order',codeDomain,orderFields,2000);
 ok(orders.length>0&&orders.every(o=>/^S\d{5,15}$/.test(o.name))&&new Set(orders.map(v=>v.name)).size===orders.length,'invalid order name');
 const byId=new Map(orders.map(o=>[o.id,o.name]));
 const sales=orders.map(o=>o.id);
 const crm=await read('crm.lead',[['x_guo_order_id','in',sales]],[field,'x_guo_order_id'],2000);
 const stock=await read('stock.picking',[['sale_id','in',sales],['picking_type_code','=','outgoing']],[field,'sale_id','origin'],2000);
 const other=await read('stock.picking',[['sale_id','not in',sales]],[field],2000);
 log('match',{orders:orders.length,crm:crm.length,out:stock.length,others:other.length});
 ok(crm.length===orders.filter(o=>o.opportunity_id).length&&crm.every(r=>r[field]===byId.get(r.x_guo_order_id[0])),'check crm');
 ok(stock.length&&stock.every(r=>r[field]===byId.get(r.sale_id[0]))&&other.every(r=>!r[field]),'check deliveries');
}

const readCheck=async()=>{
 const original=await read('sale.order',codeDomain,[...orderFields,'x_guo_confirm_email','amount_total','delivery_status','x_guo_care_id','write_date'],100);
 const samples=original.filter(o=>o.x_guo_confirm_email);
 const {registerHooks}=await import('node:module');
 const hooks=registerHooks({resolve(spec,context,next){
   if(spec==='server-only')return {shortCircuit:true,url:'data:text/javascript,export default {}'};
   return next(spec,context);
 }});
 const {receiptNumber}=await import('../lib/odoo.ts');
 hooks.deregister();
 let receipts=0;
 for(const o of samples){
   await pause(390);
   const number=await receiptNumber(o.x_guo_web_ref,o.x_guo_confirm_email);
   if(number===o.name)receipts++;
 }
 const mismatch=await receiptNumber(samples[0].x_guo_web_ref,'no-order-link@example.invalid');
 log('receipt comparison',{orders:original.length,available:samples.length,receipts,unrelated:mismatch===null});
 ok(mismatch===null&&receipts===samples.length,'check reference');
 const refreshed=await read('sale.order',codeDomain,[...orderFields,'x_guo_confirm_email','amount_total','delivery_status','x_guo_care_id','write_date'],100);
 ok(JSON.stringify(original)===JSON.stringify(refreshed),'live sales changed');
 log('sale records unchanged during checks',true);
}
const adjust=async()=>{
 const [h,newHash,repl]=["4fc0e7be6a8a620fd96c6dac30a9887cc52e089964470fc15a7deb4e20b916d6", "ad95a3687184d250756b3e9ca84a56bf987093b9dd2dc2184514f065a9115f54", [["('client_order_ref','=like',prefix+'%')", "('x_guo_web_ref','=like',prefix+'%')"], ["'client_order_ref':ref,'origin':ref", "'origin':ref"]]];
 const deps=await read('base.automation',[['active','=',true],['id','in',[2,3,4,5,6,15]]],['filter_domain','filter_pre_domain','action_server_ids']);
 const delivery=deps.find(r=>r.id===5);
 ok(delivery.action_server_ids.includes(786),'rule target');
 const domain=delivery.filter_domain.replace(/\s+/g,'').replaceAll('"',"'");
 log('eligibility',domain.replace(/[^\[\]()\w=.!,'%|-]+/g,'').slice(0,350));
 const other=deps.filter(r=>r.id!==5&&r.id!==15);
 ok(other.length===4&&!other.some(r=>(r.filter_domain+r.filter_pre_domain).includes('client_order_ref')),'reference dependency');
 const wc=deps.find(r=>r.id===15);
 ok(wc.filter_domain.includes('WC-'),'WC dependency');
 const web="('sale_id.x_guo_web_ref','!=',False)";
 const historic="('sale_id.client_order_ref','=like','WC-%')";
 const validOr=domain.includes("'|',"+web+","+historic)||domain.includes("'|',"+historic+","+web);
 if(!validOr){log('preserved reference',true);return}
 const [r]=await read('ir.actions.server',[['id','=',784]],['code']);
 if(hash(r.code)===newHash)return;
 ok(hash(r.code)===h,'concurrent change');
 let body=r.code;
 for(const [a,b] of repl)body=body.replace(a,b);
 ok(hash(body)===newHash,'new action');
 await rpc('ir.actions.server','write',{ids:[784],vals:{code:body}});
 const [current]=await read('ir.actions.server',[['id','=',784]],['code']);
 ok(hash(current.code)===newHash,'new action persisted');
 log('short order titles for future sales',true);
}
async function main(){
 await readCheck();
 await verifyNumbers();
 await adjust();
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
