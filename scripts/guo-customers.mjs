import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Remove the seven requested GUO test orders with an audited stock reversal"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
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

const scope="Reset seven demo sales and reverse their inventory once";
async function main(){
const sales=await allSales(), lc=await crms();ok(sales.length===7&&lc.length===7&&oldPairs.every(([l,s])=>sales.some(o=>o.id===s&&o.name==='S'+String(s).padStart(5,'0')&&o.opportunity_id[0]===l&&!o.invoice_ids.length&&!o.transaction_ids.length&&!o.locked&&!o.x_guo_receipt_required)&&lc.some(c=>c.id===l&&c.x_guo_order_id[0]===s&&same(c.order_ids,[s]))),'not same orders');
const orig=await footprint();log('before',[orig.sales.length,orig.other.length,orig.people.length]);
await runReset(scope,"# EC213 - only the seven confirmed test records, never new orders or customer accounts\npairs={4:6,5:8,13:16,67:155,75:162,76:168,77:169}\nif env.uid!=SERVICE_UID or env.company.id!=1 or not record or record.id!=77 or len(records)!=1:\n    raise UserError('GUO guard identity')\nctx={'active_test':False,'tracking_disable':True,'mail_create_nosubscribe':True,'mail_auto_subscribe_no_notify':True,'mail_notify_force_send':False,'skip_sms':True,'skip_cancel_activity':True}\norders=env['sale.order'].with_context(**ctx).browse(list(pairs.keys())).exists()\nleads=env['crm.lead'].with_context(**ctx).browse(list(pairs.values())).exists()\nledger=env['x_guo_customer_care'].with_context(**ctx)\nif len(orders)!=7 or len(leads)!=7:\n    raise UserError('GUO guard count')\nfor order in orders:\n    lead=order.opportunity_id\n    ref=order.x_guo_web_ref or ''\n    if order.name!='S'+str(order.id).zfill(5) or order.company_id!=env.company or order.x_guo_receipt_required or order.locked or order.invoice_ids or order.transaction_ids or order.x_guo_received_at or order.x_guo_rma:\n        raise UserError('GUO guard order')\n    if not lead or lead.id!=pairs[order.id] or lead.x_guo_order_id!=order or not lead.active or lead.order_ids!=order:\n        raise UserError('GUO guard lead')\n    if (order.id==76 and not (order.client_order_ref or '').startswith('WC-')) or (order.id!=76 and (not ref.startswith('GUO-') or len(ref)!=20)):\n        raise UserError('GUO guard reference')\n    if order.state!=('draft' if order.id in (4,5,67) else 'sale') or (order.x_guo_care_id and order.id!=77):\n        raise UserError('GUO guard change')\n    if any(a.res_model!='crm.lead' or a.res_id!=lead.id for a in lead.activity_ids):\n        raise UserError('GUO guard activity')\nevents=ledger.search([('x_studio_sale_order','in',orders.ids)])\nif len(events)!=1 or events.id!=58 or events.x_studio_event_type!='Earn' or events.x_studio_points!=1 or events.x_studio_sale_order.id!=77 or record.x_guo_care_id!=events or events.x_studio_partner_id!=record.partner_id or ledger.search([('x_studio_partner_id','=',record.partner_id.id)])!=events:\n    raise UserError('GUO guard rewards')\npicks=orders.mapped('picking_ids')\nif sorted(picks.ids)!=[16,34,35,36,37] or sorted(picks.mapped('move_ids').ids)!=[400,433,434,435,436,437]:\n    raise UserError('GUO guard transfers')\nfor pick in picks:\n    if pick.sale_id.id!={16:13,34:75,35:76,36:77,37:77}[pick.id] or pick.state!=('done' if pick.id==36 else 'cancel' if pick.id==37 else 'assigned') or pick.company_id!=env.company:\n        raise UserError('GUO guard picking')\n    if any(m.move_dest_ids for m in pick.move_ids):\n        raise UserError('GUO guard dependent')\nsource=picks.filtered(lambda p:p.id==36)\nif source.move_ids.product_id.id!=192 or source.move_ids.quantity!=1 or source.location_id.id!=6 or source.location_dest_id.id!=2 or any(r.state!='cancel' for r in source.return_ids):\n    raise UserError('GUO guard return')\n# Only a completed shipment is reversed. Odoo preserves its posted stock trail.\nret=source.action_return()\nback=env['stock.picking'].with_context(**ctx).browse(ret['res_id'])\nif back.return_id!=source or back.picking_type_code!='incoming' or back.state!='draft' or len(back.move_ids)!=1 or back.move_ids.origin_returned_move_id!=source.move_ids or back.location_dest_id!=source.location_id or back.location_id!=source.location_dest_id:\n    raise UserError('GUO guard inbound')\nback.action_return_all()\nif back.move_ids.product_uom_qty!=1 or back.move_ids.product_id.id!=192:\n    raise UserError('GUO guard quantity')\nback.button_validate()\nif back.state!='done' or back.move_ids.quantity!=1:\n    raise UserError('GUO guard receipt')\norders.filtered(lambda o:o.state=='sale').action_cancel()\nif any(o.state not in ('draft','cancel') for o in orders):\n    raise UserError('GUO guard cancellation')\nempty=picks.filtered(lambda p:p.id in (16,34,35,37))\nif len(empty)!=4 or any(p.state!='cancel' or any(m.state!='cancel' for m in p.move_ids) for p in empty):\n    raise UserError('GUO guard release')\nempty.unlink()\nevents.unlink()\norders.unlink()\nleads.unlink()\nif orders.exists() or leads.exists() or events.exists() or empty.exists() or source.state!='done' or back.state!='done':\n    raise UserError('GUO guard verify')\naction={'type':'ir.actions.client','tag':'display_notification','params':{'title':'GUO','message':'Done','type':'success'}}\n",'sale.order',77);
log('remaining',[(await allSales()).length,(await crms()).length,(await events()).length]);log('other records',compareOther(orig,await footprint()));
const checked=await picks([16,34,35,36,37]);log('retained movements',checked.map(p=>[p.id,p.state,p.return_ids]));
const {products,quants}=await stockData();log('after return',[quants.length,dist(quants,q=>q.reserved_quantity),products.filter(p=>[192,199,242,243].includes(p.id)).map(p=>[p.id,p.qty_available,p.free_qty])]);

}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
