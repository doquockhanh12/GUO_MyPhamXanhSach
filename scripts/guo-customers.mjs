import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Check GUO team view labels and existing website order states without changes"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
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

async function main(){

const [window]=await read('ir.actions.act_window',[['id','=',793]],['domain','context','res_model','view_id','name']);
log('orders domain',window);
const rows=await read('crm.lead',[['x_guo_order_id','!=',false],['active','=',true]],['x_guo_order_id','x_guo_flow','create_date','activity_ids','stage_id'],100);
const saved=await read('sale.order',[['id','in',rows.map(t=>t.x_guo_order_id[0])]],['name','x_guo_web_ref','create_date','state','invoice_ids','picking_ids','x_guo_care_id','x_guo_receipt_required','client_order_ref'],100);
log('old list',rows.map(l=>{const o=saved.find(o=>o.id===l.x_guo_order_id[0]);return [l.id,o.id,/^S\d+$/.test(o.name)?o.name:'other',o.create_date,l.x_guo_flow,l.activity_ids.length,o.state,o.invoice_ids.length,o.picking_ids.length,!!o.x_guo_care_id,!!o.x_guo_receipt_required,(o.x_guo_web_ref||'').startsWith('GUO-')?'GUO':(o.client_order_ref||'').startsWith('WC-')?'WC':'other']}));
const v=await view('crm.team');log('team tags',v.arch.match(/<(?:form|field|label|string|group)[^>]*(?:member_ids|use_leads|use_opportunities|invoic|name="name"|for="name"|guo_team_card)[^>]*>/g));
const views=await read('ir.ui.view',[['model','=','res.users'],['active','=',true],['type','=','form'],'|','|',['name','ilike','simple'],['name','ilike','quick'],['arch_db','ilike','access rights']],['name','arch_db','inherit_id','mode']);
log('forms',views.map(v=>[v.id,v.name,v.inherit_id?.[0],v.mode]));
for(const r of views.filter(v=>v.mode==='primary'&&v.arch_db.length<11000).slice(0,4)){log('user form '+r.id,r.arch_db.replace(/\s+/g,' ').slice(0,1900))}
const guo=await read('ir.ui.view',[['model','=','crm.team'],['active','=',true],['name','ilike','guo']],['name','inherit_id','arch_db']);
log('GUO team',guo.map(r=>[r.id,r.name,r.inherit_id[0],hash(r.arch_db)]));
log('team props',(await read('ir.model.fields',[['model','=','crm.team'],['name','in',['x_guo_invoicing_target','invoiced_target','use_leads','use_opportunities']]],['name','field_description','help','ttype'])));

}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
