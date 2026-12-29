import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Limit the CRM email gateway hint to actual sales pipelines"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.ui.view'&&method==='write'&&params.ids.length===1&&params.ids[0]===3116&&Object.keys(params.vals).join()==='arch_db'))throw Error('scope');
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

async function main(){
const readStyle=async()=> (await read('ir.ui.view',[['id','=',3116],['name','=','guo.ec213.menu.exports'],['active','=',true]],['arch_db','inherit_id']))[0];
const prev=await readStyle();
const base="<xpath expr=\"//t[@t-set='head']\" position=\"inside\"><style type=\"text/css\" id=\"guo-menu-scope\">\n.o_web_client .o_action:has(:is(.guo_rewards,.guo_teams,.guo_team_card,.guo_ship_label:not(.o_invisible_modifier),.guo_label_sales:not(.o_invisible_modifier),.guo_crm_receipt:not(.o_invisible_modifier),.o_form_renderer .o_field_widget[name=\"x_guo_leaf_balance\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {border-radius:6px!important;width:auto!important;min-width:88px;padding:4px 8px!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) i {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"])::after {content:\"Xuất Excel\"!important;display:inline!important;border:0!important;font-size:14px}\n.o_web_client:has(.o_list_view th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o-dropdown--menu:has(.o_export_all_menu,.o_menu_item [data-icon=\"upload\"]) &gt; :not(.o_export_all_menu):not(.o_menu_item:has([data-icon=\"upload\"])) {display:none!important}\n\n.o_web_client .o_action:is(.guo_team_card,.guo_teams,.guo_rewards) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]),\n.o_web_client:has(.o_main_navbar a[href=\"/odoo/action-793\"]) .o_action:not(:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"]))) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"]) :is(.o_dropdown_title,i) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"])::before {content:\"Xuất Excel\"}\n\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]):has(.o_field_widget[name=\"group_ids\"]) .o_form_renderer div:has(&gt; .o_field_widget[name=\"group_ids\"]) {font-size:0!important;line-height:0!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .o_field_widget[name=\"group_ids\"] {font-size:.9rem!important;line-height:1.5!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save_new {display:none!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save {font-size:0!important;min-height:33px;padding:4px 12px!important}\n.o_web_client:has(.o_action.guo_team_card) .modal-content:has(.o_field_widget[name=\"login\"]) .modal-footer .o_form_button_save::after {content:\"Lưu\";font-size:14px;line-height:1.45}\n</style></xpath>", next=base.replace('</style>',".o_web_client .o_list_view:has(th[data-name=\"x_guo_order_no\"]) .o_nocontent_help:has(.oe_view_nocontent_alias) &gt; .oe_view_nocontent_alias {display:none!important}\n.o_web_client .o_list_view:has(th[data-name=\"x_guo_order_no\"]) .o_nocontent_help:has(.oe_view_nocontent_alias) &gt; .o_view_nocontent_smiling_face {font-size:0!important}\n.o_web_client .o_list_view:has(th[data-name=\"x_guo_order_no\"]) .o_nocontent_help:has(.oe_view_nocontent_alias) &gt; .o_view_nocontent_smiling_face::after {content:\"Chưa có đơn hàng.\";font-size:18px;line-height:1.5}\n"+'</style>');
const norm=s=>s.replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
ok(prev?.inherit_id[0]===197&&[norm(base),norm(next)].includes(norm(prev.arch_db)),'unexpected change');
if(norm(prev.arch_db)===norm(base))await rpc('ir.ui.view','write',{ids:[3116],vals:{arch_db:next}});
ok(norm((await readStyle()).arch_db)===norm(next),'could not verify');
log('empty list view',true);
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
