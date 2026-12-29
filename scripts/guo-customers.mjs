import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Check scoped export menus and delivery workflow metadata in GUO"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(false))throw Error('scope');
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
async function main(){
const teams=await cfgTeams();for(const t of teams)log('team',[t.id,t.name,t.active,!!t.user_id,t.member_ids.length,!!t.alias_id]);
const views=await read('ir.ui.view',[['active','=',true],['name','ilike','guo']],['model','name','arch_db','inherit_id','type'],160);
log('custom',views.map(v=>[v.id,v.name,v.type]));
for(const v of views.filter(v=>v.arch_db.includes('o_pager')||v.type==='qweb'||v.arch_db.includes('o_web_client'))){
log('styles',[v.id,v.name,v.inherit_id,v.arch_db.match(/[^\n]{0,84}(?:o_pager|o_web_client|o_control_panel|o_main_navbar|<style|<xpath)[^\n]{0,150}/g)?.slice(0,7)])}
const root=await read('ir.ui.view',[['key','=','web.webclient_bootstrap']],['name','arch_db','active']);for(const r of root)log('style root',[r.id,r.name,r.arch_db.match(/<t (t-call|t-set)="[^"]+"/g)?.slice(0,12)]);
const tech=await read('ir.model.fields',[['model','in',['stock.return.picking','stock.return.picking.line','crm.team']],['name','in',['product_return_moves','picking_id','return_reason_id','move_id','quantity','product_id','invoicing_target','invoice_target','invoiced_target']]],['name','model','required']);
log('tech',tech.map(x=>[x.name,x.model,x.required]));
const getFields=await read('ir.model.fields',[['model','in',['sale.order','crm.lead','stock.picking']],['name','=','x_guo_flow']],['name','model','depends','compute','store']);
log('stage fields',getFields.map(r=>[r.id,r.model,r.depends,hash(r.compute),r.store]));
const acts=await read('ir.actions.server',[['id','in',[792,897]]],['code']);log('guards',acts.map(a=>[a.id,hash(a.code)]));
const list=await read('ir.actions.act_window',[['id','in',[895,896,793]]],['name','res_model','view_id']);log('lists',list);
const flows=await read('crm.lead',[['x_guo_order_id','!=',false]],['team_id','x_guo_flow'],500);log('teams orders',flows.reduce((a,r)=>({...a,[r.team_id?.[0]]:1+(a[r.team_id?.[0]]||0)}),{}));
const products=await read('product.template',[['default_code','in',["44499-P44499","43600-P43600","43115-P43115","44335-P44335","35700-P35700","38315-V38316","38315-V38317","38315-V44150","8973-V42414","8973-V42415","38980-P38980","20673-P20673","17404-V41848","17404-V41847","18664-V41850","18664-V41849","26613-P26613","7016-P7016","8982-P8982","18194-P18194","9470-P9470","7005-P7005","18658-V21433","18658-V21435","18658-V21434","19555-P19555","38147-V38148","38147-V38149","38147-V41986","42737-V42746","42737-V42747","43736-P43736","42129-V42386","42129-V42387","43558-P43558","43408-V43409","43408-V43410","42918-V42938","42918-V42939","42918-V42941","42918-V42937","44363-V44392","44363-V44393","44363-V44394","44363-V44395","30413-V30487","30413-V30486","30413-V30485","30413-V30484","30413-V30483","30413-V30482","30413-V30480","30413-V30481","9631-P25062","9631-V25071","9631-V25070","9631-P25676","9631-P25057","9631-V28530","9631-V25069","9631-V25065","9631-V25067","24094-V25112","24094-V25111","24094-V25110","24094-V25109","20866-P20866","15254-V15269","15254-V15268","43758-V44085","43758-V44086","43758-V44087","43758-V44088","43758-V44083","43758-V44084","43384-P43384","26524-P26524","40901-V40902","40901-V40903","40901-V40905","40901-V40904","40901-V40907","40901-V40906","40941-P40941","40950-P40950","40909-P40909","40959-V40961","40959-V40963","40959-V40960","40959-V40962","44043-V44055","44043-V44054","43515-P43515","43436-V43446","43436-V43447","43436-P42284","43336-V43349","43336-V43347","43336-V43348","43336-V43345","43336-V43346","41944-P41944","41943-P41943","41935-P41935","30119-V30166","30119-V30171","30119-V30169","30119-V30170","30119-V30167","30119-V30168","28351-V28376","28351-V28375","28351-V28374","28351-V28373","25382-V28577","25382-V28576","25382-V28575","25382-V28574","25383-V28927","25383-V28926","25383-V28925","25383-V28924","25381-V29056","25381-V29055","25381-V29054","25381-V29053","25380-V25515","25380-V25519","25380-V25523","25380-V25521","25380-V25526","25380-V25525","25379-V25484","25379-V25482","25379-V25480","25379-V25478","25384-V25472","25384-V25473","25378-V30635","25378-V30634","25378-V30633","25378-V30632","25378-V30631","25378-V30630","25378-V30628","25378-V30629","28899-V39931","28899-V39932","28839-P28839","28888-P28888","27352-V39934","27345-P27345","20994-P20994","14035-P14035","14037-P14037","21329-P21329","14039-P14039","21328-V39933","20132-P20132","20131-P20131","20988-P20988","20998-P20998","21333-P21333","14038-P14038"]],['active','=',true]],['list_price'],200);
const a=products.map(p=>p.list_price).sort((x,y)=>x-y);
log('prices',[a.length,a.filter(v=>v<300000).length,a.filter(v=>v<100000).length,(a[81]+a[82])/2]);
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
