// Optional private audit. No website route, scheduled build hook or Odoo writes.
// In the project's production environment: node scripts/guo-customers.mjs --check
import {list,get} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {tagId,directoryDomains,memberLabel,guestLabel} from '../lib/customer-directory.ts';

const site='https://edu-uit-crm-guo-ec213.odoo.com';
const prod=process.env.VERCEL_ENV==='production' && process.env.VERCEL==='1'
  && process.env.ODOO_URL?.replace(/\/$/,'')===site && !!process.env.ODOO_CUSTOMER_API_KEY?.trim();
const out=(name,summary)=>console.info('[GUO directory]',name,JSON.stringify(summary));
async function call(model,method,params,retry=true) {
  if(!['search_read','get_view'].includes(method)&&!(method==='create'&&['ir.model.fields','ir.ui.view'].includes(model)))throw Error('Out of scope');
  await pause(310);
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+process.env.ODOO_CUSTOMER_API_KEY.trim()};
  if(process.env.ODOO_DB)headers['X-Odoo-Database']=process.env.ODOO_DB;
  const result=await fetch(site+'/json/2/'+model+'/'+method,{method:'POST',redirect:'error',headers,
    body:JSON.stringify(params),signal:AbortSignal.timeout(48000)});
  if(result.status===429&&retry&&['search_read','fields_get','search_count'].includes(method)){
    await pause(2200);return call(model,method,params,false);
  }
  if(!result.ok){
    const err=await result.json().catch(()=>({})),s=String(err?.message||err?.error?.message||'');
    log({model,method,status:result.status,type:String(err?.name||err?.error?.name||'error').replace(/[^.a-zA-Z0-9_]/g,'').slice(0,75),
      category:['invalid field','validation','unsafe','forbidden','access','permission','opcode','attribute','expected','name error','unknown','depends','not defined','không có quyền','trường','bắt buộc','đã tồn tại','chế độ xem','not allowed','not found','syntax','store','not supported'].filter(w=>s.toLowerCase().includes(w)),
      helper:s.match(/(?:x_guo_vn_[a-z_]+|\b[A-Z_]{4,25}\b)/g)?.slice(0,4)});
    throw Error('unavailable');
  }
  return result.json();
}
const read=(model,domain,fields,limit=4)=>call(model,'search_read',{domain,fields,limit,context:{lang:'vi_VN',active_test:false}});

