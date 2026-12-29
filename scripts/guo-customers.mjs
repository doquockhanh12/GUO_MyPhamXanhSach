import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Simplify CRM action menus and retain customer and order Excel export"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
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
const tiers=[1,2,3,4];
const policy=['x_guo_leaf_unit','x_guo_leaf_min','x_guo_leaf_days',...tiers.flatMap(i=>['x_guo_cost_'+i,'x_guo_value_'+i])];
const teamDomain=[['id','in',[1,2]]];
const menuDomain=[['action','in',['ir.actions.act_window,307','ir.actions.act_window,308','ir.actions.act_window,799']]];
const ruleDomain=[['state','=','code'],'|','|','|','|',['code','ilike','x_guo_leaf_min'],['code','ilike','x_guo_amount'],['code','ilike','x_guo_value_'],['code','ilike','Bán hàng'],['code','ilike','Trang web']];
const configDomain=[['model','=','res.company'],['arch_db','ilike','x_guo_leaf_unit']];
const cfgMenus=()=>read('ir.ui.menu',menuDomain,['name','active','action','parent_id','complete_name']);
const cfgRules=()=>read('ir.actions.server',ruleDomain,['code','model_name']);
const cfgSettings=()=>read('res.company',[['id','=',1]],policy);
const cfgViews=()=>read('ir.ui.view',configDomain,['model','arch_db','active','name','inherit_id','priority']);
const cfgTeams=()=>read('crm.team',teamDomain,['name','active','member_ids','alias_id','user_id']);
const teamViews=()=>Promise.all(['form','list'].map(typ=>view('crm.team',typ)));
const modelId=async model=>(await read('ir.model',[['model','=',model]],['id'],1))[0].id;
const field=async(model,name,ttype,field_description,opt={})=>{
 const [item]=await read('ir.model.fields',[['model','=',model],['name','=',name]],['ttype','state','store','compute','depends','readonly']);
 if(item){ok(item.state==='manual'&&item.ttype===ttype&&(!opt.compute||item.compute===opt.compute),'field conflict '+name);return item.id}
 const vals={name,model_id:await modelId(model),ttype,field_description,state:'manual',copied:false,...opt};
 const [id]=await rpc('ir.model.fields','create',{vals_list:[vals]});return id;
};
const actName='GUO · Đã nhận hàng từ tài khoản đã xác minh';
const inspectCode="if records:\n    raise UserError('Chưa mở xác nhận nhận hàng.')\naction={'type':'ir.actions.client','tag':'reload'}";
const snapshot=()=>read('sale.order',[['x_guo_web_ref','=like','GUO-%']],['write_date','state','x_guo_care_id','picking_ids','amount_total'],1000);
const compare=async before=>ok(JSON.stringify(await snapshot())===JSON.stringify(before),'sales changed');
const actions=async ids=>read('ir.actions.server',[['id','in',ids]],['code','model_name']);
const patchCode=async(id,orig,code)=>{
 const [a]=await actions([id]); ok(a&&[orig,hash(code)].includes(hash(a.code)),'conflict action '+id);
 if(hash(a.code)!==hash(code))await rpc('ir.actions.server','write',{ids:[id],vals:{code}});
 ok(hash((await actions([id]))[0].code)===hash(code),'verify '+id);
};
const upsert=async(name,model,type,arch_db,parent)=>{
 const [prior]=await read('ir.ui.view',[['name','=',name]],['model','type','active','arch_db','inherit_id']);
 if(prior){ok(prior.model===model&&prior.active&&prior.type===type&&hash(prior.arch_db)===hash(arch_db),'inspect view '+name);return prior.id}
 const [id]=await rpc('ir.ui.view','create',{vals_list:[{name,model,type,arch_db,priority:1300,...(parent?{mode:'extension',inherit_id:parent}:{mode:'primary'})}]});return id;
};

