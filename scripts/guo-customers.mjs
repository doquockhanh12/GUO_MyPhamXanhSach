import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Keep the CRM and sales navigation concise for GUO web orders only"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.ui.view'&&method==='create'&&params.vals_list.length<=2&&params.vals_list.every(v=>v.type==='form'&&v.mode==='extension'&&['guo.ec213.order.title.sales','guo.ec213.order.title.crm'].includes(v.name)&&['crm.lead','sale.order'].includes(v.model))))throw Error('scope');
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
const styleFor=(marker,title)=>{
const active=".o_form_view_container:has(."+marker+":not(.o_invisible_modifier))";
const scoped=t=>active+" > .o_control_panel .o_breadcrumb "+t;
const styles=[
 scoped('ol.breadcrumb > li:not(.o_back_button)')+'{display:none!important}',
 scoped('ol.breadcrumb > li.o_back_button')+'{padding:0!important}',
 scoped('li.o_back_button::before')+'{display:none!important}',
 scoped('li.o_back_button > a.text-truncate')+'{font-size:0!important;line-height:1.5}',
 scoped('li.o_back_button > a.text-truncate::before')+'{content:"‹ Quay lại";font-size:.95rem}',
 scoped('.o_last_breadcrumb_item > span.text-truncate')+'{display:none!important}',
 scoped('.o_last_breadcrumb_item::before')+'{content:"'+title+'";font-size:1rem;font-weight:500}',

].join('\n');
return styles.replaceAll('>','&gt;');
};
const specs=[
 ['sales','sale.order',1953,'guo.ec213.order.number.sales','//h1[field[@name=\'name\']]','not x_guo_web_ref or \'GUO-\' not in x_guo_web_ref','Đơn bán hàng'],
 ['crm','crm.lead',2379,'guo.ec213.order.number.header','//h3[field[@name=\'x_guo_order_no\']]','not x_guo_order_no or \'WC-\' in x_guo_order_no','Chi tiết đơn hàng'],
];
const masks=specs.map(([part,model,base,parent,xpath,condition,label])=>{
 const name='guo.ec213.order.title.'+part,marker='guo_label_'+part;
 const arch_db=`<xpath expr="${xpath}" position="after"><span class="${marker}" style="display:none" invisible="${condition}"><style>${styleFor(marker,label)}</style></span></xpath>`;
 return {name,model,base,parent,marker,arch_db};
});
async function main(){
 const before=await read('sale.order',codeDomain,['name','state','write_date','picking_ids','amount_total','x_guo_care_id'],1000);
 const vals_list=[];
 for(const item of masks){
   const {name,model,base,parent,marker,arch_db}=item;
   const rows=await read('ir.ui.view',[['name','in',[name,parent]]],['name','inherit_id','model','active','arch_db']);
   const original=rows.filter(r=>r.name===parent);
   const child=rows.filter(r=>r.name===name);
   ok(original.length===1&&original[0].model===model&&original[0].active&&original[0].inherit_id[0]===base,'base '+model);
   if(child.length)ok(child.length===1&&child[0].active&&child[0].inherit_id[0]===original[0].id&&child[0].arch_db.includes(marker),'check title');
   else vals_list.push({name,model,type:'form',mode:'extension',inherit_id:original[0].id,priority:1115,arch_db});
 }
 if(vals_list.length)log('created headings',await rpc('ir.ui.view','create',{vals_list}));
 for(const item of masks){
  const a=await view(item.model,'form',item.base);
  ok(a.arch.includes('class="'+item.marker+'"')&&a.arch.includes('o_last_breadcrumb_item'),'header '+item.model);
  ok(a.arch.includes(item.model==='sale.order'?'hide_trailing_zeros':'name="x_guo_order_no"'),'original fields '+item.model);
 }
 const p=await view('stock.picking');
 ok(p.arch.includes('guo_ship_label')&&p.arch.includes('x_guo_delivery_contact'),'delivery');
 const after=await read('sale.order',codeDomain,['name','state','write_date','picking_ids','amount_total','x_guo_care_id'],1000);
 ok(JSON.stringify(before)===JSON.stringify(after),'sale changed');
 log('views checked and sales unchanged',[3,after.length]);
}

if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