const log=data=>console.log('[GUO check]',JSON.stringify(data));
const check=ok=>{if(!ok)throw Error('stop')};
const makeKey=(expr,person="True",key="x_guo_vn_order")=>{
 const letters=[' ',...'0123456789','aàảãáạ','ăằẳẵắặ','âầẩẫấậ','b','c','d','đ','eèẻẽéẹ','êềểễếệ','f','g','h','iìỉĩíị','j','k','l','m','n','oòỏõóọ','ôồổỗốộ','ơờởỡớợ','p','q','r','s','t','uùủũúụ','ưừửữứự','v','w','x','yỳỷỹýỵ','z'];
 const alphabet={};letters.forEach((chars,i)=>Array.from(chars).forEach((c,t)=>alphabet[c]=String(i+1).padStart(2,'0')+String(t)))
 return `# GUO: Vietnamese name order; original fields remain intact.
weights = ${JSON.stringify(alphabet)}
marks = {'̀': '1', '̉': '2', '̃': '3', '́': '4', '̣': '5'}
for r in self:
    label = (${expr} or '').strip().lower()
    label = ' '.join(label.split())
    for tail in [' - ', ' – ']:
        chunks = label.rsplit(tail, 1)
        if len(chunks) == 2 and len(chunks[1]) == 8 and chunks[1].isdigit():
            label = chunks[0]
    for raw, composed in [('ă','ă'), ('â','â'), ('ê','ê'), ('ô','ô'), ('ơ','ơ'), ('ư','ư')]:
        label = label.replace(raw, composed)
    parts = [label]
    if label and ${person}:
        parts = [label.split()[-1], label]
    result = ''
    for part in parts:
        primary = ''
        tones = ''
        for c in part[:180]:
            if c in marks and tones:
                tones = tones[:-1] + marks[c]
            else:
                item = weights.get(c, '900')
                primary += item[:2]
                tones += item[2]
        result += primary + '00' + tones + '0'
    r['${key}'] = result if label else '99'`
};
const key='x_guo_vn_order',productKey='x_guo_vn_product';
const nameKey=makeKey('r.name','not r.is_company');
const leadKey=makeKey("r.x_guo_buyer_name or r.contact_name or r.partner_id.name or r.partner_name or r.name","(r.x_guo_buyer_name or r.contact_name or (r.partner_id and not r.partner_id.is_company))");
const itemKey=makeKey('r.name','False',productKey);
let stage='order';
const ctx={lang:'vi_VN',tracking_disable:true,mail_create_nosubscribe:true};
function related(source,field=key){
 return "for r in self:\n    r['"+field+"'] = r."+source+"."+field+" if r."+source+" else '99'";
}
const base=[
  [91,'res.partner',key,'name,is_company',nameKey],
  [3695,'crm.lead',key,'x_guo_buyer_name,contact_name,partner_id.name,partner_id.is_company,partner_name,name',leadKey],
  [2637,'product.template',productKey,'name',itemKey]
];
const linked=[
  [2998,'sale.order',key,'partner_id.'+key,related('partner_id')],
  [3778,'stock.picking',key,'partner_id.'+key,related('partner_id')],
  [4522,'x_guo_customer_care',key,'x_studio_partner_id.'+key,related('x_studio_partner_id')],
  [3769,'stock.quant',productKey,'product_id.product_tmpl_id.'+productKey,related('product_id.product_tmpl_id',productKey)]
];
const plans=[
 ['res.partner',[2850,2853,124],key],
 ['crm.lead',[2848,2380,2388],key],
 ['sale.order',[1947],key],
 ['x_guo_customer_care',[2838,2851],key,'x_studio_date desc, id desc'],
 ['stock.picking',[2609],key],
 ['product.template',[1426],productKey],
 ['product.product',[1382,2638],productKey],
 ['stock.quant',[2579,2574,2573],productKey]
];
async function ensureFields(defs){
  const rows=await read('ir.model.fields',[['model','in',defs.map(d=>d[1])],['name','in',[key,productKey]]],
    ['model','name','depends','compute','ttype','store','readonly'],40);
  const vals_list=[];
  for(const [model_id,model,name,depends,compute] of defs){
    const old=rows.find(r=>r.model===model&&r.name===name);
    if(old){check(old.ttype==='char'&&old.store&&old.readonly&&old.compute===compute&&old.depends===depends);continue}
    vals_list.push({model_id,name,field_description:name===key?'GUO · Thứ tự tên khách':'GUO · Thứ tự tên sản phẩm',
      state:'manual',ttype:'char',depends,compute,store:true,readonly:true});
  }
  if(vals_list.length){
    const ids=await call('ir.model.fields','create',{vals_list,context:ctx});
    check(ids.length===vals_list.length);
  }
  log({sortFields:defs.map(d=>d[1]),created:vals_list.length});
}
async function checkOrder(model,field,domain=[],limit=30){
  const rows=await call(model,'search_read',{domain,fields:['id',field],order:field+' asc, id desc',limit,context:ctx});
  const ok=Array.isArray(rows)&&rows.every((r,i)=>typeof r[field]==='string'&&r[field]!==''&&(!i||r[field]>=rows[i-1][field]));
  log({model,sorted:ok,n:rows.length});
  check(ok);
  return rows;
}
const extensionName=id=>'guo.ec213.name_order.'+id;
async function ensureViews(scope){
  const ids=scope.flatMap(p=>p[1]);
  const parents=await read('ir.ui.view',[['id','in',ids]],['active','model','type'],50);
  const old=await read('ir.ui.view',[['name','in',ids.map(extensionName)]],['name','active','model','inherit_id','arch_db'],50);
  const vals_list=[];
  for(const [model,views,field,tie='id desc'] of scope){
    for(const id of views){
      check(parents.some(p=>p.id===id&&p.active&&p.model===model&&p.type==='list'));
      const name=extensionName(id);
      const prior=old.find(p=>p.name===name);
      const order=field+' asc, '+tie;
      if(prior){check(prior.active&&prior.model===model&&prior.inherit_id[0]===id&&prior.arch_db.includes(order));continue}
      const xml='<data><xpath expr="//list" position="attributes"><attribute name="default_order">'+order+'</attribute></xpath>'+
        '<xpath expr="//list" position="inside"><field name="'+field+'" column_invisible="True" readonly="1"/></xpath></data>';
      vals_list.push({name,model,type:'list',mode:'extension',inherit_id:id,priority:995,arch_db:xml});
    }
  }
  if(vals_list.length){
    const created=await call('ir.ui.view','create',{vals_list,context:ctx});
    check(created.length===vals_list.length);
  }
  log({targetLists:ids,created:vals_list.length});
}
async function inspectView(model,view_id,field){
  const v=await call(model,'get_view',{view_id,view_type:'list',context:ctx});
  const root=String(v.arch).match(/<list\b[^>]*>/)?.[0]||'';
  const ok=root.includes('default_order="'+field+' asc')&&v.arch.includes('name="'+field+'"');
  log({list:view_id,ordered:ok});check(ok);
}
async function run(){
 stage='base fields';
 await ensureFields(base);
 stage='member order';
 const tag=await tagId(call);
 const domain=directoryDomains(tag,5).registered;
 const members=await call('res.partner','search_read',{domain,fields:['name',key],order:key+' asc, id desc',limit:100,context:ctx});
 log({members:members.length,initialized:members.filter(r=>r[key]).length,order:members.map(r=>r.name.split(' ').at(-1)[0]).join('')});
 check(members.length>=2&&members.every(r=>r[key]));
 stage='customer and CRM checks';
 for(const [model,ids,field] of plans.slice(0,2))await checkOrder(model,field);
 stage='contact and CRM lists';
 await ensureViews(plans.slice(0,2));
 stage='related fields';
 await ensureFields(linked);
 for(const [model,ids,field] of plans.slice(2)){
   stage='sort '+model;
   try{await checkOrder(model,field);await ensureViews([[model,ids,field,model==='x_guo_customer_care'?'x_studio_date desc, id desc':'id desc']])}catch{log({review:stage})}
 }
 for(const [model,ids,field] of plans){
   for(const id of ids){try{await inspectView(model,id,field)}catch{log({verifyManually:id})}}
 }
 log({finished:true});
}
if(prod&&process.argv[2]==='--maintenance'&&process.env.VERCEL_GIT_COMMIT_REF==='main'&&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Use Vietnamese given-name order for GUO customer lists and alphabetize the product lists"){
 try{await run()}catch{log({stopped:stage})}
}
