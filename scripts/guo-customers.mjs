import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Resolve the assigned GUO employee and simplify delivery headings"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((method==='create'&&params.vals_list.length===1)&&((model==='ir.model.fields'&&params.vals_list[0].name==='x_guo_delivery_contact'&&params.vals_list[0].readonly&&!params.vals_list[0].store)||(model==='ir.ui.view'&&params.vals_list[0].name==='guo.ec213.picking.simple.title'&&params.vals_list[0].mode==='extension'&&params.vals_list[0].model==='stock.picking'))))throw Error('scope');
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
const shipping='stock.picking',key='x_guo_order_no',person='x_guo_delivery_contact',viewName='guo.ec213.picking.simple.title';
const project=async()=>{
 const orders=await read('sale.order',codeDomain,['x_guo_web_ref','opportunity_id','picking_ids','user_id','name','x_guo_dispatched_id','write_date','state','amount_total','x_guo_care_id'],1000);
 const linked=orders.filter(r=>r.picking_ids.length);
 const picks=await read(shipping,[['sale_id','in',linked.map(o=>o.id)],['picking_type_code','=','outgoing']],['sale_id','user_id','name','write_date','state','date_done',key],1000);
 const other=await read(shipping,[['sale_id','not in',orders.map(o=>o.id)]],['user_id','write_date','state','date_done',key],1000);
 const model=await read('ir.model',[['model','=',shipping]],['model']);
 const v=await view(shipping);
 const f=v.arch.match(/<field [^>]*>/g).filter(s=>/name="(user_id|x_guo_order_no|sale_id)"|id="guo_picking_number"/.test(s));
 const css=await read('ir.ui.view',[['model','in',[shipping,'crm.lead','sale.order','res.partner']],['active','=',true],['arch_db','ilike','<style']],['name','model','arch_db']);
 log('form',[v.id,f.map(s=>s.slice(0,230)),css.map(v=>[v.id,v.model,v.arch_db.includes('o_control_panel')])]);
 log('linked',{orders:orders.length,out:picks.length,others:other.length,assigned:linked.filter(o=>o.x_guo_dispatched_id).length,stockOwner:picks.filter(p=>p.user_id).length,matching:picks.filter(p=>linked.some(o=>o.id===p.sale_id[0]&&o.name===p[key])).length});
 ok(v.id===2612&&model.length===1&&picks.length&&other.every(p=>!p[key]),'unexpected base');
 const existing=await read('ir.model.fields',[['model','=',shipping],['name','=',person]],['name','ttype','readonly','store','compute','depends'],2);
 const depends='sale_id.x_guo_dispatched_id.name,sale_id.user_id.name,x_guo_order_no,user_id.name';
 const compute=`for rec in self:
    sale = rec.sale_id
    label = False
    if rec.x_guo_order_no and sale and sale.has_access('read'):
        staff = rec.user_id or sale.x_guo_dispatched_id or sale.user_id
        if staff:
            label = (staff.name or '').strip()
            if len(label)>11 and label[-11:-8]==' - ' and label[-8:].isdigit():
                label = label[:-11].strip()
    rec['x_guo_delivery_contact'] = label or False`;
 if(!existing.length){
   await rpc('ir.model.fields','create',{vals_list:[{name:person,model_id:model[0].id,field_description:'Người phụ trách GUO',ttype:'char',readonly:true,copied:false,state:'manual',store:false,compute,depends}]});
 }else ok(existing.length===1&&existing[0].compute.trim()===compute&&existing[0].readonly&&!existing[0].store,'contact changed');
 const sample=await read(shipping,[['id','in',[...picks,...other].map(p=>p.id)]],['id','sale_id','user_id',key,person,'state','write_date'],2000);
 const all=sample.filter(p=>p[key]);
 ok(all.length===picks.length&&sample.every(row=>row[person]?row[key]:!row[key]),'scoping');
 let matched=0;
 for(const r of all){
  const sale=linked.find(o=>o.id===r.sale_id[0]);
  ok(sale.name===r[key],'order link');
  const staff=r.user_id||sale.x_guo_dispatched_id||sale.user_id;
  const [user]=await read('res.users',[['id','=',staff[0]]],['name'],1);
  if(user.name.trim().replace(/ - [0-9]{8}$/,'').trim()===r[person])matched++;
 }
 ok(matched===all.length,'owner mismatch');
 log('names verified',[matched,sample.filter(r=>!r[key]&&r[person]).length]);
 return {orders,linked,picks,other,model,v};
};
const snapshot=async data=>{
 const after=await read(shipping,[['id','in',[...data.picks,...data.other].map(p=>p.id)]],['user_id','name','write_date','state','date_done'],2000);
 ok(after.length===data.picks.length+data.other.length&&[...data.picks,...data.other].every(p=>after.some(r=>p.id===r.id&&p.write_date===r.write_date&&(!p.name||r.name===p.name)&&p.state===r.state&&p.date_done===r.date_done&&JSON.stringify(p.user_id)===JSON.stringify(r.user_id))),'data changed');
 const live=await read('sale.order',codeDomain,['x_guo_web_ref','opportunity_id','picking_ids','user_id','name','x_guo_dispatched_id','write_date','state','amount_total','x_guo_care_id'],1000);
 ok(JSON.stringify(data.orders)===JSON.stringify(live),'sale changed');
 log('checked unmodified',[live.length,after.length]);
};
const active=".o_form_view_container:has(.guo_ship_label:not(.o_invisible_modifier))";
const scoped=t=>active+" > .o_control_panel .o_breadcrumb "+t;
const styles=[
 scoped('ol.breadcrumb > li:not(.o_back_button)')+'{display:none!important}',
 scoped('ol.breadcrumb > li.o_back_button')+'{padding:0!important}',
 scoped('li.o_back_button::before')+'{display:none!important}',
 scoped('li.o_back_button > a.text-truncate')+'{font-size:0!important;line-height:1.5}',
 scoped('li.o_back_button > a.text-truncate::before')+'{content:"‹ Quay lại";font-size:.95rem}',
 scoped('.o_last_breadcrumb_item > span.text-truncate')+'{display:none!important}',
 scoped('.o_last_breadcrumb_item::before')+'{content:"Giao hàng";font-size:1rem;font-weight:500}',
 active+' .guo_order_source a {font-size:0!important}',
 active+' .guo_order_source a::before {content:"Mở đơn bán";font-size:1rem}',
 '.guo_ship_label {font-size:1rem;font-weight:400;line-height:1.5;margin:0 0 .45rem .25rem}',
 '.guo_ship_label .o_field_widget {margin-bottom:0!important}'
].join('\n');
const mask=(path,expr)=>'<xpath expr="'+path+'" position="attributes"><attribute name="invisible" add="('+expr+')" separator=" or "/></xpath>';
const xml=`<data>
 <xpath expr="//h1[field[@name='x_guo_order_no']]" position="after">
  <div class="guo_ship_label" invisible="not x_guo_order_no">
   <style>${styles.replaceAll('>','&gt;')}</style>
   <field name="x_guo_delivery_contact" nolabel="1" readonly="1" invisible="not x_guo_delivery_contact"/>
  </div>
 </xpath>
 <xpath expr="//field[@id='guo_picking_number']" position="replace"/>
 ${mask("//field[@name='sale_id']","x_guo_order_no")}
 <xpath expr="//field[@name='sale_id']" position="after">
   <field name="sale_id" string="Đơn bán hàng" id="guo_source_order" class="guo_order_source" readonly="1" invisible="not x_guo_order_no"/>
 </xpath>
 ${mask("//field[@name='user_id']","x_guo_order_no and x_guo_delivery_contact")}
 <xpath expr="//field[@name='user_id']" position="after">
   <field name="x_guo_delivery_contact" string="Người phụ trách" id="guo_ship_staff" readonly="1" invisible="not x_guo_order_no or not x_guo_delivery_contact"/>
 </xpath>
</data>`;
const apply=async data=>{
 const existing=await read('ir.ui.view',[['name','=',viewName]],['model','type','inherit_id','arch_db','active']);
 if(!existing.length){
  ok(data.v.arch.includes('id="guo_picking_number"')&&data.v.arch.includes('name="x_guo_order_no"'),'unknown header');
  const [parent]=await read('ir.ui.view',[['name','=','guo.ec213.order.number.shipping'],['active','=',true]],['id','inherit_id','model']);
  ok(parent?.inherit_id?.[0]===2612&&parent.model===shipping,'wrong base');
  const [id]=await rpc('ir.ui.view','create',{vals_list:[{name:viewName,model:shipping,type:'form',mode:'extension',priority:1110,inherit_id:parent.id,arch_db:xml}]});
  log('new header',id);
 }else{
  ok(existing.length===1&&existing[0].model===shipping&&existing[0].active&&existing[0].arch_db.includes('guo_ship_label'),'unknown view');
  log('current',[existing[0].id,hash(existing[0].arch_db)]);
 }
 const v=await view(shipping);
 ok(v.id===2612&&v.arch.includes('guo_ship_label')&&v.arch.includes('x_guo_delivery_contact')&&!v.arch.includes('id="guo_picking_number"')&&v.arch.includes('hide_trailing_zeros'),'view integrity');
 log('display',[v.arch.includes('o_last_breadcrumb_item'),v.arch.includes('guo_source_order'),v.arch.includes('guo_ship_staff')]);
}
async function main(){
 const data=await project();
 try{await apply(data)}finally{await snapshot(data)}
}

if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
