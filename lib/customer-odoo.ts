import 'server-only';
import {odooApi} from '@/lib/odoo';
import type {Profile, Purchases} from '@/lib/customer';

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
// Only identify standard exception types and known Odoo source locations.
// Never copy a traceback, exception text, source line or input to the log.
function odooLocation(result:any) {
  const error=result?.error?.data??result?.data??result;
  const name=typeof error?.name==='string'?error.name:'';
  const type=/^(?:builtins|odoo(?:\.[a-z_]+){1,6}|psycopg2(?:\.errors)?|smtplib|werkzeug\.exceptions)\.([A-Z][a-zA-Z]{2,55})$/.exec(name)?.[1];
  const trace:string=typeof error?.debug==='string'?error.debug.slice(-16000):'';
  const locations=Array.from(trace.matchAll(/\/(mail_mail|mail_template|mail_message|mail_thread|ir_mail_server|ir_http|models|fields|api|json2|dispatcher|sql_db|http|ir_actions|res_users|base_automation|ir_model|ir_qweb|mail_render_mixin)\.py", line (\d{1,5}), in /g),
    match=>match[1]+':'+match[2]).slice(-5);
  return {type,locations};
}
function classifyError(result:any) {
  const names=[result?.name,result?.error?.name,result?.error?.data?.name,result?.data?.name,result?.type];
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
function failureStage(model:string,method:string,reason:string,status?:number,location?:ReturnType<typeof odooLocation>) {
  console.warn('[guo-customer-odoo]',JSON.stringify({model,method,reason,status,...location}));
  return new Error('CRM unavailable');
}
async function call(model:string, method:string, params:object) {
  const api=odooApi(process.env.ODOO_CUSTOMER_API_KEY?.trim() || process.env.ODOO_API_KEY?.trim() || process.env.ODOO_PRICES_API_KEY?.trim());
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
    throw failureStage(model,method,classifyError(result),r.status,odooLocation(result));
  }
  return result;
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
      body_html:'<p>Để '+action+' cho tài khoản mua hàng GUO, hãy nhập mã sau trên trang bạn vừa mở.</p><p style="font-size:26px"><strong>'+code+'</strong></p><p>Mã có hiệu lực 10 phút. Không chia sẻ mã này. Nếu bạn không yêu cầu, hãy bỏ qua thư.</p>'}
  });
  if(!Number.isSafeInteger(mailId)||mailId<=0)throw failureStage('mail.template','send_mail','invalid-id');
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
export async function purchases(profile:Profile):Promise<Purchases>{
  if(!profile.verified)throw new Error('Verification required');
  const empty={points:0,rank:'Chưa xếp hạng',events:[],orders:[]};
  // Exact comparison, not an ilike pattern. Exclude staff, companies, delivery
  // children and inactive contacts, including internal users who are archived.
  const matches=await read('res.partner',[
    ['email_normalized','=',profile.email],['is_company','=',false],['type','=','contact'],
    ['parent_id','=',false],['active','=',true],['user_ids','not any',[['share','=',false]]]
  ],['id','email','name'],3);
  const valid=matches.filter(p=>str(p.email).trim().toLowerCase()===profile.email&&!/ - \d{8}$/.test(str(p.name)));
  if(matches.length===3||valid.length>1)throw new Error('Ambiguous customer');
  if(!valid.length)return empty;
  const partner=valid[0].id;
  if(!Number.isSafeInteger(partner))throw new Error('Invalid customer');
  const [orders,ledger]=await Promise.all([
    read('sale.order',[['partner_id','=',partner],'|',['x_guo_web_ref','=like','GUO-%'],['client_order_ref','=like','WC-%']],
      ['x_guo_web_ref','client_order_ref','date_order','amount_total','state','delivery_status','x_guo_dispatched_id'],50),
    read('x_guo_customer_care',[['x_studio_partner_id','=',partner],['x_studio_event_type','in',['Earn','Redeem']]],
      ['x_studio_points','x_studio_date','x_studio_event_type','x_studio_coupon','x_studio_status'],1001,'x_studio_date desc, id desc')
  ]);
  if(ledger.length>1000)throw new Error('Ledger limit');
  return {
    points:ledger.reduce((v,r)=>v+digits(r.x_studio_points),0),rank:rank(ledger),
    orders:orders.flatMap(o=>{
      const ref=str(o.x_guo_web_ref)||str(o.client_order_ref);
      if(!/^(GUO-[A-F0-9]{16}|WC-\d+)$/.test(ref))return [];
      const status=o.state==='cancel'?'Đã hủy':o.state!=='sale'?(o.x_guo_dispatched_id?'Chờ xác nhận':'Đã tiếp nhận'):
        o.delivery_status==='full'?'Đã giao đủ':o.delivery_status==='partial'?'Đã giao một phần':'Đã xác nhận';
      return [{ref,status,total:digits(o.amount_total),date:str(o.date_order).replace(' ','T')+'Z'}];
    }),
    events:ledger.slice(0,50).map(r=>({type:str(r.x_studio_event_type),date:str(r.x_studio_date),points:digits(r.x_studio_points),
      code:r.x_studio_event_type==='Redeem'?str(r.x_studio_coupon):'',status:str(r.x_studio_status)}))
  };
}
