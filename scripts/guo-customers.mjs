import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Show an order-specific empty state in the GUO website order list"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.actions.act_window'&&method==='write'&&params.ids.length===1&&params.ids[0]===793&&Object.keys(params.vals).join()==='help'))throw Error('scope');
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

const oldPairs=[[169,77],[168,76],[162,75],[155,67],[16,13],[8,5],[6,4]];
const crmIds=oldPairs.map(p=>p[0]),soIds=oldPairs.map(p=>p[1]);
const skus=["44499-P44499","43600-P43600","43115-P43115","44335-P44335","35700-P35700","38315-V38316","38315-V38317","38315-V44150","8973-V42414","8973-V42415","38980-P38980","20673-P20673","17404-V41848","17404-V41847","18664-V41850","18664-V41849","26613-P26613","7016-P7016","8982-P8982","18194-P18194","9470-P9470","7005-P7005","18658-V21433","18658-V21435","18658-V21434","19555-P19555","38147-V38148","38147-V38149","38147-V41986","42737-V42746","42737-V42747","43736-P43736","42129-V42386","42129-V42387","43558-P43558","43408-V43409","43408-V43410","42918-V42938","42918-V42939","42918-V42941","42918-V42937","44363-V44392","44363-V44393","44363-V44394","44363-V44395","30413-V30487","30413-V30486","30413-V30485","30413-V30484","30413-V30483","30413-V30482","30413-V30480","30413-V30481","9631-P25062","9631-V25071","9631-V25070","9631-P25676","9631-P25057","9631-V28530","9631-V25069","9631-V25065","9631-V25067","24094-V25112","24094-V25111","24094-V25110","24094-V25109","20866-P20866","15254-V15269","15254-V15268","43758-V44085","43758-V44086","43758-V44087","43758-V44088","43758-V44083","43758-V44084","43384-P43384","26524-P26524","40901-V40902","40901-V40903","40901-V40905","40901-V40904","40901-V40907","40901-V40906","40941-P40941","40950-P40950","40909-P40909","40959-V40961","40959-V40963","40959-V40960","40959-V40962","44043-V44055","44043-V44054","43515-P43515","43436-V43446","43436-V43447","43436-P42284","43336-V43349","43336-V43347","43336-V43348","43336-V43345","43336-V43346","41944-P41944","41943-P41943","41935-P41935","30119-V30166","30119-V30171","30119-V30169","30119-V30170","30119-V30167","30119-V30168","28351-V28376","28351-V28375","28351-V28374","28351-V28373","25382-V28577","25382-V28576","25382-V28575","25382-V28574","25383-V28927","25383-V28926","25383-V28925","25383-V28924","25381-V29056","25381-V29055","25381-V29054","25381-V29053","25380-V25515","25380-V25519","25380-V25523","25380-V25521","25380-V25526","25380-V25525","25379-V25484","25379-V25482","25379-V25480","25379-V25478","25384-V25472","25384-V25473","25378-V30635","25378-V30634","25378-V30633","25378-V30632","25378-V30631","25378-V30630","25378-V30628","25378-V30629","28899-V39931","28899-V39932","28839-P28839","28888-P28888","27352-V39934","27345-P27345","20994-P20994","14035-P14035","14037-P14037","21329-P21329","14039-P14039","21328-V39933","20132-P20132","20131-P20131","20988-P20988","20998-P20998","21333-P21333","14038-P14038"];
const members=()=>read('crm.team',[['id','in',[1,2]]],['member_ids','x_guo_invoicing_target','use_leads','use_opportunities','user_id','alias_id']);
const stockData=async()=>{
 const products=await read('product.product',[['default_code','in',skus],['active','=',true]],['default_code','product_tmpl_id','qty_available','free_qty','x_guo_stock_stop','x_guo_stock_state','tracking','is_storable'],220);
 ok(products.length===164&&new Set(products.map(p=>p.default_code)).size===164,'catalog mismatch')
 const pids=products.map(p=>p.id);
 const quants=await read('stock.quant',[['product_id','in',pids],['location_id.usage','=','internal']],['product_id','location_id','quantity','reserved_quantity','inventory_quantity_set','owner_id','package_id','lot_id'],500);
 return {products,pids,quants}
};
const allSales=()=>read('sale.order',[['id','in',soIds]],['company_id','name','opportunity_id','state','locked','invoice_ids','picking_ids','x_guo_web_ref','x_guo_care_id','x_guo_receipt_required','write_date','transaction_ids','x_guo_rma','x_guo_received_at']);
const crms=()=>read('crm.lead',[['id','in',crmIds]],['x_guo_order_id','active','activity_ids','order_ids','write_date']);
const events=()=>read('x_guo_customer_care',[['x_studio_sale_order','in',soIds]],['x_studio_sale_order','x_studio_event_type','x_studio_points','x_studio_status','x_studio_partner_id']);
const picks=ids=>read('stock.picking',[['id','in',ids]],['picking_type_code','return_id','return_ids','state','sale_id','move_ids','location_id','location_dest_id','write_date']);
const moves=ids=>read('stock.move',[['picking_id','in',ids]],['picking_id','product_id','state','quantity','product_uom_qty','origin_returned_move_id','move_dest_ids','sale_line_id']);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const dist=(a,fn)=>a.reduce((r,t)=>{const k=fn(t);r[k]=(r[k]||0)+1;return r},{});

