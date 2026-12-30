import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {otpCountdown} from '../lib/customer-otp.ts';

// Only in-memory fixtures. No credentials, customer data, Blob calls or mail.
const mock = `
export class BlobPreconditionFailedError extends Error {}
export const store=new Map();
let version=0;
export async function get(k,options){
  if(options.access!=='private'||options.useCache!==false)throw Error('non-private read');
  const found=store.get(k);
  return found?{statusCode:200,stream:found.value,blob:{etag:found.etag}}:null;
}
export async function put(k,value,opts){
  if(opts.access!=='private'||opts.addRandomSuffix!==false)throw Error('invalid write');
  const old=store.get(k);
  if(old&&(!opts.allowOverwrite||old.etag!==opts.ifMatch))throw new BlobPreconditionFailedError();
  store.set(k,{value,etag:String(++version)});
}`;
const hooks=registerHooks({
  resolve(name,c,next){
    if(name==='next/server')return {url:'data:text/javascript,export function after(f){globalThis.queueForTest(f)}',shortCircuit:true};
    if(name==='server-only')return {url:'data:text/javascript,export default {}',shortCircuit:true};
    if(name==='@vercel/blob')return {url:'data:text/javascript,'+encodeURIComponent(mock),shortCircuit:true};
    if(name.startsWith('@/lib/'))return next(new URL('../'+name.slice(2)+'.ts',import.meta.url).href,c);
    return next(name,c);
  }
});
process.env.VERCEL_ENV='preview';
process.env.ODOO_URL='https://crm.example.test';
process.env.ODOO_CUSTOMER_API_KEY='test-only';
process.env.ODOO_PRICES_API_KEY='catalog-read-only';
delete process.env.ODOO_API_KEY;
const {store}=await import('@vercel/blob');
const {GET,POST}=await import('../app/api/customer/route.ts');
const {load,save,Conflict}=await import('../lib/customer-store.ts');
const {sendCustomerCode,purchases}=await import('../lib/customer-odoo.ts');
hooks.deregister();
const origin='https://guo.example.test', api=origin+'/api/customer';
const email='same.admin@example.test', password='test-only-unique-password', admin='session_id=mock-odoo-admin';
const user={name:'Khách GUO',password,email};
const cookie=(r,kind='customer')=>r.headers.getSetCookie().find(s=>s.startsWith('__Host-guo_'+kind+'='))?.split(';')[0];
const request=(action,body={},cookies=admin,source=origin)=>POST(new Request(api,{method:'POST',headers:{origin:source,cookie:cookies,'content-type':'application/json'},body:JSON.stringify({action,...body})}));
const read=(cookies=admin,history=false)=>GET(new Request(api+(history?'?view=history':''),{headers:{cookie:cookies}}));
const calls=[];
let privacyFixture;
let code,contacts=[],createFailure=false,unsafeTemplate=false,flowFixture;
globalThis.fetch=async (url,opts)=>{
  assert.equal(url.origin,'https://crm.example.test');
  assert.equal(opts.headers.get('authorization'),'Bearer test-only');
  const data=JSON.parse(opts.body);
  const path=url.pathname.slice('/json/2/'.length);
  calls.push({path,data});
  if(path==='mail.template/search_read'){
    assert.deepEqual(data.domain,[['name','=','GUO Website OTP - API only'],['model','=','res.company'],['active','=',true]]);
    return Response.json([{id:50,use_default_to:unsafeTemplate,email_to:false,email_cc:false,partner_to:false,partner_cc:false,attachment_ids:[],report_template_ids:[],auto_delete:true}]);
  }
  if(path==='res.company/search_read')return Response.json([{id:1}]);
  if(path==='mail.template/send_mail'){
    assert.deepEqual(data.context,{lang:'vi_VN',tz:'Asia/Ho_Chi_Minh'});
    assert.deepEqual(data.ids,[50]);assert.equal(data.res_id,1);assert.equal(data.force_send,true);assert.equal(data.raise_exception,true);
    const v=data.email_values;
    assert.match(v.body_html,/Mã có hiệu lực 2 phút/);
    assert.equal(v.email_to,email);assert.equal(v.email_cc,false);assert.equal(v.auto_delete,true);
    assert.deepEqual(v.recipient_ids,[[6,0,[]]]);assert.deepEqual(v.recipient_cc_ids,[[6,0,[]]]);assert.deepEqual(v.attachment_ids,[[6,0,[]]]);
    assert.equal(v.model,false);assert.equal(v.res_id,false);
    code=v.body_html.match(/<strong>(\d{8})<\/strong>/)[1];
    if(createFailure==='readonly')return Response.json({name:'psycopg2.errors.ReadOnlySqlTransaction',
      message:'SQL '+email+' '+code,debug:'private trace'},{status:500});
    if(createFailure)return Response.json({name:'odoo.exceptions.AccessError',message:'Access denied for '+email+' '+code,
      debug:'File "/private/'+email+'/mail_mail.py", line 123, in create\n'+code+' test-only',arguments:[email,code]},{status:500});
    return Response.json(111);
  }
  if(path==='res.partner/search_read'){
    assert.deepEqual(data.domain[0],['email_normalized','=',email]);
    assert.deepEqual(data.domain.at(-1),['user_ids','not any',[['share','=',false]]]);
    return Response.json(contacts);
  }
  if(path==='ir.actions.server/run'&&data.ids[0]===916){
    assert.deepEqual(data.ids,[916]);
    const {guo_purpose,guo_enabled,...ctx}=data.context;
    assert.deepEqual(ctx,{active_model:'res.partner',active_id:88,active_ids:[88],guo_buyer:email,guo_policy:'GUO-PRIVACY-1'});
    if(!privacyFixture)return Response.json({type:'ir.actions.client',tag:'reload'});
    if(guo_purpose!=='read')privacyFixture[guo_purpose]=guo_enabled;
    else assert.equal(guo_enabled,undefined);
    return Response.json({type:'ir.actions.client',tag:'guo_privacy_v1',params:{...privacyFixture,internal:'must not leak'}});
  }
  if(path==='sale.order/search_read'){
    assert.deepEqual(data.domain[0],['partner_id','=',88]);
    if(flowFixture){
      assert.ok(data.fields.includes('id'));
      return Response.json(flowFixture.orders);
    }
    return Response.json([{name:'S00021',x_guo_web_ref:'GUO-A010203040506070',amount_total:300000,state:'draft',x_guo_dispatched_id:[10,'staff']},
      {client_order_ref:'WC-123',state:'sale',delivery_status:'full'},{client_order_ref:'other'}]);
  }
  if(path==='sale.order.line/search_read'&&flowFixture){
    assert.equal(data.domain[0][2],flowFixture.orders[0].id);
    return Response.json([{product_id:[80,'A'],product_uom_qty:2,qty_delivered:2},{product_id:[90,'B'],product_uom_qty:1,qty_delivered:1}])
  }
  if(path==='product.product/search_read'&&flowFixture)return Response.json([{id:80,default_code:'A',name:'A'},{id:90,default_code:'B',name:'B'}]);
  if(path==='ir.actions.server/run'&&flowFixture?.rma){
    assert.deepEqual(data.ids,[897]);
    assert.equal(data.context.guo_request_return,true);
    assert.equal(data.context.guo_buyer,email);
    assert.deepEqual(data.context.guo_items,[{sku:'A',qty:1}]);
    flowFixture.orders[0].x_guo_flow='Chờ duyệt trả hàng';
    return Response.json({type:'ir.actions.client',tag:'reload'});
  }
  if(path==='ir.actions.server/run'&&flowFixture?.ack){
    assert.deepEqual(data.ids,[897]);
    const [o]=flowFixture.orders;
    assert.deepEqual(data.context,{active_model:'sale.order',active_id:o.id,active_ids:[o.id],guo_partner:88,
      guo_buyer:email,guo_number:o.name,guo_reference:o.x_guo_web_ref});
    o.x_guo_received_at='2026-12-30 01:55:00';
    o.x_guo_flow='Khách đã nhận hàng';
    return Response.json({type:'ir.actions.client',tag:'reload'});
  }
  if(path==='x_guo_customer_care/search_read'){
    assert.deepEqual(data.domain[0],['x_studio_partner_id','=',88]);
    if(flowFixture){
      assert.ok(data.fields.includes('x_studio_sale_order'));
      return Response.json(flowFixture.events);
    }
    return Response.json([{x_studio_points:12,x_studio_event_type:'Earn'},{x_studio_points:-5,x_studio_event_type:'Redeem',x_studio_coupon:'DEMO'}]);
  }
  throw Error('Unexpected request');
};
test('Account links on desktop and mobile stay on GUO',()=>{
  const source=readFileSync(new URL('../components/ShopHeader.tsx',import.meta.url),'utf8');
  assert.equal(source.match(/href="\/tai-khoan"/g).length,2);
  assert.doesNotMatch(source,/\/web\/(login|signup)|\/my\/home|portalOrigin/);
});
test('An Odoo session grants no GUO access. Unverified users cannot access CRM',async()=>{
  assert.deepEqual(await (await read()).json(),{profile:null});
  assert.equal((await read(admin,true)).status,401);
  assert.equal((await request('edit',user)).status,401);
  assert.equal((await request('register',user,admin,'https://elsewhere.example')).status,403);
  assert.equal((await request('register',{...user,email:'not-an-email'})).status,400);
  assert.equal((await request('register',{...user,password:'short'})).status,400);
  assert.equal((await request('verify-send',{email})).status,401);
  assert.equal(calls.length,0);
});
let session,verified;
test('Standalone registration, session and profile only contain public fields',async()=>{
  const r=await request('register',{...user,email:email.toUpperCase(),verified:true});
  assert.equal(r.status,200);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; Path=\/; SameSite=Lax/);
  assert.doesNotMatch(r.headers.get('set-cookie'),/session_id/);
  session=cookie(r);
  assert.deepEqual((await r.json()).profile,{name:user.name,email,phone:'',address:'',verified:false});
  assert.equal((await request('register',user)).status,409);
  assert.equal((await read(admin+'; '+session,true)).status,403);
  assert.equal((await request('receive',{ref:'S00044'},session)).status,403);
  assert.equal((await request('privacy',{},session)).status,403);
  assert.equal((await request('privacy-set',{purpose:'offers',enabled:true},session)).status,403);
  const edit=await request('edit',{name:'Tên người mua',phone:'0901234567',address:'Đường thử nghiệm',email:'other@example.test',verified:true},session);
  assert.equal(edit.status,200);
  const profile=(await (await read(session)).json()).profile;
  assert.equal(profile.email,email);
  assert.equal(profile.name,'Tên người mua');
  assert.equal(profile.verified,false);
  assert.equal((await request('edit',{name:'AA',phone:'12'},session)).status,400);
  assert.equal(calls.length,0);
  assert.equal([...store.values()].some(x=>x.value.includes(password)||x.value.includes(session.split('.')[1])),false);
});
test('Logout only clears GUO cookies. Password login restores saved profile',async()=>{
  const out=await request('logout',{},admin+'; '+session);
  assert.doesNotMatch(out.headers.get('set-cookie'),/session_id/);
  assert.equal((await (await read(session)).json()).profile,null);
  assert.equal((await request('login',{email,password:'wrong-password'})).status,401);
  const r=await request('login',user);
  session=cookie(r);
  assert.equal((await r.json()).profile.phone,'0901234567');
  assert.equal(calls.length,0);
});
test('Inbox proof is bound to the browser, purpose and session and cannot be replayed',async()=>{
  assert.equal((await request('verify-send',{email:'other@example.test'},session)).status,401);
  const r=await request('verify-send',{email},session);
  assert.equal(r.status,200);
  assert.match(r.headers.get('set-cookie'),/Max-Age=120/);
  const proof=cookie(r,'proof');
  const cookies=session+'; '+proof;
  assert.equal((await request('verify',{email,code},session)).status,400);
  assert.equal((await request('verify',{email,code:'00000000'},cookies)).status,400);
  assert.equal((await request('reset',{email,code,password},cookies)).status,403);
  const result=await request('verify',{email,code},cookies);
  verified=cookie(result);
  assert.equal((await result.json()).profile.verified,true);
  assert.equal((await read(session,true)).status,401);
  assert.equal((await request('verify',{email,code},verified+'; '+proof)).status,400);
});
test('Private choices are independent, verified, strictly typed and never inferred from GA',async()=>{
  const send=(body,who=verified)=>request('privacy-set',body,who);
  const get=()=>request('privacy',{},verified);
  const change={purpose:'offers',enabled:true};
  const count=calls.length;
  assert.equal((await send(change,admin)).status,401);
  assert.equal((await request('privacy-set',change,verified,'https://wrong.example')).status,403);
  for(const invalid of [{...change,email},{...change,partner_id:88},{...change,enabled:'true'},
    {...change,purpose:'analytics'},{purpose:'personalize'}, {...change,ids:[916]}])
    assert.equal((await send(invalid)).status,400);
  assert.equal(calls.length,count);
  const off={personalize:false,offers:false};
  assert.deepEqual(await (await get()).json(),{privacy:off});
  const saved=contacts;
  contacts=[{id:88,name:'Buyer',email}];
  try{
    privacyFixture={...off};
    assert.deepEqual(await (await get()).json(),{privacy:off});
    for(const [purpose,enabled,personalize,offers] of [
      ['offers',true,false,true],['personalize',true,true,true],
      ['personalize',false,false,true],['offers',false,false,false]]){
      const r=await send({purpose,enabled});
      assert.match(r.headers.get('cache-control'),/no-store/);
      assert.deepEqual(await r.json(),{privacy:{personalize,offers}});
    }
    privacyFixture=undefined;
    assert.equal((await send(change)).status,503);
    contacts.push({id:89,name:'Other',email});
    assert.equal((await send(change)).status,503);
    assert.equal(calls.at(-1).path,'res.partner/search_read');
    assert.ok(calls.slice(count).every(c=>['res.partner/search_read','ir.actions.server/run'].includes(c.path)));
  }finally{contacts=saved;privacyFixture=undefined;}
});
test('Read only the unique buyer and exclude employee metadata, ambiguous matches and unrelated orders',async()=>{
  assert.equal((await (await read(verified,true)).json()).history.orders.length,0);
  contacts=[{email,id:88,name:'Buyer'}];
  const result=await read(verified,true);
  const {history}=await result.json();
  assert.equal(history.points,7);
  assert.deepEqual(history.orders.map(o=>o.ref),['S00021','WC-123']);
  assert.equal(history.events[1].code,'DEMO');
  assert.deepEqual(history.orders.map(o=>o.status),['Chờ xác nhận','Đã giao đủ']);
  assert.doesNotMatch(JSON.stringify(history),/staff|partner_id|session_id/);
  contacts.push({email,id:89,name:'Another'});
  assert.equal((await read(verified,true)).status,503);
  assert.equal(calls.at(-1).path,'res.partner/search_read');
});
test('Only a verified buyer can acknowledge their own completed web shipment without an active return',async()=>{
  const saved=contacts,ref='S00044';
  const send=(data={ref},who=verified)=>request('receive',data,who);
  const count=()=>calls.filter(c=>c.path==='ir.actions.server/run'&&c.data.ids[0]===897&&!c.data.context.guo_request_return).length;
  const order={id:9001,name:ref,x_guo_web_ref:'GUO-ABCDEF1234567890',state:'sale',delivery_status:'full',
    x_guo_confirm_email:email,x_guo_flow:'Đã giao',x_guo_arrived_at:'2026-12-30 01:25:00',partner_id:[88,'Buyer'],x_guo_received_at:false};
  contacts=[{email,id:88,name:'Buyer'}];
  flowFixture={orders:[order],events:[],ack:true};
  try{
    assert.equal((await send({ref},admin)).status,401);
    assert.equal((await request('receive',{ref},verified,'https://elsewhere.example')).status,403);
    for(const extra of [{ref:'WC-123'},{ref:'GUO-ABCDEF1234567890'},{ref,email},{ref,partner_id:88},{ref,ids:[897]}])
      assert.equal((await send(extra)).status,400);
    const list=async()=>(await (await read(verified,true)).json()).history.orders;
    assert.equal((await list())[0].canReceive,true);
    for(const patch of [{x_guo_flow:'Đang giao'},{x_guo_arrived_at:false},{state:'draft'},{state:'cancel'},{delivery_status:'partial'},{x_guo_flow:'Đang trả hàng'},
      {x_guo_flow:'Đã trả hàng'},{x_guo_flow:'Đang chuẩn bị hàng'},{x_guo_confirm_email:'other@example.test'},
      {partner_id:[7,'Other']},{name:'S00045'},{x_guo_web_ref:'WC-42'}]){
      flowFixture.orders=[{...order,...patch}];
      assert.equal((await send()).status,409);
    }
    assert.equal(count(),0);
    flowFixture.orders=[order];
    assert.equal((await send()).status,200);
    assert.equal((await send()).status,200);
    assert.equal(count(),1);
    const rows=await list();
    assert.equal(rows[0].canReceive,undefined);
    assert.equal(rows[0].status,'Đã nhận hàng');
    assert.doesNotMatch(JSON.stringify(rows),/buyer|9001|@|GUO-/i);
  }finally{contacts=saved;flowFixture=undefined;}
});
test('Delivery notice gates return requests, partial item quantities and private photo input',async()=>{
  const saved=contacts,ref='S00043';
  contacts=[{email,id:88,name:'Buyer'}];
  const o={id:9002,name:ref,x_guo_web_ref:'GUO-ABCDEF1234567890',state:'sale',delivery_status:'full',
    x_guo_confirm_email:email,x_guo_flow:'Đang giao',partner_id:[88,'Buyer'],x_guo_received_at:false};
  flowFixture={orders:[o],events:[],rma:true};
  const send=(extra={},who=verified)=>request('return',{ref,items:[{sku:'A',qty:1}],photos:[],reason:'Sai sản phẩm',...extra},who);
  try{
    assert.equal((await send({},admin)).status,401);
    assert.equal((await send()).status,409);
    o.x_guo_flow='Đã giao';o.x_guo_arrived_at='2026-12-30 01:25:00';
    const {history}=await (await read(verified,true)).json();
    assert.equal(history.orders[0].items.length,2);
    for(const patch of [{reason:''},{items:[]},{items:[{sku:'A',qty:0}]},{items:[{sku:'B',qty:1.5}]},
      {items:[{sku:'A',qty:1},{sku:'A',qty:1}]},{photos:['not a photo']},{photos:['a','b','c']},{partner_id:88}])
      assert.equal((await send(patch)).status,400);
    assert.equal((await send({items:[{sku:'B',qty:2}]})).status,409);
    assert.equal((await send({items:[{sku:'Other',qty:1}]})).status,409);
    assert.equal((await send()).status,200);
    assert.equal((await send()).status,409);
    assert.equal((await request('receive',{ref},verified)).status,409);
    assert.equal(calls.filter(c=>c.data?.context?.guo_request_return).length,1);
  }finally{contacts=saved;flowFixture=undefined;}
});
test('Track one GUO order through assignment, confirmation, split delivery and posted awards',async()=>{
  const before=contacts;
  contacts=[{email,id:88,name:'Buyer'}];
  const ref='GUO-ABCD0123456789EF';
  const order={id:9001,name:'S00044',x_guo_web_ref:ref,amount_total:635000,state:'draft',date_order:'2026-12-29 05:10:20'};
  const events=[];
  flowFixture={orders:[order],events};
  const current=async()=>{
    const r=await read(verified,true);
    assert.equal(r.status,200);
    const {history}=await r.json();
    assert.doesNotMatch(JSON.stringify(history),/employee|internal|9001|staff|partner_id|x_studio|@/);
    return history;
  };
  try{
    assert.equal((await current()).orders[0].status,'Đã tiếp nhận');
    order.x_guo_dispatched_id=[18,'employee'];
    assert.equal((await current()).orders[0].status,'Chờ xác nhận');
    order.state='sale';
    assert.equal((await current()).orders[0].status,'Đã xác nhận');
    order.delivery_status='partial';
    const split=await current();
    assert.equal(split.orders[0].status,'Đã giao một phần');
    assert.equal(split.points,0);
    assert.equal(split.orders[0].earned,undefined);
    order.delivery_status='full';
    assert.equal((await current()).orders[0].earned,undefined);
    events.push({x_studio_sale_order:[9001,'internal'],x_studio_points:2,x_studio_date:'2026-12-29',
      x_studio_event_type:'Earn',x_studio_status:'Delivered'});
    const done=await current();
    assert.equal(done.orders[0].status,'Đã giao đủ');
    assert.equal(done.orders[0].earned,2);
    assert.equal(done.events[0].orderRef,'S00044');
    assert.equal(done.orders[0].ref,'S00044');
    assert.ok(!JSON.stringify(done).includes(ref));
    assert.equal(done.events[0].total,635000);
    assert.equal(done.points,2);
    assert.deepEqual(await current(),done);
    events.push({...events[0],x_studio_sale_order:[42,'internal'],x_studio_points:1});
    events.push({...events[0],x_studio_event_type:'Redeem',x_studio_points:-1,x_studio_coupon:'OK'});
    const both=await current();
    assert.equal(both.events[1].orderRef,undefined);
    assert.equal(both.events[2].orderRef,undefined);
    assert.equal(both.events[2].code,'OK');
    assert.equal(both.orders[0].earned,2);
    order.state='cancel';
    assert.equal((await current()).orders[0].status,'Đã hủy');
    assert.equal((await current()).orders[0].earned,undefined);
  }finally{contacts=before;flowFixture=undefined;}
});
test('Missing accounts stay at the email step without mail, OTP state or proof, and still count toward the send limit',async()=>{
  const before=calls.length;
  const accounts=()=>[...store].filter(([key])=>key.includes('/users/'));
  const previous=accounts();
  const send=()=>POST(new Request(api,{method:'POST',headers:{
    origin,'content-type':'application/json','x-real-ip':'192.0.2.17'
  },body:JSON.stringify({action:'reset-send',email:' Not-Registered@Example.test '})}));
  for(let i=0;i<5;i++){
    const result=await send();
    assert.equal(result.status,400);
    assert.deepEqual(await result.json(),{sent:false,error:'Email này chưa đăng ký với GUO.'});
    assert.equal(result.headers.has('set-cookie'),false);
    assert.match(result.headers.get('cache-control'),/no-store/);
  }
  assert.equal((await send()).status,429);
  assert.equal(calls.length,before);
  assert.deepEqual(accounts(),previous);
});
test('Reset with a native Odoo code rotates sessions, with no duplicate send',async()=>{
  const original=Date.now;
  const info=console.info,submitted=[];
  try{
    console.info=(...args)=>submitted.push(args.join(' '));
    Date.now=()=>original()+70000;
    const r=await request('reset-send',{email:' '+email.toUpperCase()+' '});
    assert.equal(r.status,200);
    assert.equal((await r.json()).sent,true);
    assert.deepEqual(submitted,['[guo-customer-odoo] mail.template/send_mail accepted']);
    assert.equal(calls.filter(c=>c.path==='mail.template/send_mail').length,2);
    const proof=cookie(r,'proof');
    assert.equal((await request('reset',{email,password,code},proof)).status,403);
    assert.equal((await request('reset-verify',{email,code})).status,400);
    assert.equal((await request('reset-verify',{email,code:'00000000'},proof)).status,400);
    const confirmed=await request('reset-verify',{email,code},proof);
    assert.deepEqual(await confirmed.json(),{resetAuthorized:true});
    assert.equal(cookie(confirmed),undefined);
    assert.equal((await (await read(verified)).json()).profile.email,email);
    const grant=cookie(confirmed,'proof');
    assert.ok(grant&&grant!==proof);
    assert.match(confirmed.headers.get('set-cookie'),/HttpOnly; Secure; Path=\/; SameSite=Lax; Max-Age=300/);
    assert.equal((await request('reset-verify',{email,code},proof)).status,400);
    assert.equal((await request('reset',{email,password},proof)).status,403);
    assert.equal((await request('reset',{email:'another@example.test',password},grant)).status,403);
    assert.equal((await request('reset',{email,password:'short'},grant)).status,400);
    const recovery=await request('reset',{email,password:'replacement-example'},grant);
    assert.equal((await request('reset',{email,password},grant)).status,403);
    assert.equal(recovery.status,200);
    assert.equal((await read(verified,true)).status,401);
    assert.equal((await request('login',user)).status,401);
    assert.equal((await request('login',{email,password:'replacement-example'})).status,200);
    assert.equal((await request('reset',{email,password,code},proof)).status,403);
  }finally{Date.now=original;console.info=info;}
});
test('Old versions cannot overwrite a newer profile',async()=>{
  await save('sample',{version:1});
  const old=await load('sample');
  await save('sample',{version:2},old.etag);
  await assert.rejects(save('sample',{version:3},old.etag),Conflict);
  assert.equal((await load('sample')).data.version,2);
});