const specs=[["x_guo_arrived_at","datetime","Đơn vị vận chuyển báo giao lúc"],["x_guo_rma","char","Trạng thái yêu cầu trả hàng"],["x_guo_rma_items","text","Sản phẩm yêu cầu trả"],["x_guo_rma_reason","text","Lý do trả hàng"],["x_guo_rma_photo1","binary","Ảnh minh chứng 1"],["x_guo_rma_photo2","binary","Ảnh minh chứng 2"],["x_guo_rma_feedback","char","Lý do từ chối"],["x_guo_rma_date","datetime","Ngày yêu cầu trả hàng"]];
const threshold=i=>"x_guo_min_display_"+i;
const legalFields=[...specs.map(a=>a[0]),...tiers.map(threshold)];
const write=(model,id,vals)=>rpc(model,'write',{ids:[id],vals});
const constant=async()=>JSON.stringify([await cfgSettings(),await snapshot(),await rpc('x_guo_customer_care','search_count',{domain:[]})]);
async function main(){
const base=await constant();
const existing="<xpath expr=\"//t[@t-set='head']\" position=\"inside\"><style type=\"text/css\" id=\"guo-menu-scope\">\n.o_web_client .o_action:has(:is(.guo_rewards,.guo_teams,.guo_team_card,.guo_ship_label:not(.o_invisible_modifier),.guo_label_sales:not(.o_invisible_modifier),.guo_crm_receipt:not(.o_invisible_modifier),.o_form_renderer .o_field_widget[name=\"x_guo_leaf_balance\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {border-radius:6px!important;width:auto!important;min-width:88px;padding:4px 8px!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) i {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"])::after {content:\"Xuất Excel\"!important;display:inline!important;border:0!important;font-size:14px}\n.o_web_client:has(.o_list_view th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o-dropdown--menu:has(.o_export_all_menu,.o_menu_item [data-icon=\"upload\"]) &gt; :not(.o_export_all_menu):not(.o_menu_item:has([data-icon=\"upload\"])) {display:none!important}\n</style></xpath>", updated="<xpath expr=\"//t[@t-set='head']\" position=\"inside\"><style type=\"text/css\" id=\"guo-menu-scope\">\n.o_web_client .o_action:has(:is(.guo_rewards,.guo_teams,.guo_team_card,.guo_ship_label:not(.o_invisible_modifier),.guo_label_sales:not(.o_invisible_modifier),.guo_crm_receipt:not(.o_invisible_modifier),.o_form_renderer .o_field_widget[name=\"x_guo_leaf_balance\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {border-radius:6px!important;width:auto!important;min-width:88px;padding:4px 8px!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) i {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"])::after {content:\"Xuất Excel\"!important;display:inline!important;border:0!important;font-size:14px}\n.o_web_client:has(.o_list_view th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o-dropdown--menu:has(.o_export_all_menu,.o_menu_item [data-icon=\"upload\"]) &gt; :not(.o_export_all_menu):not(.o_menu_item:has([data-icon=\"upload\"])) {display:none!important}\n\n.o_web_client .o_action:is(.guo_team_card,.guo_teams,.guo_rewards) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]),\n.o_web_client:has(.o_main_navbar a[href=\"/odoo/action-793\"]) .o_action:not(:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"]))) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"more_vert\"]) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"]) :is(.o_dropdown_title,i) {display:none!important}\n.o_web_client .o_list_view:has(th:is([data-name=\"x_guo_leaf_balance\"],[data-name=\"x_guo_order_no\"])) .o_control_panel button[data-hotkey=\"u\"]:has(i[data-icon=\"settings\"])::before {content:\"Xuất Excel\"}\n</style></xpath>";
const readStyle=async()=> (await read('ir.ui.view',[['id','=',3116],['name','=','guo.ec213.menu.exports']],['arch_db','type','inherit_id','active']))[0];
const norm=s=>s.replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
const old=await readStyle();
ok(old&&old.active&&old.inherit_id[0]===197&&old.type==='qweb','missing style');
ok([existing,updated].map(norm).includes(norm(old.arch_db)),'style changed');
if(norm(old.arch_db)!==norm(updated))await write('ir.ui.view',3116,{arch_db:updated});
ok(norm((await readStyle()).arch_db)===norm(updated),'save failed');log('CRM menu checked',true);
ok(base===await constant(),'data changed');log('business data unchanged',true);
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
