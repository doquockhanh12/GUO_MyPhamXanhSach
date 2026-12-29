import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO order]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Use a dedicated GUO shipping card and verified customer receipt action"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--review-orders';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!((model==='ir.model.fields'&&method==='create'&&params.vals_list.length===1&&specs.includes(params.vals_list[0].name))|| (model==='res.users'&&method==='context_get')|| (model==='ir.actions.server'&&((method==='write'&&params.ids.length===1&&[792,897].includes(params.ids[0])&&Object.keys(params.vals).join()==='code')||(method==='run'&&params.ids[0]===897&&params.context.active_ids.length===0)))||(model==='ir.ui.view'&&method==='create'&&params.vals_list.length===1&&['guo.ec213.receipt.card','guo.ec213.receipt.crm','guo.ec213.receipt.list'].includes(params.vals_list[0].name))))throw Error('scope');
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
const [{code}]=await actions([897]);const api=await rpc('res.users','context_get',{});ok(Number.isSafeInteger(api.uid)&&api.uid>0,'service user');
const compute="for o in self:\n    ref=o.x_guo_web_ref or ''\n    label=False\n    if ref.startswith('GUO-') and len(ref)==20 and all(c in '0123456789ABCDEF' for c in ref[4:]):\n        if o.state=='cancel':\n            label='Đã hủy'\n        elif o.state!='sale':\n            label='Chờ xác nhận' if o.x_guo_dispatched_id else 'Chờ phân công'\n        else:\n            outgoing=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\n            returns=[p for p in o.picking_ids if p.picking_type_code=='incoming' and p.state!='cancel']\n            for pick in outgoing:\n                returns+=[r for r in pick.return_ids if r.state!='cancel']\n            if returns:\n                label='Đã trả hàng' if any(r.state=='done' for r in returns) else 'Đang trả hàng'\n            elif o.x_guo_received_at:\n                label='Khách đã nhận hàng'\n            elif not outgoing or any(p.state!='done' for p in outgoing) or o.delivery_status!='full':\n                label='Đã xuất một phần' if any(p.state=='done' for p in outgoing) else 'Đang chuẩn bị hàng'\n            else:\n                label='Đang giao'\n    o['x_guo_flow']=label\n";
const derived=(model,name,description,depends,compute)=>field(model,name,'char',description,{readonly:true,store:false,depends,compute});
await derived('sale.order','x_guo_flow','Tiến độ giao hàng','state,x_guo_dispatched_id,x_guo_web_ref,delivery_status,x_guo_received_at,picking_ids.state,picking_ids.return_ids.state',compute);log('sale stage',true);
await derived('crm.lead','x_guo_flow','Trạng thái đơn','x_guo_order_id.x_guo_flow,x_guo_status_label',"for r in self:\n    r['x_guo_flow']=(r.x_guo_order_id.x_guo_flow if r.x_guo_order_id else False) or r.x_guo_status_label");log('crm stage',true);
await derived('stock.picking','x_guo_flow','Trạng thái giao hàng','sale_id.x_guo_flow',"for r in self:\n    r['x_guo_flow']=r.sale_id.x_guo_flow if r.sale_id else False");
await derived('stock.picking','x_guo_ship_address','Giao đến','sale_id.x_guo_buyer_name,sale_id.x_guo_ship_to',"for r in self:\n    o=r.sale_id\n    r['x_guo_ship_address']=' · '.join([s for s in [o.x_guo_buyer_name,o.x_guo_ship_to] if s]) if o and (o.x_guo_web_ref or '').startswith('GUO-') else False");log('ship stage',true);
const popup=await upsert('guo.ec213.receipt.card','stock.picking','form',"<form string=\"Giao hàng\" create=\"0\" edit=\"0\" delete=\"0\" duplicate=\"0\">\n <sheet>\n  <field name=\"state\" invisible=\"1\"/>\n  <group>\n   <field name=\"x_guo_delivery_contact\" string=\"Phụ trách\" readonly=\"1\"/>\n   <field name=\"x_guo_flow\" string=\"Trạng thái\" readonly=\"1\"/>\n   <field name=\"x_guo_ship_address\" string=\"Giao đến\" readonly=\"1\"/>\n  </group>\n  <field name=\"move_ids\" nolabel=\"1\" readonly=\"1\">\n    <list create=\"0\" edit=\"0\" delete=\"0\" no_open=\"1\">\n      <field name=\"product_id\" string=\"Sản phẩm\" options=\"{'no_open':True}\"/>\n      <field name=\"product_uom_qty\" string=\"Số lượng\" options=\"{'hide_trailing_zeros':True}\"/>\n    </list>\n  </field>\n </sheet>\n <footer>\n   <button name=\"button_validate\" type=\"object\" string=\"Bàn giao vận chuyển\" class=\"btn-primary\" context=\"{'skip_sms': True}\" invisible=\"state != 'assigned'\" confirm=\"Xác nhận đã bàn giao hàng cho đơn vị vận chuyển và xuất kho? Lá sẽ được cộng khi khách xác nhận nhận hàng nếu không có trả hàng.\"/>\n   <button string=\"Đóng\" special=\"cancel\" class=\"btn-secondary\"/>\n </footer>\n</form>\n");
const pv=(await view('stock.picking','form',popup)).arch;
ok(pv.includes('skip_sms')&&pv.includes('button_validate')&&!pv.includes('chatter'),'popup');log('popup',popup);
const order=await read('sale.order',[['x_guo_web_ref','=like','GUO-%']],['x_guo_flow','state','delivery_status','x_guo_received_at','x_guo_receipt_required','x_guo_care_id'],1000);
log('stages',order.reduce((a,o)=>({...a,[o.x_guo_flow]:(a[o.x_guo_flow]||0)+1}),{}));
ok(order.every(o=>!o.x_guo_receipt_required&&!o.x_guo_received_at),'legacy unchanged');
const ack="# No menu binding. Only the verified account service may record a receipt.\nif env.uid!=SERVICE_UID:\n    raise UserError('Chỉ tiếp nhận từ tài khoản GUO.')\nif records:\n    if len(records)!=1 or env.context.get('active_model')!='sale.order':\n        raise UserError('Chọn một đơn GUO.')\n    o=record\n    buyer=o.partner_id\n    key=(env.context.get('guo_buyer') or '').strip().lower()\n    ref=o.x_guo_web_ref or ''\n    if not key or o.company_id!=env.company or o.name!=env.context.get('guo_number') or ref!=env.context.get('guo_reference') or len(ref)!=20 or not ref.startswith('GUO-') or any(c not in '0123456789ABCDEF' for c in ref[4:]):\n        raise UserError('Đơn không hợp lệ.')\n    if not buyer or not buyer.active or buyer.parent_id or buyer.is_company or buyer.type!='contact' or buyer.id!=env.context.get('guo_partner') or (buyer.email or '').strip().lower()!=key or (o.x_guo_confirm_email or '').strip().lower()!=key or buyer.with_context(active_test=False).user_ids.filtered(lambda u:not u.share):\n        raise UserError('Tài khoản không khớp.')\n    if not o.opportunity_id or o.opportunity_id.x_guo_order_id!=o or o.opportunity_id.partner_id!=buyer or o.state!='sale':\n        raise UserError('Đơn chưa xác nhận.')\n    if not o.x_guo_received_at:\n        if o.x_guo_flow!='Đang giao' or o.delivery_status!='full':\n            raise UserError('Chưa thể xác nhận nhận hàng.')\n        picks=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\n        if not picks or any(p.state!='done' or not p.date_done for p in picks) or any(r.state!='cancel' for p in picks for r in p.return_ids) or any(p.state!='cancel' and p.picking_type_code=='incoming' for p in o.picking_ids):\n            raise UserError('Đơn chưa xuất đủ hoặc đang có trả hàng.')\n        lines=[l for l in o.order_line if not l.display_type and l.product_id!=o.company_id.x_guo_service_id and l.product_uom_qty>0]\n        if not lines or any(l.qty_delivered+0.0001<l.product_uom_qty for l in lines):\n            raise UserError('Đơn chưa xuất đủ hàng.')\n        if o.currency_id.name!='VND':\n            raise UserError('Kiểm tra tiền tệ.')\n        now=datetime.datetime.utcnow()\n        # The row update and ledger write are in the same Odoo transaction.\n        o.write({'x_guo_received_at':now})\n        if o.x_guo_receipt_required and not o.x_guo_care_id:\n            ledger=env['x_guo_customer_care'].with_context(active_test=False,tracking_disable=True,mail_create_nosubscribe=True)\n            eventkey='GUO-EARN-WEB-'+ref[4:]\n            event=ledger.search(['|',('x_name','=',eventkey),'&',('x_studio_sale_order','=',o.id),('x_studio_event_type','=','Earn')])\n            if event and (len(event)!=1 or event.x_studio_partner_id!=buyer or event.x_studio_sale_order!=o or event.x_studio_event_type!='Earn'):\n                raise UserError('Cần đối soát sổ Lá.')\n            if not event:\n                unit=o.company_id.x_guo_leaf_unit\n                if unit<=0:\n                    raise UserError('Kiểm tra quy đổi Lá.')\n                pts=max(0,int(o.amount_total//unit))\n                sku=lines[0].product_id.default_code if len(lines)==1 else False\n                event=ledger.create({'x_name':eventkey,'x_studio_sale_order':o.id,'x_studio_partner_id':buyer.id,'x_studio_event_type':'Earn','x_studio_points':pts,'x_studio_sku':sku,'x_studio_date':(now+datetime.timedelta(hours=7)).date(),'x_studio_status':'Delivered','x_studio_note':o.name+' • Khách đã nhận hàng.'})\n            o.write({'x_guo_care_id':event.id})\naction={'type':'ir.actions.client','tag':'reload'}\n".replace('SERVICE_UID',String(api.uid));
await patchCode(897,hash(inspectCode),ack);
const test=await rpc('ir.actions.server','run',{ids:[897],context:{lang:'vi_VN',active_model:'sale.order',active_ids:[]}});ok(test?.tag==='reload','receipt preflight');log('ready action',true);
const open="if len(records)!=1 or not record.active or not record.x_guo_order_id:\n    raise UserError('Vui lòng chọn một đơn GUO.')\nl=record\no=l.x_guo_order_id\nif not o.x_guo_web_ref or o.opportunity_id!=l or l.partner_id!=o.partner_id or o.company_id!=env.company:\n    raise UserError('Không khớp thông tin đơn website GUO.')\np=o.picking_ids.filtered(lambda x:x.picking_type_code=='outgoing' and x.state!='cancel')\nif o.state!='sale' or not p:\n    raise UserError('Đơn chưa có phiếu giao hàng.')\nopenp=p.filtered(lambda x:x.state!='done') or p\naction={'type':'ir.actions.act_window','name':'Giao hàng '+(o.name if o.x_guo_web_ref.startswith('GUO-') else o.x_guo_web_ref),'res_model':'stock.picking','views':[(False,'form')],'res_id':openp.id,'target':'current'} if len(openp)==1 else {'type':'ir.actions.act_window','name':'Giao hàng '+(o.name if o.x_guo_web_ref.startswith('GUO-') else o.x_guo_web_ref),'res_model':'stock.picking','views':[(False,'list'),(False,'form')],'domain':[('id','in',openp.ids)],'target':'current'}\n\nif o.x_guo_web_ref.startswith('GUO-') and len(openp)==1:\n    action={'type':'ir.actions.act_window','name':'Giao hàng · '+o.name,'res_model':'stock.picking','views':[(GUO_VIEW,'form')],'res_id':openp.id,'context':{'skip_sms':True},'target':'new'}\n".replace('GUO_VIEW',String(popup));
await patchCode(792,'5270035bfc686e187c7092002c6bd9ef7d875b940f1eec93521d6fbebf2006b6',open);
log('crm form',await upsert('guo.ec213.receipt.crm','crm.lead','form',"<data>\n<xpath expr=\"(//field[@name='x_guo_status_label'])[1]\" position=\"replace\"><field name=\"x_guo_flow\" class=\"mb-0\" readonly=\"1\" nolabel=\"1\"/></xpath>\n<xpath expr=\"(//field[@name='x_guo_status_label'])[1]\" position=\"replace\"><field name=\"x_guo_flow\" class=\"mb-0\" readonly=\"1\" nolabel=\"1\"/></xpath>\n<xpath expr=\"//button[@name='792']\" position=\"attributes\"><attribute name=\"string\">Giao hàng</attribute></xpath>\n<xpath expr=\"//h3[field[@name='x_guo_order_no']]\" position=\"after\"><span class=\"guo_crm_receipt\" invisible=\"not x_guo_order_no or 'WC-' in x_guo_order_no\" style=\"display:none\"><style>.o_form_view_container:has(.guo_crm_receipt:not(.o_invisible_modifier)) &gt; .o_control_panel .o_breadcrumb .o_cp_action_menus, .o_form_view_container:has(.guo_crm_receipt:not(.o_invisible_modifier)) &gt; .o_control_panel .o_breadcrumb button[aria-label=\"Menu tác vụ\"] {display:none!important}</style></span></xpath>\n</data>",2379));
log('crm list',await upsert('guo.ec213.receipt.list','crm.lead','list',"<xpath expr=\"//field[@name='x_guo_status_label']\" position=\"replace\"><field name=\"x_guo_flow\" string=\"Trạng thái\" widget=\"badge\" decoration-success=\"x_guo_flow in ('Khách đã nhận hàng','Đã giao đủ')\" decoration-danger=\"x_guo_flow in ('Thiếu email khách','Đang trả hàng','Đã trả hàng','Đã hủy')\" decoration-info=\"x_guo_flow in ('Đang giao','Đang chuẩn bị hàng')\" decoration-warning=\"x_guo_flow in ('Chờ xác nhận','Chờ phân công','Chờ chuyển cho nhân viên')\"/></xpath>",2848));
const f=await view('crm.lead','form',2379);ok(f.arch.includes('name="x_guo_flow"')&&f.arch.includes('name="789"')&&f.arch.includes('name="791"'),'crm controls');
await compare(before);log('unchanged',before.length);
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