test('Failed mail template send never retries a write and logs only safe categories',async()=>{
  const warn=console.warn,logs=[],before=calls.length;
  try{
    createFailure=true;console.warn=(...args)=>logs.push(args.join(' '));
    await assert.rejects(sendCustomerCode(email,'12345678',false),/CRM unavailable/);
    assert.deepEqual(calls.slice(before).map(c=>c.path),['mail.template/search_read','res.company/search_read','mail.template/send_mail']);
    assert.match(logs.join(' '),/access-denied/);
    assert.doesNotMatch(logs.join(' '),/mail_mail/);
    assert.doesNotMatch(logs.join(' '),/private|Access denied for/);
    assert.doesNotMatch(logs.join(' '),/same\.admin@example\.test|12345678|test-only/);
  }finally{createFailure=false;console.warn=warn;}
});

test('Reject an OTP template with default recipients without sending',async()=>{
  const before=calls.length,warn=console.warn;
  try {unsafeTemplate=true;console.warn=()=>{};await assert.rejects(sendCustomerCode(email,'12345678',false),/CRM unavailable/);
    assert.deepEqual(calls.slice(before).map(c=>c.path),['mail.template/search_read']);
  }finally{unsafeTemplate=false;console.warn=warn;}
});

test('A pricing key alone is never used to deliver codes or look up customers',async()=>{
  const before=calls.length,warn=console.warn,logs=[];
  try{
    delete process.env.ODOO_CUSTOMER_API_KEY;
    console.warn=(...args)=>logs.push(args.join(' '));
    for(const reset of [true,false])await assert.rejects(sendCustomerCode(email,'12345678',reset),/CRM unavailable/);
    await assert.rejects(purchases({email,verified:true}),/CRM unavailable/);
    assert.equal(calls.length,before);
    assert.match(logs.join(' '),/missing-customer-key/);
  }finally{process.env.ODOO_CUSTOMER_API_KEY='test-only';console.warn=warn;}
});

