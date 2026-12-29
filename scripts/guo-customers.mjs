import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Prepare GUO after-sales request and voucher display fields"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(model==='ir.model.fields'&&method==='create'&&params.vals_list.length<=8&&params.vals_list.every(f=>legalFields.includes(f.name))))throw Error('scope');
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
const wizard=await read('ir.model',[['model','ilike','return'],['model','ilike','stock']],['model']);log('return models',wizard.map(w=>w.model));
for(const r of wizard.filter(m=>m.model.includes('picking'))){const cols=await read('ir.model.fields',[['model','=',r.model]],['name','required'],100);log(r.model,cols.map(q=>[q.name,q.required]));}
const teams=await cfgTeams();ok(teams.length===2&&teams.every(t=>t.active&&t.member_ids.length>=2&&t.alias_id&&t.user_id),'teams');
const targets=await read('ir.model.fields',[['model','=','crm.team'],['name','ilike','target']],['name']);log('target names',targets.map(r=>r.name));
const menus=await cfgMenus();ok(menus.some(a=>a.parent_id[0]===327&&a.id===331&&a.action.endsWith(',308')),'member menu');
const fields=await read('ir.model.fields',[['model','=','sale.order'],['name','in',specs.map(a=>a[0])]],['name','ttype']);
if(fields.length===0){
 const model_id=await modelId('sale.order');
 const vals_list=specs.map(([name,ttype,field_description])=>({name,model_id,ttype,field_description,state:'manual',copied:false}));
 log('created after-sales fields',(await rpc('ir.model.fields','create',{vals_list})).length)
}else ok(fields.length===specs.length,'check sale fields');
const coFields=await read('ir.model.fields',[['model','=','res.company'],['name','in',tiers.map(threshold)]],['name']);
if(!coFields.length){
 const model_id=await modelId('res.company');
 const vals_list=tiers.map(i=>({name:threshold(i),model_id,ttype:'char',field_description:'Điều kiện mức '+i,state:'manual',copied:false,readonly:true,store:false,depends:'x_guo_leaf_min,x_guo_value_'+i,
 compute:"for c in self:\n    m=int(c.x_guo_leaf_min or 0)\n    v=int(c.x_guo_value_"+i+" or 0)\n    digits=str(max(m,v))\n    result=''\n    while len(digits)>3:\n        result='.'+digits[-3:]+result\n        digits=digits[:-3]\n    c['"+threshold(i)+"']=('Từ ' if m>v else 'Trên ')+digits+result"}));
 log('created display fields',(await rpc('ir.model.fields','create',{vals_list})).length);
}
const [display]=await read('res.company',[['id','=',1]],tiers.map(threshold));log('per tier',display);
const [v]=await read('ir.ui.view',[['id','=',2855]],['arch_db']);log('target form',v.arch_db.slice(0,340));
const deps=await read('ir.filters',[['model_id','in',['crm.lead','sale.order']]],['domain','context'],500);log('literal filters',deps.filter(d=>/Bán hàng|Trang web/.test(d.domain+d.context)).length);
const pick=(await view('stock.picking','form',2612)).arch;log('return wizard',pick.match(/<button[^>]{0,380}Trả hàng[^>]*>/g)?.map(a=>a.slice(0,130)));
ok(await constant()===base,'check business data');
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
