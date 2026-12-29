import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Find GUO orders by sales number or earlier customer reference"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.ui.view'&&method==='create'&&params.vals_list.length===1&&params.vals_list[0].name==='guo.ec213.order.number.search'&&params.vals_list[0].type==='search'&&params.vals_list[0].model==='crm.lead'&&params.vals_list[0].mode==='primary')&&!(model==='ir.actions.act_window'&&method==='write'&&params.ids.length===1&&params.ids[0]===793&&Object.keys(params.vals).join()==='search_view_id'))throw Error('scope');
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
const checkKeys=async()=>{
 const rules=await read('base.automation',[['active','=',true],['model_id.model','in',['crm.lead','sale.order','stock.picking']]],['filter_domain','filter_pre_domain','action_server_ids','trigger'],150);
 log('domains',rules.map(a=>[a.id,a.action_server_ids,a.trigger,['client_order_ref','x_guo_web_ref','name','GUO-'].filter(k=>String(a.filter_domain+a.filter_pre_domain).includes(k))]));
 const refs=await read('ir.actions.server',[['state','=','code'],['code','ilike','client_order_ref']],['code'],80);
 for(const a of refs)log('refs',[a.id,a.code.split('\n').filter(l=>l.includes('client_order_ref')).map(s=>[s.includes('WC-'),s.includes('x_guo_web_ref'),s.includes('GUO-')])]);
 const routes=await read('ir.actions.act_window',[['res_model','in',['sale.order','stock.picking','crm.lead']],['domain','ilike','client_order_ref']],['res_model','domain'],100);
 log('routes',routes.map(a=>[a.id,a.res_model,a.domain.includes('GUO-')]));
 const fields=await read('ir.model.fields',[['state','=','manual'],'|',['compute','ilike','client_order_ref'],['related','ilike','client_order_ref']],['name','model'],80);
 log('computed',fields.map(a=>[a.model,a.name]));
}
const searchSetup=async()=>{
 const aType='ir.actions.act_window',key='guo.ec213.order.number.search',m='crm.lead';
 const action=async()=>(await read(aType,[['id','=',793]],['search_view_id','res_model','views','domain','context']))[0];
 const a=await action();
 ok(a.res_model===m&&a.views[0][0]===2848&&a.domain.includes('x_guo_order_id'),'not GUO action');
 const archView=await view(m,'search',a.search_view_id?.[0]||false);
 const root=archView.id;
 log('search base',[root,a.search_view_id?.[0],archView.arch.match(/<field [^>]+>/g)?.slice(0,2).map(x=>x.slice(0,260))]);
 const found=await read('ir.ui.view',[['name','=',key]],['model','active','mode','arch_db','inherit_id']);
 ok(found.length<=1,'search duplicate');
 const filter="['|','|','|','|',('x_guo_order_id.name','ilike',self),('x_guo_order_id.x_guo_web_ref','ilike',self),('x_guo_buyer_name','ilike',self),('phone','ilike',self),('x_guo_buyer_email','ilike',self)]";
 const arch_db='<xpath expr="//search/field[1]" position="before"><field name="x_guo_order_no" string="Đơn hàng" filter_domain="'+filter+'"/></xpath>';
 let id=found[0]?.id;
 if(!id){
   ok(root&&archView.arch.includes('<search')&&!archView.arch.includes('name="x_guo_order_no"'),'unexpected search');
   [id]=await rpc('ir.ui.view','create',{vals_list:[{name:key,model:m,type:'search',mode:'primary',priority:1100,inherit_id:root,arch_db}]});
 }else ok(found[0].active&&found[0].model===m&&found[0].mode==='primary'&&found[0].arch_db.includes('x_guo_order_id.name'),'unexpected view');
 const arch=(await view(m,'search',id)).arch;
 ok(arch.includes('x_guo_order_id.name')&&arch.includes('x_guo_order_id.x_guo_web_ref'),'search not loaded');
 const orders=await read('sale.order',codeDomain,orderFields);
 const sample=orders.find(o=>o.picking_ids.length);
 const query=value=>read(m,[['x_guo_order_id','!=',false],'|','|','|','|',['x_guo_order_id.name','ilike',value],['x_guo_order_id.x_guo_web_ref','ilike',value],['x_guo_buyer_name','ilike',value],['phone','ilike',value],['x_guo_buyer_email','ilike',value]],['x_guo_order_no'],3);
 for(const value of [sample.name,sample.x_guo_web_ref]){
  const results=await query(value);
  ok(results.length===1&&results[0].x_guo_order_no===sample.name&&results[0].id===sample.opportunity_id[0],'search mismatch');
 }
 const again=await action();
 ok(JSON.stringify(again)===JSON.stringify(a),'concurrent search change');
 if(root!==id)await rpc(aType,'write',{ids:[793],vals:{search_view_id:id}});
 const current=await action();
 ok(current.search_view_id[0]===id&&current.domain===a.domain&&current.context===a.context&&JSON.stringify(a.views)===JSON.stringify(current.views),'search verification');
 log('old and new search',[root,id,true]);
}
async function main(){
 await searchSetup();
 await checkKeys();
}

if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
