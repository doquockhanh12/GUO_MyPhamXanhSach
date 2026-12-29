import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Apply short identifiers to GUO receipts, CRM and delivery views"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='ir.model.fields'&&method==='create'&&params.vals_list.every(f=>f.name==='x_guo_order_no'&&!f.store&&f.readonly))||(model==='ir.ui.view'&&method==='create'&&params.vals_list.every(v=>v.name.startsWith('guo.ec213.order.number.')&&v.mode==='extension'))||(model==='ir.actions.server'&&method==='write'&&params.ids.length===1&&[784,785,788,792,783].includes(params.ids[0])&&Object.keys(params.vals).join()==='code')))throw Error('scope');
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
const field='x_guo_order_no',title='Mã đơn hàng';
const definitions={
 'crm.lead':['x_guo_order_id.name,x_guo_ref',`for rec in self:
    ref = rec.x_guo_ref or ''
    order = rec.x_guo_order_id
    rec['x_guo_order_no'] = order.name if ref.startswith('GUO-') and order and order.has_access('read') else ref or False`],
 'stock.picking':['sale_id.name,sale_id.x_guo_web_ref,picking_type_code',`for rec in self:
    order = rec.sale_id
    rec['x_guo_order_no'] = order.name if rec.picking_type_code == 'outgoing' and order and order.has_access('read') and (order.x_guo_web_ref or '').startswith('GUO-') else False`],
};
const opts="{'hide_trailing_zeros': True, 'min_display_digits': 0}";
const node=(path,attrs)=>'<xpath expr="'+path+'" position="attributes">'+attrs+'</xpath>';
const qty=path=>node(path,'<attribute name="options">'+opts+'</attribute>');
const hide=(path,expr)=>node(path,'<attribute name="invisible" add="('+expr+')" separator=" or "/>');
const rename=(n,newName)=>node("//field[@name='"+n+"']",'<attribute name="name">'+newName+'</attribute>');
const move="//field[@name='move_ids']//list//field";
const line="//field[@name='order_line']//list//field";
const orderMatch="x_guo_web_ref and 'GUO-' in x_guo_web_ref and ";
const patches=[
 ['shipping','stock.picking','form',2612,
   `<xpath expr="//h1//field[@name='name']" position="before"><field name="x_guo_order_no" readonly="1" invisible="not x_guo_order_no"/></xpath>`+
   hide("//h1//field[@name='name']","x_guo_order_no")+
   hide("//field[@name='origin']","x_guo_order_no and origin == x_guo_order_no")+
   `<xpath expr="//group[@name='other_infos']" position="inside"><field name="name" id="guo_picking_number" string="Số phiếu kho" invisible="not x_guo_order_no" readonly="1"/></xpath>`+
   qty(move+"[@name='product_uom_qty']")+qty(move+"[@name='quantity']")],
 ['sales','sale.order','form',1953,
    hide("//field[@name='client_order_ref']",orderMatch+"client_order_ref == x_guo_web_ref")+
    hide("//field[@name='origin']",orderMatch+"origin == x_guo_web_ref")+
    ['product_uom_qty','qty_delivered','qty_invoiced'].map(f=>qty(line+"[@name='"+f+"']")).join('')],
 ['items','sale.order','form',2847,
    rename('x_guo_web_ref','name')+qty(line+"[@name='product_uom_qty']")],
 ['orders','crm.lead','list',2848,rename('x_guo_ref',field)],
 ['header','crm.lead','form',2379,rename('x_guo_ref',field)],
].map(([id,model,type,inherit_id,source])=>({name:'guo.ec213.order.number.'+id,model,type,inherit_id,priority:1100,mode:'extension',arch_db:'<data>'+source+'</data>'}));
const fieldSetup=async()=>{
 const models=await read('ir.model',[['model','in',Object.keys(definitions)]],['model']);
 const fs=await read('ir.model.fields',[['model','in',Object.keys(definitions)],['name','=',field]],['model','name','store','readonly','compute','depends']);
 ok(models.length===2,'models');
 const vals_list=[];
 for(const {model,id} of models){
   const [depends,compute]=definitions[model];
   const f=fs.find(x=>x.model===model);
   if(f){ok(f.readonly&&!f.store&&f.compute.trim()===compute&&f.depends===depends,'existing field');continue}
   vals_list.push({model_id:id,name:field,field_description:title,ttype:'char',state:'manual',readonly:true,store:false,copied:false,depends,compute});
 }
 if(vals_list.length)log('display fields',await rpc('ir.model.fields','create',{vals_list}));
}
const verifyNumbers=async()=>{
 const orders=await read('sale.order',codeDomain,orderFields,2000);
 ok(orders.length>0&&orders.every(o=>/^S\d{5,15}$/.test(o.name))&&new Set(orders.map(v=>v.name)).size===orders.length,'invalid order name');
 const byId=new Map(orders.map(o=>[o.id,o.name]));
 const sales=orders.map(o=>o.id);
 const crm=await read('crm.lead',[['x_guo_order_id','in',sales]],[field,'x_guo_order_id'],2000);
 const stock=await read('stock.picking',[['sale_id','in',sales],['picking_type_code','=','outgoing']],[field,'sale_id','origin'],2000);
 const other=await read('stock.picking',[['sale_id','not in',sales]],[field],2000);
 log('match',{orders:orders.length,crm:crm.length,out:stock.length,others:other.length});
 ok(crm.length===orders.filter(o=>o.opportunity_id).length&&crm.every(r=>r[field]===byId.get(r.x_guo_order_id[0])),'check crm');
 ok(stock.length&&stock.every(r=>r[field]===byId.get(r.sale_id[0]))&&other.every(r=>!r[field]),'check deliveries');
}
const applyViews=async()=>{
 const vs=await read('ir.ui.view',[['name','in',patches.map(v=>v.name)]],['name','active','arch_db','inherit_id']);
 const vals_list=[];
 for(const v of patches){
   const found=vs.find(a=>a.name===v.name);
   if(found){ok(found.active&&found.inherit_id[0]===v.inherit_id,'inherited view');continue}
   const arch=(await view(v.model,v.type,v.inherit_id)).arch;
   if([2612,1953,2847].includes(v.inherit_id))for(const hit of arch.matchAll(/<field name="(product_uom_qty|qty_delivered|qty_invoiced|quantity)"/g))log('ancestor'+v.inherit_id,[hit[1],arch.slice(0,hit.index).match(/<(?:list|form|field name="(?:move_ids|order_line)")\b/g)?.slice(-3)]);
   const names=Array.from(v.arch_db.matchAll(/@name='(\w+)'/g),x=>x[1]);
   ok(names.every(n=>arch.includes('name="'+n+'"')),'missing node '+v.inherit_id);
   vals_list.push(v);
 }
 for(const spec of vals_list){
   log('adding',spec.name);
   await rpc('ir.ui.view','create',{vals_list:[spec]});
 }
 for(const v of patches){
   const arch=(await view(v.model,v.type,v.inherit_id)).arch;
   const count=arch.match(/hide_trailing_zeros/g)?.length||0;
   log('verified',[v.inherit_id,count,arch.includes('name="'+field+'"')]);
   if(v.model!=='sale.order')ok(arch.includes('name="'+field+'"'),'missing number');
   if(v.model!=='crm.lead')ok(count>0,'missing format');
 }
}

