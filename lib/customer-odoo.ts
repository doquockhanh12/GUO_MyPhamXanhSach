import 'server-only';
import {otpLifetimeSeconds} from '@/lib/customer-otp';
import {syncBuyer,tagId} from '@/lib/customer-directory';
import {odooApi,saleNumber} from '@/lib/odoo';
import type {Profile, Purchases, ReturnRequest, ReturnItem} from '@/lib/customer';

// Only fixed server-side requests. Never accept a model, partner id, domain or URL
// from the browser. No portal login or Odoo session is used by the customer.
// Log only fixed operation names, an HTTP status and an allowlisted error class.
// Odoo exception messages and request bodies can contain email addresses and OTPs.
const errorTypes=new Set(['odoo.exceptions.AccessError','odoo.exceptions.AccessDenied',
  'odoo.exceptions.UserError','odoo.exceptions.ValidationError','odoo.exceptions.MissingError',
  'odoo.addons.base.models.ir_mail_server.MailDeliveryException','odoo.exceptions.MailDeliveryException',
  'builtins.ValueError','builtins.TypeError','builtins.AttributeError','builtins.KeyError',
  'builtins.AssertionError','builtins.RuntimeError','smtplib.SMTPException',
  'psycopg2.errors.NotNullViolation','psycopg2.errors.CheckViolation','psycopg2.errors.ForeignKeyViolation',
  'AccessError','AccessDenied','UserError','ValidationError','ValueError','TypeError','AttributeError','KeyError']);
