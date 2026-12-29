import {createHash} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
const log=(key,data)=>console.log('[GUO cfg]',key,JSON.stringify(data));
const ok=(b,label)=>{if(!b)throw Error(label)};
const hash=v=>createHash('sha256').update(v.trim()).digest('hex');
const ctx={lang:'vi_VN',active_test:false};
const guard=process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.VERCEL_GIT_COMMIT_REF==='main'
  &&process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Add guarded delivery notification and return review cards to GUO"&&process.env.ODOO_URL?.replace(/\/$/,'')===site
  &&process.env.ODOO_CUSTOMER_API_KEY?.trim()&&process.argv[2]==='--check-cfg';
async function rpc(model,method,params,retry=true){
  const readOnly=['search_read','get_view','search_count'].includes(method);
  if(!readOnly&&!(method==='create'&&params.vals_list.length===1&&((model==='ir.actions.server'&&names.includes(params.vals_list[0].name))||(model==='ir.ui.view'&&cards.includes(params.vals_list[0].name)))))throw Error('scope');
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
const model_id=await modelId('sale.order');
const codes=["if len(records)!=1:\n    raise UserError('Chọn một đơn hàng.')\no=record\nref=o.x_guo_web_ref or ''\nif not ref.startswith('GUO-') or len(ref)!=20 or o.state!='sale' or o.company_id!=env.company or not o.opportunity_id or o.opportunity_id.x_guo_order_id!=o:\n    raise UserError('Đơn GUO không hợp lệ.')\nmanager=env.user.has_group('base.group_system') or env.user.has_group('sales_team.group_sale_manager')\nif not manager and (o.x_guo_dispatched_id!=env.user or o.user_id!=env.user or not env.user.has_group('sales_team.group_sale_salesman')):\n    raise UserError('Chỉ quản lý hoặc nhân viên phụ trách được xử lý đơn này.')\npicks=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\nif o.x_guo_received_at or not picks or o.delivery_status!='full' or any(p.state!='done' for p in picks) or any(r.state!='cancel' for p in picks for r in p.return_ids):\n    raise UserError('Đơn đã thay đổi. Hãy tải lại.')\nif o.x_guo_flow!='Đang giao' or o.x_guo_arrived_at or o.x_guo_rma:\n    raise UserError('Đơn không ở bước đang giao.')\no.write({'x_guo_arrived_at':datetime.datetime.utcnow()})\naction={'type':'ir.actions.client','tag':'reload'}\n","if len(records)!=1:\n    raise UserError('Chọn một đơn hàng.')\no=record\nref=o.x_guo_web_ref or ''\nif not ref.startswith('GUO-') or len(ref)!=20 or o.state!='sale' or o.company_id!=env.company or not o.opportunity_id or o.opportunity_id.x_guo_order_id!=o:\n    raise UserError('Đơn GUO không hợp lệ.')\nmanager=env.user.has_group('base.group_system') or env.user.has_group('sales_team.group_sale_manager')\nif not manager and (o.x_guo_dispatched_id!=env.user or o.user_id!=env.user or not env.user.has_group('sales_team.group_sale_salesman')):\n    raise UserError('Chỉ quản lý hoặc nhân viên phụ trách được xử lý đơn này.')\npicks=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\nif o.x_guo_received_at or not picks or o.delivery_status!='full' or any(p.state!='done' for p in picks) or any(r.state!='cancel' for p in picks for r in p.return_ids):\n    raise UserError('Đơn đã thay đổi. Hãy tải lại.')\nif not o.x_guo_arrived_at or o.x_guo_rma!='pending' or o.x_guo_flow!='Chờ duyệt trả hàng':\n    raise UserError('Không có yêu cầu chờ duyệt.')\nwanted={}\nfor row in (o.x_guo_rma_items or '').splitlines():\n    pair=row.split('  ·  ')[0].split('  ×  ')\n    if len(pair)!=2 or not pair[1].isdigit() or not 0<int(pair[1])<=99 or pair[0] in wanted:\n        raise UserError('Kiểm tra lại số lượng trả hàng.')\n    wanted[pair[0]]=int(pair[1])\nif not wanted:\n    raise UserError('Yêu cầu chưa có sản phẩm.')\nfor sku in wanted:\n    valid=[line for line in o.order_line if not line.display_type and line.product_id and line.product_id.default_code==sku and line.product_id.is_storable and line.product_id!=o.company_id.x_guo_service_id]\n    if len(valid)!=1 or min(valid[0].product_uom_qty,valid[0].qty_delivered)<wanted[sku]:\n        raise UserError('Số lượng trả không khớp đơn đã giao.')\no.write({'x_guo_rma':'approved','x_guo_rma_feedback':False})\ncreated=[]\nfor p in picks:\n    amounts={}\n    for m in p.move_ids:\n        sku=m.product_id.default_code\n        if m.state=='done' and wanted.get(sku,0)>0 and m.quantity>0:\n            n=min(wanted[sku],int(m.quantity))\n            if n>0:\n                amounts[m.id]=n\n                wanted[sku]=wanted[sku]-n\n    if amounts:\n        result=p.with_context(skip_sms=True,mail_notify_force_send=False).action_return()\n        back=env['stock.picking'].browse(result['res_id'])\n        if back.return_id!=p or back.state!='draft' or back.picking_type_code!='incoming':\n            raise UserError('Kiểm tra loại phiếu nhập hàng trả.')\n        for m in back.move_ids:\n            qty=amounts.get(m.origin_returned_move_id.id,0)\n            if qty:\n                m.write({'product_uom_qty':qty})\n            elif m.state=='draft' and not m.quantity:\n                m.unlink()\n            else:\n                raise UserError('Cần kiểm tra dòng hàng trả.')\n        if len(back.move_ids)!=len(amounts):\n            raise UserError('Kiểm tra lại phiếu nhập trả hàng.')\n        back.action_confirm()\n        back.action_assign()\n        if back.state in ('done','cancel'):\n            raise UserError('Chưa thể tạo phiếu chờ kiểm nhận.')\n        created.append(back.id)\nif not created or any(q>0 for q in wanted.values()):\n    raise UserError('Không thể đối chiếu đủ hàng trả.')\naction={'type':'ir.actions.client','tag':'reload'}\n","if len(records)!=1:\n    raise UserError('Chọn một đơn hàng.')\no=record\nref=o.x_guo_web_ref or ''\nif not ref.startswith('GUO-') or len(ref)!=20 or o.state!='sale' or o.company_id!=env.company or not o.opportunity_id or o.opportunity_id.x_guo_order_id!=o:\n    raise UserError('Đơn GUO không hợp lệ.')\nmanager=env.user.has_group('base.group_system') or env.user.has_group('sales_team.group_sale_manager')\nif not manager and (o.x_guo_dispatched_id!=env.user or o.user_id!=env.user or not env.user.has_group('sales_team.group_sale_salesman')):\n    raise UserError('Chỉ quản lý hoặc nhân viên phụ trách được xử lý đơn này.')\npicks=[p for p in o.picking_ids if p.picking_type_code=='outgoing' and p.state!='cancel']\nif o.x_guo_received_at or not picks or o.delivery_status!='full' or any(p.state!='done' for p in picks) or any(r.state!='cancel' for p in picks for r in p.return_ids):\n    raise UserError('Đơn đã thay đổi. Hãy tải lại.')\nif not o.x_guo_arrived_at or o.x_guo_rma!='pending' or o.x_guo_flow!='Chờ duyệt trả hàng':\n    raise UserError('Không có yêu cầu chờ duyệt.')\nwhy=(o.x_guo_rma_feedback or '').strip()\nif len(why)<3 or len(why)>300:\n    raise UserError('Nhập lý do từ chối cho khách (3–300 ký tự).')\no.write({'x_guo_rma':'declined','x_guo_rma_feedback':why})\naction={'type':'ir.actions.client','tag':'reload'}\n"];
const ids=[];
for(const [i,name] of names.entries()){
 const [old]=await read('ir.actions.server',[['name','=',name]],['code','model_name']);
 if(old)ok(old.model_name==='sale.order'&&hash(old.code)===hash(codes[i]),'action conflict');
 const id=old?.id||(await rpc('ir.actions.server','create',{vals_list:[{model_id,name,state:'code',code:codes[i]}]}))[0];
 ids.push(id);log('operation',[i,id]);
}
const review="<form string=\"Giao hàng\" create=\"0\" delete=\"0\" duplicate=\"0\">\n <sheet>\n  <field name=\"x_guo_rma\" invisible=\"1\"/>\n  <group>\n   <field name=\"user_id\" string=\"Phụ trách\" readonly=\"1\" options=\"{'no_open':True}\"/>\n   <field name=\"x_guo_flow\" string=\"Trạng thái\" readonly=\"1\"/>\n   <field name=\"x_guo_arrived_at\" string=\"Báo đã giao lúc\" readonly=\"1\" invisible=\"not x_guo_arrived_at\"/>\n   <field name=\"x_guo_received_at\" string=\"Khách nhận lúc\" readonly=\"1\" invisible=\"not x_guo_received_at\"/>\n  </group>\n  <field name=\"order_line\" readonly=\"1\" nolabel=\"1\" invisible=\"x_guo_rma == 'pending'\">\n   <list create=\"0\" edit=\"0\" delete=\"0\" no_open=\"1\">\n    <field name=\"product_id\" string=\"Sản phẩm\" options=\"{'no_open':True}\"/>\n    <field name=\"product_uom_qty\" string=\"Số lượng\" options=\"{'hide_trailing_zeros':True}\"/>\n   </list>\n  </field>\n  <group invisible=\"not x_guo_rma\" string=\"Yêu cầu trả hàng\">\n   <field name=\"x_guo_rma_date\" readonly=\"1\" string=\"Ngày yêu cầu\"/>\n   <field name=\"x_guo_rma_items\" readonly=\"1\" string=\"Sản phẩm và số lượng\"/>\n   <field name=\"x_guo_rma_reason\" readonly=\"1\" string=\"Lý do trả\"/>\n   <field name=\"x_guo_rma_photo1\" readonly=\"1\" widget=\"image\" string=\"Ảnh 1\" invisible=\"not x_guo_rma_photo1\" options=\"{'size':[260,210],'zoom':true}\"/>\n   <field name=\"x_guo_rma_photo2\" readonly=\"1\" widget=\"image\" string=\"Ảnh 2\" invisible=\"not x_guo_rma_photo2\" options=\"{'size':[260,210],'zoom':true}\"/>\n   <field name=\"x_guo_rma_feedback\" string=\"Lý do từ chối\" placeholder=\"Chỉ nhập khi từ chối yêu cầu\" readonly=\"x_guo_rma != 'pending'\" invisible=\"x_guo_rma not in ('pending','declined')\"/>\n  </group>\n </sheet>\n <footer>\n  <button type=\"action\" name=\"ARRIVE\" string=\"Báo đã giao\" class=\"btn-primary\" invisible=\"x_guo_flow != 'Đang giao'\" confirm=\"Mô phỏng đơn vị vận chuyển đã giao hàng. Khách sẽ được chọn nhận hoặc trả hàng.\"/>\n  <button type=\"action\" name=\"APPROVE\" string=\"Duyệt trả hàng\" class=\"btn-primary\" invisible=\"x_guo_rma != 'pending'\" confirm=\"Tạo phiếu trả cho đúng sản phẩm khách chọn? Kho sẽ kiểm nhận trước khi nhập hàng.\"/>\n  <button type=\"action\" name=\"REJECT\" string=\"Từ chối\" class=\"btn-secondary\" invisible=\"x_guo_rma != 'pending'\" confirm=\"Gửi kết quả từ chối kèm lý do trên trang đơn hàng của khách?\"/>\n  <button string=\"Đóng\" special=\"cancel\" class=\"btn-secondary\"/>\n </footer>\n</form>\n".replace('ARRIVE',String(ids[0])).replace('APPROVE',String(ids[1])).replace('REJECT',String(ids[2]));
const reception="<form string=\"Kiểm nhận hàng trả\" create=\"0\" edit=\"0\" delete=\"0\" duplicate=\"0\">\n <sheet><field name=\"state\" invisible=\"1\"/>\n <p>Kiểm tra hàng thực nhận trước khi nhập kho. Nếu hàng sai hoặc thiếu, giữ nguyên phiếu để đối chiếu.</p>\n <field name=\"move_ids\" nolabel=\"1\" readonly=\"1\">\n  <list create=\"0\" edit=\"0\" delete=\"0\" no_open=\"1\">\n   <field name=\"product_id\" string=\"Sản phẩm được duyệt\" options=\"{'no_open':True}\"/>\n   <field name=\"product_uom_qty\" string=\"Số lượng trả\" options=\"{'hide_trailing_zeros':True}\"/>\n  </list>\n </field></sheet>\n <footer>\n  <button type=\"object\" name=\"button_validate\" string=\"Đã kiểm nhận đủ và nhập kho\" class=\"btn-primary\" invisible=\"state != 'assigned'\" context=\"{'skip_sms':True}\" confirm=\"Xác nhận hàng thực nhận khớp với danh sách và nhập lại đúng số lượng này?\"/>\n  <button string=\"Đóng\" special=\"cancel\" class=\"btn-secondary\"/>\n </footer>\n</form>\n";
const reviewId=await upsert(cards[0],'sale.order','form',review);
const inId=await upsert(cards[1],'stock.picking','form',reception);log('cards',[reviewId,inId]);
const first=await view('sale.order','form',reviewId),second=await view('stock.picking','form',inId);
ok(ids.every(id=>first.arch.includes('name="'+id+'"'))&&first.arch.includes('x_guo_rma_photo2')&&second.arch.includes('button_validate'),'card compilation');
const [so]=await read('sale.order',[['x_guo_web_ref','=like','GUO-%'],['delivery_status','=','full'],['state','=','sale']],['x_guo_arrived_at','x_guo_flow','x_guo_received_at','x_guo_rma']);
if(so){const lines=await read('sale.order.line',[['order_id','=',so.id],['display_type','=',false],['product_id.is_storable','=',true],['qty_delivered','>',0]],['product_id','product_uom_qty','qty_delivered'],51);const products=await read('product.product',[['id','in',lines.map(r=>r.product_id[0])]],['name','default_code']);log('returnable lines',[lines.length,products.length,products.every(p=>p.name&&p.default_code),!!so.x_guo_received_at])}
ok(await constant()===base,'unchanged');
}
if(guard){try{await main();log('finished',true)}catch(e){log('stopped',/^[a-zA-Z0-9 ._-]{1,80}$/.test(e.message)?e.message:'review')}}