test('Read-only Odoo sessions are logged safely and never retried with another key',async()=>{
  const warn=console.warn,logs=[],before=calls.length;
  try {
    createFailure='readonly';
    console.warn=(...args)=>logs.push(args.join(' '));
    await assert.rejects(sendCustomerCode(email,'12345678',false),/CRM unavailable/);
    assert.deepEqual(calls.slice(before).map(c=>c.path),['mail.template/search_read','res.company/search_read','mail.template/send_mail']);
    assert.match(logs.join(' '),/read-only-transaction/);
    assert.doesNotMatch(logs.join(' '),/private trace|12345678|example.test|test-only|catalog-read-only/);
  }finally{createFailure=false;console.warn=warn;}
});

test('Change password requires the right GUO session, current password, and a distinct valid replacement',async()=>{
  const body={email,currentPassword:'replacement-example',password:'new-unique-password'};
  const s=cookie(await request('login',{email,password:body.currentPassword}));
  const change=patch=>request('change-password',{...body,...patch},s);
  assert.equal((await request('change-password',body)).status,401);
  assert.equal((await request('change-password',body,s,'https://elsewhere.example')).status,403);
  assert.equal((await change({email:'wrong@example.test'})).status,401);
  for(const password of [null,'short',' '.repeat(10),'a'.repeat(129),body.currentPassword]){
    assert.equal((await change({password})).status,400);
  }
  assert.equal((await change({currentPassword:null})).status,400);
  assert.equal((await change({currentPassword:'incorrect-current'})).status,401);
  assert.equal((await (await read(s)).json()).profile.email,email);
  assert.equal((await request('login',{email,password:body.currentPassword})).status,200);
});
test('Change password retires old sessions and unused codes, keeps verified details, and sends no mail',async()=>{
  const body={email,currentPassword:'replacement-example',password:'  valid-new-password  '};
  const login=()=>request('login',{email,password:body.currentPassword});
  const old=cookie(await login()),s=cookie(await login());
  const profile=(await (await read(s)).json()).profile;
  const original=Date.now;
  let proof;
  try{
    Date.now=()=>original()+150000;
    proof=cookie(await request('reset-send',{email}),'proof');
    assert.ok(proof);
  }finally{Date.now=original;}
  const count=calls.length;
  const r=await request('change-password',{...body,name:'Do not change',verified:false},s+'; '+proof);
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{profile});
  assert.equal(calls.length,count);
  assert.equal(cookie(r,'proof'),'__Host-guo_proof=');
  assert.notEqual(cookie(r),s);
  assert.deepEqual((await (await read(cookie(r))).json()).profile,profile);
  for(const stale of [s,old])assert.equal((await (await read(stale)).json()).profile,null);
  assert.equal((await request('reset',{email,password,code},proof)).status,403);
  assert.equal((await login()).status,401);
  assert.equal((await request('login',{email,password:body.password})).status,200);
  assert.ok([...store.values()].every(x=>!x.value.includes(body.password)));
});
test('An unverified account stays unverified on change and repeated wrong passwords are rate limited',async()=>{
  const email='unverified@example.test';
  const s=cookie(await request('register',{...user,email}));
  const body={currentPassword:password,password:'unverified-new-password'};
  const r=await request('change-password',body,s);
  assert.equal(r.status,200);
  assert.equal((await r.json()).profile.verified,false);
  assert.equal((await read(cookie(r),true)).status,403);
  for(let i=0;i<8;i++){
    assert.equal((await request('change-password',{...body,password:'something-else'},cookie(r))).status,401);
  }
  assert.equal((await request('change-password',{currentPassword:body.password,password},cookie(r))).status,429);
  assert.equal((await request('login',{email,password:body.password})).status,429);
});