function classifyError(result:any) {
  const names=[result?.name,result?.error?.name,result?.error?.data?.name,result?.data?.name,result?.type];
  if(names.includes('psycopg2.errors.ReadOnlySqlTransaction'))return 'read-only-transaction';
  const reason=names.find(n=>errorTypes.has(n))||'remote-error';
  const message=[result?.message,result?.error?.message,result?.error?.data?.message,result?.data?.message,result?.detail,result?.error]
    .filter(v=>typeof v==='string').join(' ').slice(0,12000);
  const categories:[RegExp,string][]=[
    [/read.only transaction|cannot execute .*in a read.only/i,'read-only-transaction'],
    [/daily limit|quota exceeded|too many emails/i,'mail-quota'],
    [/cannot adapt type|can.t adapt type/i,'invalid-value-type'],
    [/illegal mix|unicode|codec can.t encode|codec can.t decode/i,'encoding'],
    [/unhashable type/i,'unhashable-value'],
    [/invalid field|unknown field|field .* does not exist/i,'invalid-field'],
    [/unexpected keyword argument|missing .*required .*argument|invalid argument/i,'invalid-argument'],
    [/access denied|access error|not authorized|not allowed|permission|quyền truy cập/i,'access-denied'],
    [/not.null|mandatory field|required field|missing required|trường bắt buộc/i,'required-field'],
    [/email.from|sender address|invalid sender|missing sender/i,'sender-invalid'],
    [/smtp|mail.delivery|mail server/i,'mail-delivery'],
    [/unsupported|not implemented|not available|not exposed|unknown method/i,'unsupported-method']
  ];
  return categories.find(([re])=>re.test(message))?.[1]||reason;
}
function failureStage(model:string,method:string,reason:string,status?:number) {
  console.warn('[guo-customer-odoo]',JSON.stringify({model,method,reason,status}));
  return new Error('CRM unavailable');
}
async function call(model:string, method:string, params:object) {
  // An Odoo RPC key may be read-only even if its owner has full model ACLs.
  // Never use catalog credentials for account data or sending mail.
  const key=process.env.ODOO_CUSTOMER_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim();
  if(!key)throw failureStage(model,method,'missing-customer-key');
  const api=odooApi(key);
  if (!api) throw failureStage(model,method,'configuration');
  api.headers.set('User-Agent','GUO-Storefront/1.0');
  let r:Response;
  try{
    r=await fetch(new URL('/json/2/'+model+'/'+method,api.site),{
      method:'POST',headers:api.headers,redirect:'error',cache:'no-store',
      signal:AbortSignal.timeout(9000),body:JSON.stringify(params)
    });
  }catch(e){throw failureStage(model,method,e instanceof Error&&e.name==='TimeoutError'?'timeout':'transport');}
  let result:any;
  try{result=await r.json();}catch{throw failureStage(model,method,'invalid-response',r.status);}
  if(!r.ok||result?.error){
    throw failureStage(model,method,classifyError(result),r.status);
  }
  return result;
}
// This operation does not grant an Odoo login or read history.
export async function linkCustomer(profile:Profile){
  if(!process.env.ODOO_CUSTOMER_API_KEY?.trim())throw Error('Directory not configured');
  const tag=await tagId(call);
  if(!tag)throw Error('Directory not configured');
  return syncBuyer(call,tag,profile);
}
// Dedicated native Odoo template. Keep it unlinked to customer records, with
// no default To/CC partners or attachments. The OTP is generated only here.
const otpTemplate='GUO Website OTP - API only';
export async function sendCustomerCode(email:string, code:string, reset:boolean) {
  const action=reset?'đặt lại mật khẩu':'xác minh email';
  const templates=await read('mail.template',[
    ['name','=',otpTemplate],['model','=','res.company'],['active','=',true]
  ],['id','use_default_to','email_to','email_cc','partner_to','partner_cc','attachment_ids','report_template_ids','auto_delete'],2);
  const t=templates[0];
  if(templates.length!==1||!Number.isSafeInteger(t?.id)||t.use_default_to!==false||t.email_to||t.email_cc||t.partner_to||t.partner_cc||
    !Array.isArray(t.attachment_ids)||t.attachment_ids.length||!Array.isArray(t.report_template_ids)||t.report_template_ids.length||t.auto_delete!==true)
    throw failureStage('mail.template','search_read','unsafe-template-configuration');
  const companies=await read('res.company',[['active','=',true]],['id'],2,'id asc');
  if(companies.length!==1||!Number.isSafeInteger(companies[0]?.id))throw failureStage('res.company','search_read','ambiguous-company');
  // Both create and SMTP submission are handled by Odoo's native template
  // method, in one call. No second transport/replay after an uncertain result.
  const mailId=await call('mail.template','send_mail',{
    ids:[t.id],res_id:companies[0].id,force_send:true,raise_exception:true,
    context:{lang:'vi_VN',tz:'Asia/Ho_Chi_Minh'},
    email_values:{email_to:email,email_cc:false,recipient_ids:[[6,0,[]]],recipient_cc_ids:[[6,0,[]]],
      attachment_ids:[[6,0,[]]],model:false,res_id:false,auto_delete:true,
      subject:'GUO • Mã '+action,
      body_html:'<p>Để '+action+' cho tài khoản mua hàng GUO, hãy nhập mã sau trên trang bạn vừa mở.</p><p style="font-size:26px"><strong>'+code+'</strong></p><p>Mã có hiệu lực '+(otpLifetimeSeconds/60)+' phút kể từ lúc tạo. Nếu yêu cầu gửi lại, hãy dùng mã mới nhất. Không chia sẻ mã này. Nếu bạn không yêu cầu, hãy bỏ qua thư.</p>'}
  });
  if(!Number.isSafeInteger(mailId)||mailId<=0)throw failureStage('mail.template','send_mail','invalid-id');
  // Record only a successful submission. Never log the recipient, code or mail id.
  console.info('[guo-customer-odoo] mail.template/send_mail accepted');
}
type Row=Record<string,unknown>;
async function read(model:string,domain:unknown[],fields:string[],limit:number,order='id desc'):Promise<Row[]> {
  const rows=await call(model,'search_read',{domain,fields,limit,order,context:{active_test:false}});
  if(!Array.isArray(rows))throw new Error('CRM unavailable');
  return rows;
}
const str=(value:unknown)=>typeof value==='string'?value:'';
const digits=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const day=(d:Date)=>d.toISOString().slice(0,10);
function rank(events:Row[]) {
  const now=new Date(Date.now()+7*3600000);
  const last=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()>=5?5:0,1));
  const until=day(last);
  last.setUTCFullYear(last.getUTCFullYear()-3);
  const from=day(last);
  const points=events.filter(r=>str(r.x_studio_date)>=from&&str(r.x_studio_date)<until)
    .reduce((v,r)=>v+digits(r.x_studio_points),0);
  return points>=30?'VIP':points>=15?'Thân thiết':points>=5?'Thành viên':'Chưa xếp hạng';
}
async function verifiedBuyer(profile:Profile){
  if(!profile.verified)throw new Error('Verification required');
  // Exact comparison, not an ilike pattern. Exclude staff, companies, delivery
  // children and inactive contacts, including internal users who are archived.
  const matches=await read('res.partner',[
    ['email_normalized','=',profile.email],['is_company','=',false],['type','=','contact'],
    ['parent_id','=',false],['active','=',true],['user_ids','not any',[['share','=',false]]]
  ],['id','email','name'],3);
  const valid=matches.filter(p=>str(p.email).trim().toLowerCase()===profile.email&&!/ - \d{8}$/.test(str(p.name)));
  if(matches.length===3||valid.length>1)throw new Error('Ambiguous customer');
  if(!valid.length)return;
  const partner=valid[0].id;
  if(typeof partner!=='number'||!Number.isSafeInteger(partner)||partner<=0)throw new Error('Invalid customer');
  return partner;
}
// The storefront chooses neither a contact id nor a server action. Reading does not
// create a plan. An explicit change can repair a missing directory link.
export async function accountPrivacy(profile:Profile,change?:{purpose:'personalize'|'offers';enabled:boolean}){
  if(!profile.verified||!process.env.ODOO_CUSTOMER_API_KEY?.trim())throw Error('Verification required');
  let partner=await verifiedBuyer(profile);
  if(!partner&&change){
    if(await linkCustomer(profile)==='conflict')throw Error('Ambiguous customer');
    partner=await verifiedBuyer(profile);
    if(!partner)throw Error('Customer unavailable');
  }
  if(!partner)return {personalize:false,offers:false};
  const result=await call('ir.actions.server','run',{ids:[916],context:{
    active_model:'res.partner',active_id:partner,active_ids:[partner],guo_buyer:profile.email,
    guo_policy:'GUO-PRIVACY-1',guo_purpose:change?.purpose??'read',
    ...(change?{guo_enabled:change.enabled}:{})
  }});
  const choices=result?.params;
  if(result?.type!=='ir.actions.client'||result.tag!=='guo_privacy_v1'||
    typeof choices?.personalize!=='boolean'||typeof choices?.offers!=='boolean'||
    (change&&choices[change.purpose]!==change.enabled))throw Error('Privacy unavailable');
  return {personalize:choices.personalize as boolean,offers:choices.offers as boolean};
}
const webPurchase=(o:Row)=>/^GUO-[A-F0-9]{16}$/.test(str(o.x_guo_web_ref))&&!!saleNumber(o.name);
function mayReceive(o:Row,profile:Profile){
  return webPurchase(o)&&o.state==='sale'&&o.delivery_status==='full'&&o.x_guo_flow==='Đã giao'&&!!str(o.x_guo_arrived_at)&&
    o.x_guo_received_at===false&&str(o.x_guo_confirm_email).trim().toLowerCase()===profile.email;
}
async function returnProducts(id:number){
  const lines=await read('sale.order.line',[['order_id','=',id],['display_type','=',false],['product_id.is_storable','=',true],['qty_delivered','>',0]],
    ['product_id','product_uom_qty','qty_delivered'],51);
  const ids=lines.map(l=>Array.isArray(l.product_id)?l.product_id[0]:0);
  if(!ids.length||ids.length>50||!ids.every(x=>Number.isSafeInteger(x)&&x>0))return [];
  const products=await read('product.product',[['id','in',ids]],['id','name','default_code'],50);
  const out:ReturnItem[]=[];
  for(const line of lines){
    const p=products.find(r=>r.id===(line.product_id as unknown[])[0]);
    const sku=str(p?.default_code),title=str(p?.name);
    const qty=Math.min(digits(line.product_uom_qty),digits(line.qty_delivered));
    if(!p||!title||!sku||out.some(item=>item.sku===sku)||!Number.isSafeInteger(qty)||qty<1||qty>99)return [];
    out.push({sku,title,qty});
  }
  return out;
}
export async function confirmReceipt(profile:Profile,number:string,request?:ReturnRequest){
  if(!process.env.ODOO_CUSTOMER_API_KEY?.trim()||!saleNumber(number))return false;
  const partner=await verifiedBuyer(profile);
  if(!partner)return false;
  const sales=await read('sale.order',[['partner_id','=',partner],['name','=',number],['x_guo_web_ref','=like','GUO-%']],
    ['id','name','partner_id','x_guo_web_ref','state','delivery_status','x_guo_flow','x_guo_received_at','x_guo_confirm_email','x_guo_arrived_at','x_guo_rma','x_guo_rma_feedback','x_guo_rma_items'],2);
  const o=sales[0];
  if(sales.length!==1||!Array.isArray(o.partner_id)||o.partner_id[0]!==partner||o.name!==number||
     typeof o.id!=='number'||!Number.isSafeInteger(o.id)||o.id<=0||!webPurchase(o)||
     str(o.x_guo_confirm_email).trim().toLowerCase()!==profile.email)return false;
  if(!request&&o.state==='sale'&&o.x_guo_flow==='Khách đã nhận hàng'&&str(o.x_guo_received_at))return true;
  if(!mayReceive(o,profile))return false;
  if(request){
    const allowed=await returnProducts(o.id);
    if(!request.items.length||request.items.some(i=>!allowed.some(a=>a.sku===i.sku&&i.qty>=1&&i.qty<=a.qty)))return false;
  }
  // The fixed server action rechecks ownership, completed shipments and returns,
  // then records the timestamp and the single award in one Odoo transaction.
  const res=await call('ir.actions.server','run',{ids:[897],context:{
    active_model:'sale.order',active_id:o.id,active_ids:[o.id],guo_partner:partner,
    guo_number:number,guo_reference:o.x_guo_web_ref,guo_buyer:profile.email,
    ...(request?{guo_request_return:true,guo_reason:request.reason,guo_items:request.items,guo_photos:request.photos}:{})
  }});
  return res?.type==='ir.actions.client'&&res?.tag==='reload';
}
export async function purchases(profile:Profile):Promise<Purchases>{
  const partner=await verifiedBuyer(profile);
  if(!partner)return {points:0,rank:'Chưa xếp hạng',events:[],orders:[]};
  const [orders,ledger]=await Promise.all([
    read('sale.order',[['partner_id','=',partner],'|',['x_guo_web_ref','=like','GUO-%'],['client_order_ref','=like','WC-%']],
      ['id','name','x_guo_web_ref','client_order_ref','date_order','amount_total','state','delivery_status','x_guo_dispatched_id','x_guo_flow','x_guo_received_at','x_guo_confirm_email','x_guo_arrived_at','x_guo_rma','x_guo_rma_feedback','x_guo_rma_items'],50),
    read('x_guo_customer_care',[['x_studio_partner_id','=',partner],['x_studio_event_type','in',['Earn','Redeem']]],
      ['x_studio_points','x_studio_date','x_studio_event_type','x_studio_coupon','x_studio_status','x_studio_sale_order'],1001,'x_studio_date desc, id desc')
  ]);
  if(ledger.length>1000)throw new Error('Ledger limit');
  // Join only against the verified buyer's own sales. Never send a relational
  // field or its Odoo display name (which may contain staff details) to a client.
  const byId=new Map<number,Purchases['orders'][number]>();
  const delivered=new Set<number>();
  const visible:Purchases['orders']=[];
  for(const o of orders){
    const key=str(o.x_guo_web_ref)||str(o.client_order_ref);
    const ref=/^GUO-[A-F0-9]{16}$/.test(key) ? saleNumber(o.name) : /^WC-\d+$/.test(key) ? key : null;
    if(!ref)continue;
    const phase=webPurchase(o)?str(o.x_guo_flow):'';
    const status=o.state==='cancel'?'Đã hủy':o.state!=='sale'?(o.x_guo_dispatched_id?'Chờ xác nhận':'Đã tiếp nhận'):
      phase==='Khách đã nhận hàng'?'Đã nhận hàng':
      ['Đang giao','Đã giao','Đã trả hàng','Chờ duyệt trả hàng','Đã duyệt trả hàng','Kiểm tra phiếu trả','Đang chuẩn bị hàng','Đã xuất một phần'].includes(phase)?phase:
      o.delivery_status==='full'?'Đã giao đủ':o.delivery_status==='partial'?'Đã giao một phần':'Đã xác nhận';
    const row:Purchases['orders'][number]={ref,status,total:digits(o.amount_total),date:str(o.date_order).replace(' ','T')+'Z'};
    if(mayReceive(o,profile)&&typeof o.id==='number'&&Number.isSafeInteger(o.id)&&o.id>0){
      row.canReceive=true;
      if(o.x_guo_rma==='declined')row.feedback=str(o.x_guo_rma_feedback).slice(0,300);
      try{row.items=await returnProducts(o.id);}catch{row.items=[];}
    }
    if(webPurchase(o)&&['pending','approved'].includes(str(o.x_guo_rma)))row.returnItems=str(o.x_guo_rma_items).slice(0,6500);
    visible.push(row);
    if(typeof o.id==='number'&&Number.isSafeInteger(o.id)&&o.id>0){
      byId.set(o.id,row);
      if(o.state==='sale'&&o.delivery_status==='full')delivered.add(o.id);
    }
  }
  const events:Purchases['events']=[];
  for(const r of ledger){
    const type=str(r.x_studio_event_type),points=digits(r.x_studio_points);
    const link=r.x_studio_sale_order;
    const id=Array.isArray(link)?link[0]:link;
    const order=type==='Earn'&&typeof id==='number'?byId.get(id):undefined;
    // Only a posted award counts. Do not calculate it again from today's rules.
    if(order&&delivered.has(id)&&r.x_studio_status==='Delivered'&&points>=0&&order.earned===undefined){
      order.earned=points;
    }
    if(events.length<50)events.push({type,date:str(r.x_studio_date),points,
      code:type==='Redeem'?str(r.x_studio_coupon):'',status:str(r.x_studio_status),
      ...(order?{orderRef:order.ref,total:order.total}:{})});
  }
  return {points:ledger.reduce((v,r)=>v+digits(r.x_studio_points),0),rank:rank(ledger),orders:visible,events};
}