const delta={"784": ["c87e9dc90542b1ffb521f5898d5b9648c0d9c9b4544dec0a19ea7075bce871e3", "4fc0e7be6a8a620fd96c6dac30a9887cc52e089964470fc15a7deb4e20b916d6", [["    ref = (lead.name or '')[1:21]", "    if lead.x_guo_order_id and lead.x_guo_order_id.opportunity_id==lead and (lead.x_guo_order_id.x_guo_web_ref or '').startswith('GUO-') and lead.name in ('['+lead.x_guo_order_id.name+'] Đặt hàng chờ xác nhận','['+lead.x_guo_order_id.name+'] Đơn hàng GUO'):\n        continue\n    ref = (lead.name or '')[1:21]", 1], ["{'x_guo_order_id':order.id,'x_guo_receiver_id':False}", "{'x_guo_order_id':order.id,'x_guo_receiver_id':False,'name':'['+order.name+'] Đặt hàng chờ xác nhận'}", 1], ["'Khách đã đặt hàng '+ref+", "'Khách đã đặt hàng '+order.name+", 1], ["'GUO • Phân công '+ref,", "'GUO • Phân công '+order.name,", 1]]], "788": ["b567e90ca90e843f2988ac8748fcd600d71d737798bde3f140d835e71402c485", "9a3b33c3eea5d843c221e2f88c7fd49eedc69a53d48d6fd641f052fadc8e34be", [["title='GUO • Duyệt đơn '+ref", "number=o.name if guo and o.name.startswith('S') and o.name[1:].isdigit() else ref\ntitle='GUO • Duyệt đơn '+number", 1], ["('summary','=',title)", "('summary','in',[title,'GUO • Duyệt đơn '+ref])", 1], ["lambda act:act.summary=='GUO • Phân công '+ref", "lambda act:act.summary in ('GUO • Phân công '+ref,'GUO • Phân công '+number)", 1], ["<strong>'+ref+'</strong>", "<strong>'+number+'</strong>", 1], ["'subject':'[GUO] Bạn được phân công đơn '+ref,", "'subject':'[GUO] Bạn được phân công đơn '+number,", 1], ["'title':'GUO · '+ref,", "'title':'GUO · '+number,", 1]]], "785": ["c2a1119b5292faba61a9da78b5d1d3b6ed135a70e7c9fa08acd64c364d31a937", "770e2236448189cd459f83356fc60040c9984fef60ef07979f5a7924d538cc76", [["    if not o.x_guo_mail_id:", "    number=o.name if not wc and o.name.startswith('S') and o.name[1:].isdigit() else ref\n    if not o.x_guo_mail_id:", 1], ["<strong>'+ref+'</strong>", "<strong>'+number+'</strong>", 1], ["'subject':'[GUO] Đã xác nhận đơn '+ref,", "'subject':'[GUO] Đã xác nhận đơn '+number,", 1], ["elif o.opportunity_id.name=='['+ref+'] Đặt hàng chờ xác nhận':", "elif not wc and o.opportunity_id.name in ('['+ref+'] Đặt hàng chờ xác nhận','['+number+'] Đặt hàng chờ xác nhận'):", 1], ["'name':'['+ref+'] Đơn hàng GUO'", "'name':'['+number+'] Đơn hàng GUO'", 1], ["('summary','=','GUO • Duyệt đơn '+ref)", "('summary','in',['GUO • Duyệt đơn '+ref,'GUO • Duyệt đơn '+number])", 2]]]};
const getRules=async()=>read('ir.actions.server',[['id','in',[784,785,788,792,783,786,791]]],['code']);
const updateRules=async()=>{
 const prev=await getRules();
 ok(prev.length===7,'server rules');
 const changes=[];
 for(const id of [785,788,784,792,783]){
  const a=prev.find(r=>r.id===id);
  let body=a.code;
  if(delta[id]){
   const [h,newHash,ops]=delta[id];
   if(hash(body)===newHash)continue;
   ok(hash(body)===h,'base action '+id);
   for(const [old,value,count] of ops){
    ok(body.split(old).length===count+1,'action substitution '+id);
    body=body.replaceAll(old,value);
   }
   ok(hash(body)===newHash,'body '+id);
  }else if(id===792){
   if(body.includes("'Giao hàng '+o.x_guo_web_ref")){
     ok(hash(body)==='2126443af386a6ad7a41226905aacb3c1e8ec3546aec6f1a87efe4183f915578','delivery title action');
     body=body.replaceAll("'Giao hàng '+o.x_guo_web_ref","'Giao hàng '+(o.name if o.x_guo_web_ref.startswith('GUO-') else o.x_guo_web_ref)");
   }
  }else if(id===783&&hash(body)==='5f2f70f4278ee97f78ef46150a2ca6a657a79506b3c2233e3013725df3349524'){
    body=body.replaceAll("('summary','=','GUO • Duyệt đơn '+o.x_guo_web_ref)","('summary','in',['GUO • Duyệt đơn '+o.x_guo_web_ref,'GUO • Duyệt đơn '+o.name])");
  }
  if(body!==a.code)changes.push({id,body});
 }
 for(const {id,body} of changes){
   const [a]=await read('ir.actions.server',[['id','=',id]],['code']);
   ok(hash(a.code)===hash(prev.find(r=>r.id===id).code),'concurrent edit '+id);
   await rpc('ir.actions.server','write',{ids:[id],vals:{code:body}});
   log('applied',id);
 }
 const after=await getRules();
 for(const a of after)ok(hash(a.code)===hash(changes.find(c=>c.id===a.id)?.body||prev.find(r=>r.id===a.id).code),'verify action '+a.id);
 log('rules confirmed',after.length);
}

async function main(){
 await verifyNumbers();
 await applyViews();
 await updateRules();
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