test('A verified reset expires after five minutes without changing the password',async()=>{
  const original=Date.now;
  try{
    Date.now=()=>original()+1200000;
    const challenge=await request('reset-send',{email});
    const authorized=await request('reset-verify',{email,code},cookie(challenge,'proof'));
    assert.equal(authorized.status,200);
    Date.now=()=>original()+1501000;
    assert.equal((await request('reset',{email,password},cookie(authorized,'proof'))).status,403);
    assert.equal((await request('login',{email,password:'  valid-new-password  '})).status,200);
  }finally{Date.now=original;}
});

test('Both OTP clocks catch up after a background tab resumes and stop at zero',()=>{
  const t=1700000000000;
  assert.deepEqual(otpCountdown(t,t),{remaining:120,resendIn:60,clock:'02:00'});
  assert.deepEqual(otpCountdown(t,t+59999),{remaining:61,resendIn:1,clock:'01:01'});
  assert.deepEqual(otpCountdown(t,t+60000),{remaining:60,resendIn:0,clock:'01:00'});
  assert.deepEqual(otpCountdown(t,t+119999),{remaining:1,resendIn:0,clock:'00:01'});
  assert.deepEqual(otpCountdown(t,t+120000),{remaining:0,resendIn:0,clock:'00:00'});
  assert.deepEqual(otpCountdown(t,t+720000),{remaining:0,resendIn:0,clock:'00:00'});
});

