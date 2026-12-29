// Optional private audit. No website route, scheduled build hook or Odoo writes.
// In the project's production environment: node scripts/guo-customers.mjs --check
import {list} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {tagId,directoryDomains} from '../lib/customer-directory.ts';

const site='https://edu-uit-crm-guo-ec213.odoo.com';
const prod=process.env.VERCEL_ENV==='production' && process.env.VERCEL==='1'
  && process.env.ODOO_URL?.replace(/\/$/,'')===site && !!process.env.ODOO_CUSTOMER_API_KEY?.trim();
const out=(name,summary)=>console.info('[GUO directory]',name,JSON.stringify(summary));
async function call(model,method,params,retry=true) {
  if(method!=='search_read')throw Error('Only read operations permitted');
  await pause(310);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const result=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});
  if(result.status===429&&retry&&['search_read','fields_get','search_count'].includes(method)){
    await pause(2200);return call(model,method,params,false);
  }
  if(!result.ok){out(model+'/'+method,result.status);throw Error('unavailable');}
  return result.json();
}
const read=(model,domain,fields,limit=4)=>call(model,'search_read',{domain,fields,limit,context:{lang:'vi_VN',active_test:false}});
const actionType='ir.actions.act_window',menuType='ir.ui.menu';
const partner='res.partner';

function check(ok){if(!ok)throw Error('Check failed');}
async function inventory(){
  const work={
    channel:async()=>{
      const sales=await read('sale.order',[],['state','x_guo_web_ref','client_order_ref','x_guo_care_id','delivery_status','opportunity_id','partner_id'],501);
      const groups={};
      for(const o of sales){
        const c=o.x_guo_web_ref?.startsWith?.('GUO-')?'GUO':o.client_order_ref?.startsWith?.('WC-')?'WC':o.opportunity_id?'CRM':'manual';
        const k=[c,o.state,o.delivery_status,!!o.x_guo_care_id].join('/');
        groups[k]=(groups[k]||0)+1;
      }
      return groups;
    },
    rules:async()=>{
      const rows=await read('base.automation',[['model_id.model','in',['sale.order','pos.order','stock.picking','x_guo_customer_care']]],['active','trigger','model_id','action_server_ids','filter_domain'],45);
      return rows.map(r=>[r.id,r.active,r.trigger,r.model_id[0],r.action_server_ids,String(r.filter_domain).match(/(?:state|x_guo_\w+|picking_type_code|sale_id|done|outgoing)/g)]);
    },
    stockRules:async()=>{
      const actions=await read('ir.actions.server',[['model_id.model','=','stock.picking'],['state','=','code'],['code','ilike','x_guo_care_id']],['code'],10);
      return actions.map(a=>({id:a.id,length:a.code.length,fingerprint:createHash('sha256').update(a.code.trim()).digest('hex'),
        markers:['GUO-EARN-WEB-','x_studio_sale_order','x_guo_leaf_unit','x_guo_web_ref','WC-','GUO-EARN-STORE-'].filter(k=>a.code.includes(k))}));
    },
    orderFields:async()=>{
      const rows=await read('ir.model.fields',[['model','=','sale.order'],['name','in',['x_guo_store','x_guo_care_id','x_guo_web_ref','team_id','tag_ids','warehouse_id','pos_order_count']]],['name','ttype','model_id','relation'],20);
      return rows.map(p=>[p.name,p.ttype,p.model_id[0],p.relation]);
    },
    apps:async()=> (await read('ir.module.module',[['name','in',['sale_management','point_of_sale','stock','pos_sale']]],['name','state'])).map(p=>[p.name,p.state]),
    form:async()=>(await read('ir.model.data',[['module','=','sale'],['name','in',['view_order_form','view_order_tree','view_order_tree_no_onboarding']]],['name','res_id'])).map(r=>[r.name,r.res_id]),
    loyalty:async()=>(await read('res.company',[['active','=',true]],['x_guo_leaf_unit'])).map(r=>[r.id,r.x_guo_leaf_unit]),
    schema:async()=>(await read('ir.model.fields',[['model','=','base.automation'],['name','in',['trigger_field_ids','trigger','action_server_ids','trg_selection_field_id','filter_domain']]],['name','ttype','relation'],10)).map(p=>[p.name,p.ttype,p.relation])
  };
  for(const [name,job] of Object.entries(work)){try{out(name,await job())}catch{out(name,'unavailable')}}
}
if(prod&&process.argv[2]==='--channels')await inventory();
