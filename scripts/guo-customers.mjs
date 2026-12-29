import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Clarify GUO sales team options and check stock and dependent records"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.ui.view'&&((method==='write'&&params.ids.length===1&&params.ids[0]===3116&&Object.keys(params.vals).join()==='arch_db')||(method==='create'&&params.vals_list.length===1&&params.vals_list[0].name==='guo.ec213.sales.labels.vn'&&params.vals_list[0].inherit_id===3114))))throw Error('scope');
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

const teamBefore=await members();
const sales=await allSales();
log('SO',sales.map(t=>[t.id,t.name,t.state,t.locked,t.invoice_ids.length,t.opportunity_id[0],t.picking_ids,!!t.x_guo_care_id,!!t.x_guo_receipt_required,t.transaction_ids.length,t.write_date,!!t.x_guo_rma,!!t.x_guo_received_at]));
const leads=await crms();log('CRM',leads.map(l=>[l.id,l.active,l.order_ids,l.x_guo_order_id[0],l.activity_ids.length,l.write_date]));
const ledger=await events();log('ledger',ledger.map(l=>[l.id,l.x_studio_sale_order[0],l.x_studio_event_type,l.x_studio_points,l.x_studio_status]));
if(ledger.length){const agg=await read('x_guo_customer_care',[['x_studio_partner_id','in',ledger.map(r=>r.x_studio_partner_id[0])]],['x_studio_event_type','x_studio_points','x_studio_sale_order'],500);log('ledger adj',agg.map(x=>[x.x_studio_event_type,x.x_studio_points,x.x_studio_sale_order?.[0]]))}
const pi=await picks(sales.flatMap(s=>s.picking_ids));log('picks',pi.map(p=>[p.id,p.sale_id?.[0],p.picking_type_code,p.state,p.return_id?.[0],p.return_ids,p.location_id[0],p.location_dest_id[0]]));
const ms=await moves(pi.map(p=>p.id));log('moves',ms.map(m=>[m.id,m.picking_id[0],m.product_id[0],m.state,m.product_uom_qty,m.quantity,m.origin_returned_move_id?.[0],m.move_dest_ids]));
const {products,pids,quants}=await stockData();
log('stock baseline',[quants.length,dist(quants,q=>q.location_id[0]),dist(quants,q=>q.quantity),dist(quants,q=>q.reserved_quantity),quants.filter(q=>q.inventory_quantity_set||q.owner_id||q.lot_id||q.package_id).length,dist(products,p=>p.x_guo_stock_state),dist(products,p=>p.x_guo_stock_stop),dist(products,p=>p.tracking)]);
log('outliers',products.filter(p=>!p.is_storable||p.qty_available!==p.free_qty||p.qty_available<=p.x_guo_stock_stop||ms.some(m=>m.product_id[0]===p.id)).map(p=>[p.id,p.default_code,p.qty_available,p.free_qty,p.x_guo_stock_stop,p.x_guo_stock_state]));
log('product policy',(await read('ir.model.fields',[['model','=','product.template'],['name','ilike','x_guo_stock']],['name','ttype','compute','depends','store'])).map(u=>[u.name,u.store,u.compute?.length?u.compute.slice(0,430):false]));
const style=async()=> (await read('ir.ui.view',[['id','=',3116],['name','=','guo.ec213.menu.exports'],['active','=',true]],['arch_db','inherit_id']))[0];
const v=await style();const base="<xpath expr=\"//t[@t-set='head']\" position=\"inside\"><style type=\"text/css\" id=\"guo-menu-scope\">\n.o_web_client .o_action:has(:is(.guo_rewards,.guo_teams,.guo_team_card,.guo_ship_label:not(.o_invisible_modifier),.guo_label_sales:not(.o_invisible_modifier),.guo_crm_receipt:not(.o_invisible_modifier),.o_form_renderer .o_field_widget[name=\"x_guo_leaf_balance\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {border-radius:6px!important;width:auto!important;min-width:88px;padding:4px 8px!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) i {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"])::after {content:\"Xuất Excel\"!important;display:inline!important;border:0!important;font-size:14px}\n.o_web_client:has(.o_list_view th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o-dropdown--menu:has(.o_export_all_menu,.o_menu_item [data-icon=\"upload\"]) &gt; :not(.o_export_all_menu):not(.o_menu_item:has([data-icon=\"upload\"])) {display:none!important}\n\n.o_web_client .o_action:is(.guo_team_card,.guo_teams,.guo_rewards) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]),\n.o_web_client:has(.o_main_navbar a[href=\"/odoo/action-793\"]) .o_action:not(:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"]))) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"]) :is(.o_dropdown_title,i) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"])::before {content:\"Xuất Excel\"}\n</style></xpath>";const norm=s=>s.replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
ok(v?.inherit_id[0]===197&&norm(v.arch_db)===norm(base),'style mismatch');
const updated=base.replace('</style>',"\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]):has(.o_field_widget[name=\"group_ids\"]) .o_form_renderer div:has(&gt; .o_field_widget[name=\"group_ids\"]) {font-size:0!important;line-height:0!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .o_field_widget[name=\"group_ids\"] {font-size:.9rem!important;line-height:1.5!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save_new {display:none!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save {font-size:0!important;min-height:33px;padding:4px 12px!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save::after {content:\"Lưu\";font-size:14px;line-height:1.45}\n"+'</style>');
await rpc('ir.ui.view','write',{ids:[3116],vals:{arch_db:updated}});ok(norm((await style()).arch_db)===norm(updated),'style readback');log('popup style',true);
const labels='<data><xpath expr="//label[@for=\'use_opportunities\']" position="attributes"><attribute name="string">Quản lý cơ hội</attribute></xpath><xpath expr="//label[@for=\'use_leads\']" position="attributes"><attribute name="string">Tiếp nhận khách tiềm năng (Lead)</attribute></xpath><xpath expr="//field[@name=\'x_guo_invoicing_target\']" position="attributes"><attribute name="string">Chỉ tiêu doanh thu tháng (đ)</attribute></xpath><xpath expr="//field[@name=\'member_ids\']" position="attributes"><attribute name="string">nhân viên bán hàng</attribute></xpath></data>';
const [curr]=await read('ir.ui.view',[['name','=','guo.ec213.sales.labels.vn']],['arch_db']);
if(!curr)await rpc('ir.ui.view','create',{vals_list:[{model:'crm.team',arch_db:labels,type:'form',name:'guo.ec213.sales.labels.vn',inherit_id:3114,mode:'extension',priority:1520}]});
const form=(await view('crm.team')).arch;
log('labels check',['Quản lý cơ hội','Tiếp nhận khách tiềm năng (Lead)','Chỉ tiêu doanh thu tháng (đ)','nhân viên bán hàng'].map(x=>form.includes(x)));
ok(same(await members(),teamBefore),'team changed');log('member settings unchanged',true);

}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
