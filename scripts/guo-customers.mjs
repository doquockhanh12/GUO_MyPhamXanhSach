import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Prepare isolated receipt fields and check GUO delivery integration"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='ir.model.fields'&&method==='create'&&params.vals_list.length===1&&specs.includes(params.vals_list[0].name))|| (model==='res.users'&&method==='context_get')|| (model==='ir.actions.server'&&((method==='create'&&params.vals_list.length===1&&params.vals_list[0].code===inspectCode&&params.vals_list[0].name===actName)||(method==='run'&&params.context.active_ids.length===0)))))throw Error('scope');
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
const specs=['x_guo_receipt_required','x_guo_received_at'];
const identity='6468e84a57b75aa120969eabba99742ec8dd85b13bf80fcb9945fdbf5f97a549';
const staff=async()=>{
 const [team]=await read('crm.team',[['id','=',1]],['member_ids','user_id']);
 const agents=await read('res.users',[['id','in',team.member_ids],['active','=',true],['share','=',false]],['email','login']);
 const match=agents.filter(r=>hash((r.login||'').toLowerCase())===identity&&hash((r.email||'').toLowerCase())===identity&&r.id!==team.user_id[0]);
 ok(match.length===1,'staff unavailable');return match[0].id;
};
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
async function main(){
const before=await snapshot();
const custom=await read('ir.model.fields',[['model','in',['crm.lead','stock.picking','sale.order']],['name','=like','x_guo_%']],['model','name','ttype','depends'],200);
for (const m of ['crm.lead','stock.picking','sale.order'])log(m,custom.filter(r=>r.model===m).map(r=>r.name.slice(6)));
const picking=await read('ir.model.fields',[['model','=','stock.picking'],['name','ilike','return']],['name']);
log('returns',picking.map(f=>f.name));
const automation=await read('base.automation',[['id','in',[3,4,5]]],['trigger','trigger_field_ids','action_server_ids','active']);log('trigger',automation);
const acts=await read('ir.actions.server',[['id','in',[784,785,786,788,789,791,792]]],['code','model_name']);
for (const a of acts)log('script',[a.id,hash(a.code),a.id===792||a.id===789?a.code.replace(/[\\w.-]+@[a-zA-Z0-9.-]+/g,'...').slice(0,1500):null]);
for(const [m,id,typ] of [['crm.lead',2379,'form'],['crm.lead',2848,'list']]){
 const a=(await view(m,typ,id)).arch;
 log(typ,a.match(/<(field|button|h3)[^>]+(?:x_guo_|789|791|792)[^>]*>/g)?.filter(s=>/x_guo_(?:status|order|delivery|state|stage|progress|receiver)|789|791|792/.test(s)).map(s=>s.slice(0,340)).slice(-15))
}
const [u]=await read('ir.ui.view',[['id','=',3108]],['arch_db']);log('label',u.arch_db.slice(0,480));
const user=await rpc('res.users','context_get',{});log('user',!!user.uid);
const agent=await staff();log('staff',!!agent);
await field('sale.order',specs[0],'boolean','Chờ khách xác nhận nhận hàng');
await field('sale.order',specs[1],'datetime','Khách đã nhận lúc');log('receipt fields',true);
const [a]=await read('ir.actions.server',[['name','=',actName]],['code']);
const id=a?.id||(await rpc('ir.actions.server','create',{vals_list:[{name:actName,model_id:await modelId('sale.order'),state:'code',code:inspectCode}]}))[0];ok(!a||a.code===inspectCode,'action exists');log('receipt',id);
await compare(before);
const test=await rpc('ir.actions.server','run',{ids:[id],context:{lang:'vi_VN',active_model:'sale.order',active_ids:[]}});log('run',test?.tag==='reload');
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