test('Email delivery allows a retry at 60s, replaces the previous challenge and expires at 120s',async()=>{
  const realNow=Date.now;
  let now=realNow()+3600000;
  const send=()=>request('reset-send',{email});
  const verify=(pin,proof)=>request('reset-verify',{email,code:pin},proof);
  const mails=()=>calls.filter(c=>c.path==='mail.template/send_mail').length;
  try{
    Date.now=()=>now;
    const start=mails(),first=await send(),oldCode=code;
    assert.deepEqual(await first.json(),{sent:true,issuedAt:now});
    assert.match(first.headers.get('set-cookie'),/Max-Age=120/);
    now+=59999;
    assert.equal((await send()).status,429);
    assert.equal(mails(),start+1);
    now+=1;
    const second=await send();
    assert.deepEqual(await second.json(),{sent:true,issuedAt:now});
    assert.equal(mails(),start+2);
    assert.equal((await verify(oldCode,cookie(first,'proof'))).status,400);
    now+=119999;
    assert.equal((await verify(code,cookie(second,'proof'))).status,200);
    const third=await send();
    assert.equal(third.status,200);
    now+=120000;
    assert.equal((await verify(code,cookie(third,'proof'))).status,400);
  }finally{Date.now=realNow;}
});

test('Successful registration queues only the public profile, with one write across concurrent visits and retry',async()=>{
  const name='Khách đăng ký',mail='directory@example.test',original=Date.now,fetch=globalThis.fetch,warn=console.warn;
  const queue=[],writes=[],warnings=[];
  const run=async()=>Promise.all(queue.splice(0).map(fn=>fn()));
  let fail=true;
  process.env.VERCEL_ENV='production';
  globalThis.queueForTest=fn=>queue.push(fn);
  console.warn=(...a)=>warnings.push(a.join(' '));
  globalThis.fetch=async(url,opts)=>{
    const data=JSON.parse(opts.body);
    assert.equal(url.origin,'https://crm.example.test');
    assert.equal(opts.headers.get('authorization'),'Bearer test-only');
    if(url.pathname==='/json/2/res.partner.category/search_read')return Response.json([{id:20,active:true}]);
    if(url.pathname==='/json/2/res.partner/search_read'){
      assert.deepEqual(data.domain[0],['email_normalized','=',mail]);
      if(fail)return Response.json({error:mail},{status:503});
      return Response.json([]);
    }
    if(url.pathname==='/json/2/res.partner/create'){writes.push(data);return Response.json([23])}
    throw Error('Unexpected endpoint');
  };
  try{
    Date.now=()=>original()+3700000;
    const registered=await request('register',{name,email:mail,password});
    assert.equal(registered.status,200);
    const session=cookie(registered);
    assert.equal(queue.length,1);
    assert.equal((await read(session,true)).status,403);
    await run();
    assert.equal(writes.length,0);
    assert.ok(warnings.length);
    assert.doesNotMatch(warnings.join(' '),/directory@example|test-only-unique-password/);
    fail=false;
    Date.now=()=>original()+3800000;
    await Promise.all([read(session),read(session)]);
    assert.equal(queue.length,2);
    await run();
    assert.equal(writes.length,1);
    assert.deepEqual(writes[0].vals_list,[{name,email:mail,phone:false,street:false,type:'contact',
      is_company:false,category_id:[[4,20,0]]}]);
    await read(session);
    await run();
    assert.equal(writes.length,1);
  }finally{
    process.env.VERCEL_ENV='preview';
    Date.now=original;globalThis.fetch=fetch;console.warn=warn;delete globalThis.queueForTest;
  }
});