async function main(){

const verifyPublished=async()=>{
 const {products,quants}=await stockData();
 const pub=await read('product.template',[['default_code','in',skus]],['active','sale_ok','default_code','list_price','x_guo_stock_state','free_qty','qty_available','x_guo_stock_stop'],200);
 const units=pub.reduce((n,p)=>n+p.qty_available,0);
 const free=pub.reduce((n,p)=>n+p.free_qty,0);
 log('physical counts',[pub.length,units,free,pub.reduce((n,p)=>n+Math.max(0,p.free_qty-p.x_guo_stock_stop),0),dist(pub,p=>p.qty_available),dist(pub,p=>p.x_guo_stock_state)]);
 log('stock mismatches',pub.filter(p=>!p.active||!p.sale_ok||p.qty_available!==(p.list_price<300000?30:p.list_price<600000?20:10)||p.free_qty<=p.x_guo_stock_stop||!['in','low'].includes(p.x_guo_stock_state)).length);
 log('orders final',[(await allSales()).length,(await crms()).length,(await events()).length,await rpc('crm.lead','search_count',{domain:[['x_guo_order_id','!=',false],['active','=',true]]})]);
 const stats=await read('crm.lead',[],['active','type','stage_id','probability','lost_reason_id'],1500);
 const selling=await read('sale.order',[],['state','client_order_ref'],800);
 log('exercise totals',[stats.length,stats.filter(t=>t.active).length,stats.filter(t=>t.type==='opportunity'&&t.probability===100&&t.active).length,stats.filter(t=>!t.active&&t.lost_reason_id&&t.type==='opportunity').length,selling.length,selling.filter(t=>t.state==='sale').length,selling.filter(t=>(t.client_order_ref||'').startsWith('WC-')).length]);
 const check=await fetch('https://guo-my-pham-xanh-sach.vercel.app/api/prices',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(16000)});
 if(check.ok){const {stockSynced,prices,source,synced,stockReadable}=await check.json();
 log('storefront',[stockSynced,source,synced,stockReadable,prices.length,prices.filter(p=>p.status==='Còn hàng').length,pub.filter(p=>!prices.some(t=>t.id===p.default_code&&t.price===p.list_price&&t.status==='Còn hàng')).length]);}
 else log('storefront http',check.status);
}

const getAction=async()=> (await read('ir.actions.act_window',[['id','=',793]],['name','domain','res_model','help','view_id']))[0];
const a=await getAction();
ok(a.name==='Đơn website GUO'&&a.view_id[0]===2848&&a.res_model==='crm.lead'&&a.domain==="[('x_guo_order_id','!=',False)]",'action');
const text=(a.help||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
if(!text||text.includes('Tạo cơ hội để bắt đầu')||text.includes('Create an opportunity')||text.includes('Create your first opportunity')){
 await rpc('ir.actions.act_window','write',{ids:[793],vals:{help:'<p class="o_view_nocontent_smiling_face">Chưa có đơn hàng.</p>'}});
}
const updated=await getAction();log('empty state',[(updated.help||'').includes('Chưa có đơn hàng.'),updated.domain===a.domain,updated.view_id[0]===a.view_id[0]]);
const other=await read('sale.order',[['client_order_ref','=like','WC-%']],['state','order_line'],150);
const lines=await read('sale.order.line',[['id','in',other.flatMap(s=>s.order_line)],['display_type','=',false]],['order_id','product_id'],500);
log('WC retained sets',[other.length,other.filter(s=>s.state==='sale'&&new Set(lines.filter(l=>l.order_id[0]===s.id&&l.product_id).map(l=>l.product_id[0])).size>=2).length]);
await verifyPublished();

}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
