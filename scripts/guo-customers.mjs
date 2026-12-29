import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Apply the requested GUO demo count and verify saleable inventory"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='res.users'&&method==='context_get')||(model==='ir.actions.server'&&((method==='create'&&params.vals_list.length===1&&params.vals_list[0].name==='GUO EC213 / '+scope&&params.vals_list[0].state==='code')||(['run','unlink'].includes(method)&&temporary>0&&params.ids.length===1&&params.ids[0]===temporary)))))throw Error('scope');
  await pause(345);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const r=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify({context:ctx,...params}),signal:AbortSignal.timeout(method==='run'?65000:18000)});
  if(r.status===429&&retry&&readOnly){await pause(2450);return rpc(model,method,params,false)}
  if(!r.ok){
    const e=await r.json().catch(()=>({})),s=String(e.message||'');

    log('failure tag',[s.match(/GUO guard [A-Za-z]+|forbidden opcode[^:]*: [A-Z_]+|not allowed|AccessError|Expected singleton|foreign key|You can not delete|ValidationError|NameError|ValueError|AttributeError|TypeError|KeyError|UserError|constraint|cannot be completed|delete this record|cannot delete|lỗi ràng buộc|ràng buộc|không thể xoá|không thể xóa/ig)?.slice(0,6),s.match(/(?:File "ir.actions.server[^\n]{0,65}|line [0-9]{1,4}|has no attribute '[a-zA-Z0-9_]+'|name '[a-z_]+' is not defined)/g)?.slice(0,3)]);log('rpc',[model,method,r.status,/^[\w.]+$/.test(e.name)?e.name:'error',s.match(/Invalid field '[\w.]+'|xpath[^<>]{0,4}|cannot be located|not found|Invalid view|AccessError|forbidden opcode|does not exist|invalid syntax|ValidationError/gi)?.slice(0,3)]);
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

let temporary=0;
async function runReset(label,source,model,activeId){
 const [u,a]=await Promise.all([rpc('res.users','context_get',{}),read('ir.model',[['model','=',model]],['id'],1)]);
 ok(u.uid>0&&a.length===1,'binding');
 const name='GUO EC213 / '+label;
 const code=source.replaceAll('SERVICE_UID',String(u.uid));
 ok(!((await read('ir.actions.server',[['name','=',name]],['id'])).length),'action exists');
 const [id]=await rpc('ir.actions.server','create',{vals_list:[{model_id:a[0].id,name,state:'code',code}]});
 temporary=id;log('scoped operation',id);
 try{
 const [verify]=await read('ir.actions.server',[['id','=',id]],['name','code','model_name']);
 ok(verify.name===name&&verify.model_name===model&&hash(verify.code)===hash(code),'operation mismatch');
 const result=await rpc('ir.actions.server','run',{ids:[id],context:{lang:'vi_VN',active_model:model,active_ids:[activeId],active_id:activeId,mail_notify_force_send:false,tracking_disable:true,skip_sms:true}});
 ok(result?.params?.message==='Done','review result');
 } finally {
 const [action]=await read('ir.actions.server',[['id','=',id]],['code','name']);
 if(action?.name===name&&hash(action.code)===hash(code))await rpc('ir.actions.server','unlink',{ids:[id]});
 ok(!(await read('ir.actions.server',[['id','=',id]],['id'])).length,'remove temporary');log('removed scoped operation',id);temporary=0;
 }
}
const footprint=async()=>{const sales=await read('sale.order',[['id','not in',soIds]],['id','state','amount_total','picking_ids','invoice_ids','partner_id','user_id'],1000);
 const other=await read('x_guo_customer_care',[['id','!=',58]],['id','x_studio_points','x_studio_event_type','x_studio_status'],1000);
 const people=await read('res.users',[['active','=',true],['share','=',false]],['id','group_ids'],50);
 return {sales,other,people,teams:await members()}};
const compareOther=(pre,post)=>['sales','other','people','teams'].map(k=>[k,pre[k].length,post[k].length,pre[k].every(r=>post[k].some(x=>x.id===r.id&&same(x,r)))]);

const scope="Set GUO training inventory by price band";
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

ok(!(await allSales()).length&&!(await crms()).length&&!(await events()).length,'prior orders');
const before=await footprint();const {products,pids,quants}=await stockData();
ok(quants.length===105&&quants.every(q=>q.location_id[0]===6&&!q.inventory_quantity_set&&!q.lot_id&&!q.package_id&&!q.owner_id),'baseline changed');
const prices=await read('product.product',[['id','in',pids]],['list_price','default_code','sale_ok'],180);
const plan={};
for(const p of products){
 const r=prices.find(x=>x.id===p.id),price=r.list_price;
 const goal=price<300000?30:price<600000?20:10;
 ok(/^[0-9]+-[VP][0-9]+$/.test(p.default_code)&&p.is_storable&&!p.tracking&&r.sale_ok&&price>0&&p.qty_available>=p.free_qty&&p.free_qty>=0,'SKU');
 const reserved=p.qty_available-p.free_qty;
 ok(goal>p.x_guo_stock_stop+reserved,'minimum');
 plan[p.id]=[p.default_code,price,p.qty_available,reserved,goal];
}
log('targets',[dist(Object.values(plan),a=>a[4]),Object.values(plan).filter(a=>a[2]!==a[4]).length]);
const code="# Reconcile physical demo units for the GUO catalog, preserving reservations.\nif env.uid!=SERVICE_UID or env.company.id!=1 or not record or record.id!=192 or len(records)!=1:\n    raise UserError('GUO guard identity')\nplan=PLAN_DATA\nproducts=env['product.product'].browse(list(plan.keys())).exists()\nif len(products)!=164 or not all(p.active and p.is_storable and not p.tracking and p.default_code==plan[p.id][0] and p.list_price==plan[p.id][1] and (not p.company_id or p.company_id.id==1) for p in products):\n    raise UserError('GUO guard products')\nloc=env['stock.location'].browse(6)\nif loc.usage!='internal' or loc.company_id.id!=1:\n    raise UserError('GUO guard warehouse')\nquant=env['stock.quant'].with_context(inventory_mode=True,inventory_name='GUO - Thiết lập tồn kho demo EC213',tracking_disable=True,mail_notify_force_send=False,skip_sms=True)\ndomain=[('location_id.usage','=','internal'),('product_id','in',products.ids)]\ncurrent=quant.search(domain)\nby_id={}\nfor q in current:\n    pid=q.product_id.id\n    if q.location_id!=loc or q.inventory_quantity_set or q.lot_id or q.package_id or q.owner_id or pid in by_id or q.quantity!=plan[pid][2] or q.reserved_quantity!=plan[pid][3]:\n        raise UserError('GUO guard existing')\n    by_id[pid]=q\nnew=[]\npending=[]\nfor prod in products:\n    price=prod.list_price\n    tgt=30 if price<300000 else 20 if price<600000 else 10\n    entry=plan[prod.id]\n    if price<=0 or tgt!=entry[4] or tgt<=prod.x_guo_stock_stop+entry[3] or (prod.id not in by_id and (entry[2] or entry[3])):\n        raise UserError('GUO guard target')\n    if prod.id in by_id:\n        q=by_id[prod.id]\n        if q.quantity!=tgt:\n            q.write({'inventory_quantity':tgt})\n            pending.append(q.id)\n    else:\n        new.append({'product_id':prod.id,'location_id':6,'inventory_quantity':tgt})\nif new:\n    created=quant.create(new)\n    if len(created)!=len(new):\n        raise UserError('GUO guard new')\n    pending+=created.ids\nif not pending:\n    raise UserError('GUO guard complete')\nresult=quant.browse(pending).action_apply_inventory()\nif result and result!=True:\n    raise UserError('GUO guard conflict')\ncheck=quant.search(domain)\nif len(check)!=164 or len(check.mapped('product_id'))!=164 or any(q.location_id!=loc or q.quantity!=plan[q.product_id.id][4] or q.reserved_quantity!=plan[q.product_id.id][3] or q.inventory_quantity_set for q in check):\n    raise UserError('GUO guard verify')\naction={'type':'ir.actions.client','tag':'display_notification','params':{'title':'GUO','message':'Done','type':'success'}}\n".replace('PLAN_DATA','{'+Object.entries(plan).map(([id,p])=>Number(id)+':'+JSON.stringify(p)).join(',')+'}');
await runReset(scope,code,'product.product',192);
log('comparisons',compareOther(before,await footprint()));
await verifyPublished();

}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
