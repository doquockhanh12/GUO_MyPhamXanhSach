import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Require delivery notice before receipt or product-level return review"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='res.users'&&method==='context_get')||(model==='ir.actions.server'&&method==='write'&&params.ids.length===1&&[792,897].includes(params.ids[0])&&Object.keys(params.vals).join()==='code')||(model==='ir.model.fields'&&method==='write'&&params.ids.length===1&&params.ids[0]===18791&&Object.keys(params.vals).join()==='depends,compute')||(model==='ir.actions.server'&&method==='run'&&params.ids[0]===897&&params.context.active_ids.length===0)))throw Error('scope');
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
const names=['GUO · Báo đã giao (mô phỏng)','GUO · Duyệt yêu cầu trả hàng','GUO · Từ chối yêu cầu trả hàng'];
const cards=['guo.ec213.delivery.review','guo.ec213.delivery.receive'];
async function main(){
const base=await constant();
const api=await rpc('res.users','context_get',{});ok(Number.isSafeInteger(api.uid)&&api.uid>0,'service user');
const act=Object.fromEntries((await actions([792,897,898,899,900])).map(r=>[r.id,r.code]));
const [stage]=await read('ir.model.fields',[['id','=',18791]],['name','model','compute','depends','store']);
const compute="for o in self:\n    ref=o.x_guo_web_ref or ''\n    label=False\n    if ref.startswith('GUO-') and len(ref)==20 and all(c in '0123456789ABCDEF' for c in ref[4:]):\n        if o.state=='cancel':\n            label='Đã hủy'\n        elif o.state!='sale':\n            label='Chờ xác nhận' if o.x_guo_dispatched_id else 'Chờ phân công'\n        else:\n            outgoing=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\n            returns=[p for p in o.picking_ids if p.picking_type_code=='incoming' and p.state!='cancel']\n            for pick in outgoing:\n                returns+=[r for r in pick.return_ids if r.state!='cancel']\n            if returns:\n                label='Đã trả hàng' if all(r.state=='done' for r in returns) else 'Đã duyệt trả hàng'\n            elif o.x_guo_received_at:\n                label='Khách đã nhận hàng'\n            elif o.x_guo_rma=='pending':\n                label='Chờ duyệt trả hàng'\n            elif o.x_guo_rma=='approved':\n                label='Kiểm tra phiếu trả'\n            elif o.x_guo_arrived_at:\n                label='Đã giao'\n            elif not outgoing or any(p.state!='done' for p in outgoing) or o.delivery_status!='full':\n                label='Đã xuất một phần' if any(p.state=='done' for p in outgoing) else 'Đang chuẩn bị hàng'\n            else:\n                label='Đang giao'\n    o['x_guo_flow']=label\n";
ok(stage.name==='x_guo_flow'&&stage.model==='sale.order'&&!stage.store&&['3a46734ff78522e9caca64ce5de56bb557814c38dd1a5a9afd1bf38689e99bfd',hash(compute)].includes(hash(stage.compute)),'stage check');
ok(act[899].includes('action_return()')&&act[900].includes('declined')&&act[898].includes('x_guo_arrived_at'),'actions');
const ack="# No menu binding. Only the verified account service may record a receipt.\nif env.uid!=SERVICE_UID:\n    raise UserError('Chỉ tiếp nhận từ tài khoản GUO.')\nif records:\n    if len(records)!=1 or env.context.get('active_model')!='sale.order':\n        raise UserError('Chọn một đơn GUO.')\n    o=record\n    buyer=o.partner_id\n    key=(env.context.get('guo_buyer') or '').strip().lower()\n    ref=o.x_guo_web_ref or ''\n    if not key or o.company_id!=env.company or o.name!=env.context.get('guo_number') or ref!=env.context.get('guo_reference') or len(ref)!=20 or not ref.startswith('GUO-') or any(c not in '0123456789ABCDEF' for c in ref[4:]):\n        raise UserError('Đơn không hợp lệ.')\n    if not buyer or not buyer.active or buyer.parent_id or buyer.is_company or buyer.type!='contact' or buyer.id!=env.context.get('guo_partner') or (buyer.email or '').strip().lower()!=key or (o.x_guo_confirm_email or '').strip().lower()!=key or buyer.with_context(active_test=False).user_ids.filtered(lambda u:not u.share):\n        raise UserError('Tài khoản không khớp.')\n    if not o.opportunity_id or o.opportunity_id.x_guo_order_id!=o or o.opportunity_id.partner_id!=buyer or o.state!='sale':\n        raise UserError('Đơn chưa xác nhận.')\n    if env.context.get('guo_request_return') and o.x_guo_received_at:\n        raise UserError('Đơn đã nhận.')\n    if not o.x_guo_received_at:\n        if o.x_guo_flow!='Đã giao' or o.delivery_status!='full':\n            raise UserError('Chưa thể xác nhận nhận hàng.')\n        picks=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\n        if not picks or any(p.state!='done' or not p.date_done for p in picks) or any(r.state!='cancel' for p in picks for r in p.return_ids) or any(p.state!='cancel' and p.picking_type_code=='incoming' for p in o.picking_ids):\n            raise UserError('Đơn chưa xuất đủ hoặc đang có trả hàng.')\n        lines=[l for l in o.order_line if not l.display_type and l.product_id!=o.company_id.x_guo_service_id and l.product_uom_qty>0]\n        if not lines or any(l.qty_delivered+0.0001<l.product_uom_qty for l in lines):\n            raise UserError('Đơn chưa xuất đủ hàng.')\n        if o.currency_id.name!='VND':\n            raise UserError('Kiểm tra tiền tệ.')\n        now=datetime.datetime.utcnow()\n        if not o.x_guo_arrived_at or o.x_guo_rma in ('pending','approved'):\n            raise UserError('Cần báo giao hàng và xử lý xong yêu cầu trả hàng trước.')\n        if env.context.get('guo_request_return'):\n            reason=(env.context.get('guo_reason') or '').strip()\n            items=env.context.get('guo_items') or []\n            photos=env.context.get('guo_photos') or []\n            if not reason or len(reason)>400 or not items or len(items)>50 or len(photos)>2:\n                raise UserError('Kiểm tra sản phẩm, lý do và ảnh trả hàng.')\n            for photo in photos:\n                if not photo.startswith('/9j/') or len(photo)>450000:\n                    raise UserError('Ảnh đính kèm không hợp lệ.')\n            keys=[]\n            rows=[]\n            for item in items:\n                code=item.get('sku')\n                n=item.get('qty')\n                subset=[line for line in lines if line.product_id.default_code==code and line.product_id.is_storable]\n                if not code or code in keys or len(subset)!=1 or not n or n!=int(n) or n<1 or n>subset[0].product_uom_qty or n>subset[0].qty_delivered:\n                    raise UserError('Sản phẩm hoặc số lượng trả vượt đơn đã giao.')\n                keys.append(code)\n                rows.append(code+'  ×  '+str(int(n))+'  ·  '+subset[0].product_id.name.replace('\\n',' '))\n            o.write({'x_guo_rma':'pending','x_guo_rma_date':now,'x_guo_rma_items':'\\n'.join(rows),'x_guo_rma_reason':reason,'x_guo_rma_feedback':False,'x_guo_rma_photo1':photos[0] if photos else False,'x_guo_rma_photo2':photos[1] if len(photos)>1 else False})\n        else:\n            # The row update and ledger write are in the same Odoo transaction.\n            o.write({'x_guo_received_at':now})\n            if o.x_guo_receipt_required and not o.x_guo_care_id:\n                ledger=env['x_guo_customer_care'].with_context(active_test=False,tracking_disable=True,mail_create_nosubscribe=True)\n                eventkey='GUO-EARN-WEB-'+ref[4:]\n                event=ledger.search(['|',('x_name','=',eventkey),'&',('x_studio_sale_order','=',o.id),('x_studio_event_type','=','Earn')])\n                if event and (len(event)!=1 or event.x_studio_partner_id!=buyer or event.x_studio_sale_order!=o or event.x_studio_event_type!='Earn'):\n                    raise UserError('Cần đối soát sổ Lá.')\n                if not event:\n                    unit=o.company_id.x_guo_leaf_unit\n                    if unit<=0:\n                        raise UserError('Kiểm tra quy đổi Lá.')\n                    pts=max(0,int(o.amount_total//unit))\n                    sku=lines[0].product_id.default_code if len(lines)==1 else False\n                    event=ledger.create({'x_name':eventkey,'x_studio_sale_order':o.id,'x_studio_partner_id':buyer.id,'x_studio_event_type':'Earn','x_studio_points':pts,'x_studio_sku':sku,'x_studio_date':(now+datetime.timedelta(hours=7)).date(),'x_studio_status':'Delivered','x_studio_note':o.name+' • Khách đã nhận hàng.'})\n                o.write({'x_guo_care_id':event.id})\naction={'type':'ir.actions.client','tag':'reload'}\n".replace('SERVICE_UID',String(api.uid));
const open="if len(records)!=1 or not record.active or not record.x_guo_order_id:\n    raise UserError('Vui lòng chọn một đơn GUO.')\nl=record\no=l.x_guo_order_id\nif not o.x_guo_web_ref or o.opportunity_id!=l or l.partner_id!=o.partner_id or o.company_id!=env.company:\n    raise UserError('Không khớp thông tin đơn website GUO.')\np=o.picking_ids.filtered(lambda x:x.picking_type_code=='outgoing' and x.state!='cancel')\nif o.state!='sale' or not p:\n    raise UserError('Đơn chưa có phiếu giao hàng.')\nopenp=p.filtered(lambda x:x.state!='done') or p\naction={'type':'ir.actions.act_window','name':'Giao hàng '+(o.name if o.x_guo_web_ref.startswith('GUO-') else o.x_guo_web_ref),'res_model':'stock.picking','views':[(False,'form')],'res_id':openp.id,'target':'current'} if len(openp)==1 else {'type':'ir.actions.act_window','name':'Giao hàng '+(o.name if o.x_guo_web_ref.startswith('GUO-') else o.x_guo_web_ref),'res_model':'stock.picking','views':[(False,'list'),(False,'form')],'domain':[('id','in',openp.ids)],'target':'current'}\n\nif o.x_guo_web_ref.startswith('GUO-') and len(openp)==1:\n    action={'type':'ir.actions.act_window','name':'Giao hàng · '+o.name,'res_model':'stock.picking','views':[(GUO_VIEW,'form')],'res_id':openp.id,'context':{'skip_sms':True},'target':'new'}\nif o.x_guo_web_ref.startswith('GUO-') and not p.filtered(lambda t:t.state!='done'):\n    pending=p.mapped('return_ids').filtered(lambda r:r.state not in ('done','cancel') and r.picking_type_code=='incoming')\n    if pending and o.x_guo_rma=='approved':\n        action={'type':'ir.actions.act_window','name':'Kiểm nhận hàng trả · '+o.name,'res_model':'stock.picking','views':[(RETURN_VIEW,'form')],'res_id':pending[0].id,'target':'new','context':{'skip_sms':True}}\n    else:\n        action={'type':'ir.actions.act_window','name':'Giao hàng · '+o.name,'res_model':'sale.order','views':[(STATUS_VIEW,'form')],'res_id':o.id,'target':'new'}\n".replace('GUO_VIEW','3111').replace('RETURN_VIEW','3118').replace('STATUS_VIEW','3117');
await patchCode(897,'79a0209a57d3431ede8bf1a4033ffcde712770795789693623da02d524724e8c',ack);log('buyer checks',true);
await patchCode(792,'032fbb865caa48f50480cc6414034ad6d50fe2fdf78f0f9f47b8f09b9f74e3cd',open);log('card routing',true);
if(hash(stage.compute)!==hash(compute))await write('ir.model.fields',18791,{depends:stage.depends+',x_guo_arrived_at,x_guo_rma',compute});log('stages updated',true);
const [verify]=await read('ir.model.fields',[['id','=',18791]],['compute','depends']);ok(hash(verify.compute)===hash(compute),'readback');
const counts=await read('sale.order',[['x_guo_web_ref','=like','GUO-%']],['x_guo_flow','x_guo_received_at','x_guo_rma','x_guo_arrived_at','x_guo_receipt_required']);
log('protected legacy',counts.map(o=>[o.x_guo_flow,!!o.x_guo_rma,!!o.x_guo_received_at]));
const preflight=await rpc('ir.actions.server','run',{ids:[897],context:{lang:'vi_VN',active_model:'sale.order',active_ids:[]}});ok(preflight?.tag==='reload','receipt preflight');
const review=await view('sale.order','form',3117);ok(review.arch.includes('x_guo_rma_photo1')&&review.arch.includes('name="898"'),'receipt form');
ok(await constant()===base,'business data unchanged');log('business data unchanged',true);
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
