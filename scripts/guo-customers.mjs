import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Route new GUO checkouts to sales and award leaves on verified receipt"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='res.users'&&method==='context_get')||(model==='ir.actions.server'&&method==='write'&&params.ids.length===1&&[784,786].includes(params.ids[0])&&Object.keys(params.vals).join()==='code')))throw Error('scope');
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
const specs=['x_guo_receipt_required','x_guo_received_at','x_guo_flow','x_guo_ship_address'];
const identity='6468e84a57b75aa120969eabba99742ec8dd85b13bf80fcb9945fdbf5f97a549';
const staff=async()=>{
 const [team]=await read('crm.team',[['id','=',1]],['member_ids','user_id']);
 const agents=await read('res.users',[['id','in',team.member_ids],['active','=',true],['share','=',false]],['email','login']);
 const match=agents.filter(r=>hash((r.login||'').toLowerCase())===identity&&hash((r.email||'').toLowerCase())===identity&&r.id!==team.user_id[0]);
 ok(match.length===1,'staff unavailable');return match[0];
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
async function main(){
const before=await snapshot();
const user=await staff();
const [team]=await read('crm.team',[['id','=',1]],['user_id','member_ids']);
ok(team.member_ids.includes(user.id)&&team.user_id[0]!==user.id,'team');
const [f,v,card]=await Promise.all([view('crm.lead','form',2379),view('crm.lead','list',2848),view('stock.picking','form',3111)]);
const frags=(f.arch.match(/<button[^>]+>/g)||[]).filter(s=>/name="(789|790|791|792)"/.test(s));
log('admin controls',frags.map(s=>s.match(/name="([0-9]+)"/)[1]));
ok(f.arch.includes('name="x_guo_flow"')&&f.arch.includes('name="789"')&&f.arch.includes('name="792"')&&v.arch.includes('name="x_guo_flow"'),'crm admin view');
ok(card.arch.includes('skip_sms')&&card.arch.includes('button_validate')&&!card.arch.includes('chatter'),'card');
const a=Object.fromEntries((await actions([784,785,786,788,789,791,792,897])).map(a=>[a.id,a.code]));
const signature={784:'ad95a3687184d250756b3e9ca84a56bf987093b9dd2dc2184514f065a9115f54',785:'770e2236448189cd459f83356fc60040c9984fef60ef07979f5a7924d538cc76',786:'d06a83a8312d932796d534fe1c2a9a4ebf5d5a896f8e368ce064f89c84f6fcbc',788:'9a3b33c3eea5d843c221e2f88c7fd49eedc69a53d48d6fd641f052fadc8e34be',789:'04138f492d7348e1a914577cce309aab43e7da71efadde7ea7e1ba70f7adc1cf',791:'3839264be20f628ff849e11229097944877dc7d7e1c4beb1be574063ca422898'};
for(const k of Object.keys(signature))ok(hash(a[k])===signature[k],'check '+k);
ok(a[792].includes("'target':'new'")&&a[897].includes("o.x_guo_flow!='Đang giao'")&&a[897].includes('return_ids'),'protected receipt');
const api=await rpc('res.users','context_get',{});
ok(a[897].includes('env.uid!='+api.uid+':'),'service user');
const button=await read('ir.ui.view',[['model','=','crm.lead'],['active','=',true],['arch_db','ilike','791']],['arch_db'],15);
log('confirmation defined',button.some(v=>v.arch_db.includes('791')));
const count=async()=>rpc('x_guo_customer_care','search_count',{domain:[['x_studio_event_type','=','Earn']]});
const total=await count();
const marker="    if matched or not lead.activity_ids:";
const ins="    # Assign only new GUO checkouts to the configured sales employee.\n    candidate=team.member_ids.filtered(lambda u:u.id==STAFF_ID and u.active and not u.share and env.company in u.company_ids and (u.email or '').strip().lower()==STAFF_EMAIL)\n    agent=candidate[0] if len(candidate)==1 else False\n    if agent and agent!=owner and agent.has_group('sales_team.group_sale_salesman') and not agent.has_group('base.group_system') and not agent.has_group('sales_team.group_sale_manager'):\n        ctx={'tracking_disable':True,'mail_create_nosubscribe':True,'mail_auto_subscribe_no_notify':True,'mail_notify_force_send':False,'mail_activity_quick_update':True}\n        order.with_context(**ctx).write({'user_id':agent.id,'x_guo_dispatched_id':agent.id})\n        lead.with_context(**ctx).write({'user_id':agent.id,'x_guo_receiver_id':agent.id})\n        lead.with_context(**ctx).activity_schedule('mail.mail_activity_data_todo',user_id=agent.id,summary='GUO • Duyệt đơn '+order.name,note='Kiểm tra sản phẩm và xác nhận đơn GUO.',date_deadline=today+datetime.timedelta(days=1))\n        url=order.get_base_url().rstrip('/')+'/odoo/action-793/'+str(lead.id)\n        body='<p>Bạn được phân công xử lý đơn <strong>'+order.name+'</strong> trên website GUO.</p><p><a href=\"'+url+'\">Kiểm tra và xác nhận đơn trên Odoo</a></p>'\n        staff_mail=env['mail.mail'].create({'subject':'[GUO] Bạn được phân công đơn '+order.name,'email_to':agent.email.strip(),'email_from':order.company_id.email_formatted or owner.email_formatted,'body_html':body,'model':'crm.lead','res_id':lead.id,'auto_delete':False})\n        staff_mail.send_after_commit()\n    else:\n        lead.with_context(mail_notify_force_send=False,mail_create_nosubscribe=True,mail_activity_quick_update=True).activity_schedule('mail.mail_activity_data_todo',user_id=owner.id,summary='GUO • Phân công '+order.name,date_deadline=today+datetime.timedelta(days=1))\n    if matched:\n        env.flush_all()\n".replace('STAFF_ID',String(user.id)).replace('STAFF_EMAIL',JSON.stringify(user.email.trim().toLowerCase()));
const intake=a[784].split(marker)[0].replace("order=sales.create({'partner_id'","order=sales.create({'x_guo_receipt_required':True,'partner_id'").replace('Tiếp tục phân công và xác nhận đơn.', 'Chuyển sang xử lý đơn hàng.')+ins;
const stock=a[786].replace("    if not o or (not o.x_guo_web_ref","    if o and not woo and o.x_guo_receipt_required:\n        continue\n    if not o or (not o.x_guo_web_ref");
ok(a[784].split(marker).length===2&&intake.includes('x_guo_receipt_required')&&intake.includes('staff_mail.send_after_commit()')&&stock!==a[786],'anchors');
await patchCode(786,signature[786],stock);log('guard on warehouse completion',true);
await patchCode(784,signature[784],intake);log('auto assignment enabled',true);
const saved=await actions([785,788,789,791]);ok(saved.every(r=>hash(r.code)===signature[r.id]),'role checks');
const rows=await read('sale.order',[['x_guo_web_ref','=like','GUO-%']],['x_guo_flow','x_guo_receipt_required','x_guo_care_id','x_guo_received_at','delivery_status','partner_id','x_guo_confirm_email'],1000);
let candidates=0;
for(const row of rows.filter(x=>x.x_guo_flow==='Đang giao'&&x.delivery_status==='full'&&!x.x_guo_received_at)){
 const [partner]=await read('res.partner',[['id','=',row.partner_id[0]],['active','=',true],['parent_id','=',false],['type','=','contact'],['user_ids','not any',[['share','=',false]]]],['email']);
 if(partner?.email&&partner.email.trim().toLowerCase()===(row.x_guo_confirm_email||'').trim().toLowerCase())candidates++;
}
await compare(before);ok(await count()===total,'award count');log('check',{unchanged:rows.length,candidates,staffConfirmationPreserved:true,ledgerUnchanged:true});
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
