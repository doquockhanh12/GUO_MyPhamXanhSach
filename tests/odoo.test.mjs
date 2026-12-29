// Load the real API handler in Node 24 without starting Next or contacting Odoo.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const hooks = registerHooks({
  resolve(name, context, next) {
    if(name==='@vercel/blob')return {url:'data:text/javascript,'+encodeURIComponent(`
      export class BlobPreconditionFailedError extends Error {}
      export const put=()=>{throw Error('No account writes during checkout')};
      export const get=(key,opts)=>globalThis.readSessionFixture(key,opts);
    `),shortCircuit:true};
    if (name === 'server-only') return {url:'data:text/javascript,export default {}', shortCircuit:true};
    if (name === '@/data/catalog.json') return {url:'data:text/javascript,export default '+encodeURIComponent(JSON.stringify(catalog)), shortCircuit:true};
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  }
});
const {POST} = await import('../app/api/request/route.ts');
const {GET: getPrices} = await import('../app/api/prices/route.ts');
const {getCatalog, getPriceSnapshot} = await import('../lib/odoo-prices.ts');
hooks.deregister();
for(const name of ['ODOO_URL','ODOO_CUSTOMER_API_KEY','ODOO_API_KEY','ODOO_PRICES_API_KEY','ODOO_DB','ODOO_FORM_PATH','ODOO_STOCK_MODE']) delete process.env[name];
const origin='https://guo.example';
const baseline=await (await getPrices()).json();
assert.equal(baseline.source,'local');
assert.equal(baseline.checkedAt,null);
assert.equal(baseline.synced,0);
assert.equal(baseline.stockReadable,null);
assert.equal(baseline.stockStateReadable,false);
assert.equal(baseline.stockSynced,0);
assert.equal(baseline.total,164);
assert.equal(baseline.prices.filter(item=>item.status==='Còn hàng').length,105);
assert.equal(baseline.prices.filter(item=>item.status==='Hết hàng').length,59);
const page='<form data-model_name="crm.lead" action="/website/form/"><input type="hidden" value="2" name="team_id"></form>';
let orderReads=0;
process.env.ODOO_CUSTOMER_API_KEY='mock-orders';
let html = page, posts = [], getter = 0, reads = 0, redirect;
let getProducts = () => Response.json([]);
let write = () => Response.json({id:112});
globalThis.fetch = async (url,opts) => {
  if(url.pathname==='/json/2/sale.order/search_read'){
    orderReads++;
    assert.equal(opts.headers.get('authorization'),'Bearer mock-orders');
    assert.equal(opts.redirect,'error');
    const query=JSON.parse(opts.body);
    assert.deepEqual(query.fields,['name']);
    assert.equal(query.limit,2);
    assert.equal(query.domain[0][0],'x_guo_web_ref');
    assert.equal(query.domain[1][0],'x_guo_confirm_email');
    return Response.json([{name:'S00112'}]);
  }
  if(url.pathname==='/json/2/product.template/search_read'){
    reads++;
    return getProducts(url,opts);
  }
  if(opts.method==='POST') {
    posts.push([url,opts]);
    return write(url,opts);
  }
  getter++;
  if(redirect && url.pathname==='/tu-van') return new Response(null,{status:303,headers:{location:redirect}});
  assert.equal(url.pathname,redirect || process.env.ODOO_FORM_PATH||'/tu-van');
  return new Response(html);
};
const digest=s=>createHash('sha256').update(s).digest('hex');
const token='b'.repeat(64);
const members=['example@example.invalid','webshop@guo.example.com','waiting@example.test','expired@example.test','outage@example.test'];
const memberCookie=email=>'__Host-guo_customer='+digest(email)+'.'+token;
globalThis.readSessionFixture=(key,opts)=>{
  assert.equal(opts.access,'private');
  assert.equal(opts.useCache,false);
  const email=members.find(v=>key.endsWith('users/'+digest(v)+'.json'));
  if(!email)return null;
  if(email===members[4])throw Error('Storage offline');
  return {statusCode:200,blob:{etag:'one'},stream:JSON.stringify({email,verified:email!==members[2],
    sessions:[{digest:digest(token),until:email===members[3]?0:Number.MAX_SAFE_INTEGER}]})};
};
let ip=0;
const request = (data, headers = {}) => POST(new Request(origin+'/api/request', {
  method:'POST',
  headers:{origin,cookie:data?.kind==='order'?memberCookie(data.email===members[1]?members[1]:members[0]):'', 'content-type':'application/json', 'x-real-ip':'192.0.2.'+(++ip),...headers},
  body:typeof data==='string'?data:JSON.stringify(data),
}));
const check = async (data, code, headers) => {
  const r = await request(data,headers);
  const json = await r.json();
  assert.equal(r.status,code,JSON.stringify(json));
  assert.match(r.headers.get('cache-control'),/no-store/);
  if(code!==200) {
    assert.equal(typeof json.error,'string');
    assert.equal(json.ok,undefined);
  }
  return json;
};
const p = catalog[0],v = p.variants[0];
const line={productId:p.id,variantId:v.id,quantity:2,price:v.price};
const order={kind:'order', requestId:randomUUID(), name:'Demo', phone:'090 0000 000', email:'example@example.invalid', address:'Demo showroom', message:'<b>Hỗ trợ</b>', lines:[line]};
const consult = () => ({kind:'consultation', requestId:randomUUID(), name:'Demo', phone:'+84 90 0000 000', email:'consult@example.invalid', lines:[]});
for (const email of [undefined,null,'', '  ', 'a..b@domain.test','a@.test','a@domain.', 'a@domain..vn','a@-domain.vn','a@example.vn,b@demo.test']) {
  await check({...order,requestId:randomUUID(),email},400);
  const rejection = await check({...consult(),email},400);
  assert.match(rejection.error,/email/i);
}
assert.equal(posts.length,0);
await check(consult(),503);
assert.equal(getter,0);
process.env.ODOO_URL="https://crm.example";
const rejectCheckout=async()=>{
  const before=[getter,reads,posts.length];
  for(const [cookie,status,reason] of [
    ['',401,'LOGIN_REQUIRED'],['session_id=admin',401,'LOGIN_REQUIRED'],
    [memberCookie(members[0]).slice(0,-1)+'c',401,'LOGIN_REQUIRED'],
    [memberCookie(members[2]),403,'EMAIL_UNVERIFIED'],[memberCookie(members[3]),401,'LOGIN_REQUIRED'],
    [memberCookie(members[1]),403,'ACCOUNT_CHANGED'],[memberCookie(members[4]),503,'SESSION_UNAVAILABLE']
  ]){
    const result=await check({...order,verified:true,profile:{verified:true}},status,{cookie});
    assert.equal(result.code,reason);
  }
  assert.deepEqual([getter,reads,posts.length],before);
};
await rejectCheckout();
const [a,b] = await Promise.all([check(order,200),check({...order,email:order.email.toUpperCase()},200)]);
await rejectCheckout();
assert.deepEqual(a,b);
assert.equal(getter,1);
assert.equal(posts.length,1);
assert.equal(a.reference,'S00112');
assert.equal(orderReads,1);
assert.equal(posts[0][1].body.get('name'),'[GUO-'+order.requestId.replaceAll('-','').slice(0,16).toUpperCase()+'] Đặt hàng chờ xác nhận');
const [url,opts]=posts[0];
assert.equal(url.pathname,'/website/form/crm.lead');
assert.equal(opts.body.get('phone'),'+84900000000');
assert.equal(opts.body.get('team_id'),'2');
assert.match(opts.body.get('description'),/430\.000.*860\.000/);
assert.match(opts.body.get('name'),/Đặt hàng chờ xác nhận/);
assert.equal(opts.body.get('contact_name'),'Demo');
assert.equal(opts.body.get('x_guo_buyer_name'),order.name);
assert.equal(opts.body.get('x_guo_buyer_email'),order.email);
assert.equal(opts.body.get('x_guo_ship_to'),order.address);
assert.equal(opts.body.get('x_guo_items'),[v.id,2,v.price].join('|'));
await check({...order,name:'Changed'},409);
await check({...order,requestId:randomUUID(),lines:[{...line,price:undefined}]},400);
await check(order,403,{origin:'https://another.example'});
await check(order,403,{'sec-fetch-site':'cross-site'});
await check(order,415,{'content-type':'text/plain'});
await check(order,413,{'content-length':'500000'});
await check(' '.repeat(32769),413);
await check('!',400);
await check('null',400);
await check({},400);
for(const patch of [{requestId:'bad'},{name:''},{name:'aa\nx'},{phone:'000'},{email:'@example.invalid'},{address:'abc'},{message:'a'.repeat(2001)},{lines:[]},{lines:null},{lines:[line,line]},{lines:Array(51).fill(line)}]) await check({...order,...patch},400);
for(const patch of [{quantity:'1'},{quantity:-1},{quantity:100},{quantity:2.5},{price:0},{variantId:'missing'},{productId:'missing'}]) await check({...order,lines:[{...line,...patch}]},400);
const rejectLine=async (patch,code) => {
  const before=posts.length;
  const payload={...order,requestId:randomUUID(),lines:[{...line,...patch}]};
  const result=await check(payload,code==='INVENTORY_UNAVAILABLE'?503:409);
  assert.equal(result.code,code);
  assert.equal(result.variantId,payload.lines[0].variantId);
  assert.deepEqual(Object.keys(result).sort(),['code','error','variantId']);
  assert.equal(posts.length,before);
};
await rejectLine({price:1},'STALE_PRICE');
const unavailable = catalog.find(p=>p.variants.some(v=>v.status!=='Còn hàng'));
const hiddenVariant = unavailable.variants.find(v=>v.status!=='Còn hàng');
const hiddenLine={...line,productId:unavailable.id,variantId:hiddenVariant.id,price:hiddenVariant.price};
await rejectLine(hiddenLine,'OUT_OF_STOCK');
assert.equal(posts.length,1);
const retry = consult();
html=page.replace('crm.lead','mail.mail');
await check(retry,503);
assert.equal(posts.length,1);
html=page;
await check(retry,200);
assert.match(posts.at(-1)[1].body.get('name'),/tư vấn/);
assert.equal(posts.at(-1)[1].body.get('email_from'),retry.email);
assert.equal(posts.at(-1)[1].body.has('x_guo_items'),false);
redirect='/t%C6%B0-v%E1%BA%A5n';
await check(consult(),200);
redirect='https://another.example';
await check(consult(),503);
redirect=undefined;
write = () => Response.json({error_fields:['phone']});
await check(consult(),503);
write = () => Response.json({id:false});
await check(consult(),503);
write = () => new Response('unavailable',{status:502});
await check(consult(),504);
write = () => {throw Error('network');};
const uncertain = consult();
const prev=posts.length;
await check(uncertain,504);
await check(uncertain,504);
assert.equal(posts.length,prev+1);
process.env.ODOO_FORM_PATH='https://another.example';
await check(consult(),503);
delete process.env.ODOO_FORM_PATH;
process.env.ODOO_URL='https://site.example';
process.env.ODOO_DB='demo';
process.env.ODOO_API_KEY='fake';
write = () => Response.json({ids:[7],messages:[]});
const originalRow={default_code:v.id,active:true,sale_ok:true,list_price:v.price,currency_id:[2,'VND'],is_storable:false,free_qty:0};
getProducts=()=>Response.json([originalRow]);
const signed={...order,requestId:randomUUID()};
await check(signed,200);
const [endpoint,authorization] = posts.at(-1);
assert.equal(endpoint.href,'https://site.example/json/2/crm.lead/load');
assert.equal(authorization.headers.get('authorization'),'Bearer fake');
assert.equal(authorization.headers.get('x-odoo-database'),'demo');
const {fields,data,context} = JSON.parse(authorization.body);
assert.equal(data[0][fields.indexOf('id')],'guo_request_'+signed.requestId.replaceAll('-',''));
assert.match(data[0][fields.indexOf('description')],/&lt;b&gt;Hỗ trợ&lt;\/b&gt;/);
assert.equal(context.mode,'update');
assert.equal(context.noupdate,true);
assert.equal(data[0][fields.indexOf('x_guo_items')],[v.id,2,v.price].join('|'));
assert.equal(data[0][fields.indexOf('x_guo_buyer_email')],order.email);
const signedConsult = consult();
await check(signedConsult,200);
const consultationImport = JSON.parse(posts.at(-1)[1].body);
assert.equal(consultationImport.data[0][consultationImport.fields.indexOf('email_from')],signedConsult.email);
assert.equal(consultationImport.fields.includes('x_guo_items'),false);
assert.equal(reads,1);
const originalNow=Date.now;
let now=Date.now();
Date.now=()=>now;
now+=61_000;
const first = {...originalRow,list_price:690000,private_data:'secret'};
const second = {...first,default_code:catalog[1].variants[0].id,active:false};
getProducts = (url,opts) => {
  const data=JSON.parse(opts.body);
  assert.equal(data.domain[0][2].length,164);
  assert.equal(data.context.active_test,false);
  assert.ok(data.fields.includes('is_storable') && data.fields.includes('free_qty'));
  assert.ok(data.fields.includes('x_guo_stock_stop'));
  assert.ok(data.fields.includes('x_guo_stock_state'));
  assert.ok(!data.fields.includes('available_threshold'));
  return Response.json([first,second]);
};
const [fresh,cached]=await Promise.all([getCatalog(),getCatalog()]);
assert.equal(fresh,cached);
assert.equal(fresh[0].variants[0].price,690000);
assert.equal(fresh[0].variants[0].originalPrice,null);
assert.equal(fresh[1].variants[0].status,'Hết hàng');
assert.equal(JSON.stringify(fresh).includes('private_data'),false);
assert.equal(reads,2);
await rejectLine({},'STALE_PRICE');
await check({...order,requestId:randomUUID(),lines:[{...line,price:690000}]},200);
assert.match(posts.at(-1)[1].body,/1\.380\.000/);
getProducts=()=>Response.json([first,first,{...second,active:true,currency_id:[1,'USD']}]);
now+=61_000;
const wrong=await getCatalog();
assert.equal(wrong[0].variants[0].price,690000);
assert.equal(wrong[1].variants[0].status,'Hết hàng');
await rejectLine({price:690000},'INVENTORY_UNAVAILABLE');
assert.equal((await (await getPrices()).json()).synced,0);
getProducts=()=>{throw Error('network')};
now+=61_000;
assert.deepEqual(await getCatalog(),wrong);
await rejectLine({},'INVENTORY_UNAVAILABLE');
delete process.env.ODOO_API_KEY;
process.env.ODOO_PRICES_API_KEY='read-only';
now+=61_000;
getProducts=(url,opts)=>{
  assert.equal(opts.headers.get('authorization'),'Bearer read-only');
  return Response.json([first]);
};
write=()=>Response.json({id:921});
assert.equal((await getCatalog())[0].variants[0].price,690000);
const partial=await (await getPrices()).json();
assert.equal(partial.source,'partial');
assert.equal(partial.synced,1);
assert.equal(partial.stockStateReadable,false);
assert.equal(partial.prices.length,164);
assert.equal(partial.prices[0].price,690000);
assert.equal(JSON.stringify(partial).includes('private_data'),false);
assert.equal(JSON.stringify(partial).includes('read-only'),false);
const live = catalog.flatMap(p=>p.variants.map(item=>({...first,default_code:item.id,list_price:item.price})));
// Odoo returns JSON false for an unset Char on an untracked template. This
// proves field access, not a stockout, and must not hide the local catalogue.
getProducts=()=>Response.json(live.map(row=>({...row,x_guo_stock_state:false})));
now+=61_000;
const feed=await getPrices();
assert.equal(feed.headers.get('cache-control'),'no-store');
const dataFeed=await feed.json();
assert.equal(dataFeed.source,'odoo');
assert.equal(dataFeed.synced,dataFeed.total);
assert.equal(dataFeed.stockReadable,true);
assert.equal(dataFeed.stockStateReadable,true);
assert.equal(dataFeed.stockSynced,0);
assert.deepEqual(dataFeed.prices.map(x=>x.status),baseline.prices.map(x=>x.status));
await check({...order,requestId:randomUUID()},200);
await rejectLine(hiddenLine,'OUT_OF_STOCK');
getProducts=()=>Response.json(live);
assert.ok(Date.parse(dataFeed.checkedAt));
assert.ok(dataFeed.prices.every(p=>Object.keys(p).sort().join(',')==='id,originalPrice,price,status'));
live[0].list_price=452000;
assert.equal((await (await getPrices()).json()).prices[0].price,430000);
now+=61_000;
assert.equal((await (await getPrices()).json()).prices[0].price,452000);
// An untracked zero does not imply a stockout. A real reading supersedes
// catalogue availability in either direction, without exposing exact amounts.
live[0].list_price=v.price;
live[0].is_storable=true;
live[0].free_qty=0;
live[0].x_guo_stock_state='out';
const restocked=live.find(record=>record.default_code===hiddenVariant.id);
restocked.is_storable=true;
restocked.free_qty=5;
restocked.x_guo_stock_state='low';
// Same mailbox, one consultation and one multi-SKU checkout. With the
// production form transport, no credentials or other shops are involved.
{
  const actor = {name:'Khách kiểm thử', email:'webshop@guo.example.com'};
  const inquiry = {...consult(), ...actor, message:'Tư vấn hai sản phẩm'};
  const buyer = {...order, ...actor, requestId:randomUUID(), lines:[
    {...line,quantity:2}, {...hiddenLine,quantity:1}
  ]};
  const oldQty=live[0].free_qty, oldState=live[0].x_guo_stock_state;
  live[0].free_qty=5;
  live[0].x_guo_stock_state='in';
  const previous=posts.length;
  await check({...inquiry, lines:[line]},400);
  assert.equal(posts.length,previous);
  const leadResult=await check(inquiry,200);
  const [receipt,repeat]=await Promise.all([check(buyer,200),check(buyer,200)]);
  assert.deepEqual(receipt,repeat);
  assert.notEqual(receipt.reference,leadResult.reference);
  assert.equal(receipt.reference,'S00112');
  assert.match(leadResult.reference,/^GUO-[A-F0-9]{16}$/);
  assert.equal(posts.length,previous+2);
  const [[leadUrl,leadRequest],[saleUrl,saleRequest]]=posts.slice(previous);
  for(const uri of [leadUrl,saleUrl])assert.equal(uri.href,'https://site.example/website/form/crm.lead');
  assert.equal(leadRequest.body.has('x_guo_items'),false);
  assert.equal(leadRequest.body.get('contact_name'),actor.name);
  assert.equal(leadRequest.body.get('email_from'),actor.email);
  assert.equal(saleRequest.body.get('x_guo_buyer_email'),actor.email);
  assert.equal(saleRequest.body.get('x_guo_buyer_name'),actor.name);
  assert.equal(saleRequest.body.get('x_guo_ship_to'),buyer.address);
  assert.equal(saleRequest.body.get('x_guo_items'),buyer.lines.map(l=>[l.variantId,l.quantity,l.price].join('|')).join('\n'));
  assert.equal(saleRequest.body.get('name'),'[GUO-'+buyer.requestId.replaceAll('-','').slice(0,16).toUpperCase()+'] Đặt hàng chờ xác nhận');
  assert.equal(saleRequest.body.has('state'),false);
  assert.equal(saleRequest.body.has('user_id'),false);
  restocked.free_qty=0;
  const rejected=await check({...buyer,requestId:randomUUID()},409);
  assert.equal(rejected.variantId,hiddenLine.variantId);
  assert.equal(posts.length,previous+2);
  restocked.free_qty=5;
  live[0].free_qty=oldQty;
  live[0].x_guo_stock_state=oldState;
}
const third=live.find(r=>r!==live[0]&&r!==restocked);
third.is_storable=true;
third.free_qty=73269;
third.x_guo_stock_stop=53429;
third.x_guo_stock_state='in';
now+=61_000;
const tracked=await (await getPrices()).json();
assert.equal(tracked.stockReadable,true);
assert.equal(tracked.stockStateReadable,true);
assert.equal(tracked.stockSynced,3);
assert.equal(tracked.synced,164);
assert.equal(tracked.prices[0].status,'Hết hàng');
assert.equal(tracked.prices.find(r=>r.id===restocked.default_code).status,'Còn hàng');
assert.deepEqual(Object.keys(tracked).sort(),['checkedAt','prices','source','stockReadable','stockStateReadable','stockSynced','synced','total']);
assert.ok(tracked.prices.every(p=>Object.keys(p).sort().join(',')==='id,originalPrice,price,status'));
assert.ok(tracked.prices.every(p=>['Còn hàng','Hết hàng'].includes(p.status)));
const privateFields=/free_qty|remaining|73269|threshold|lowStock|is_storable|x_guo_stock_stop|53429|x_guo_stock_state|"(?:out|low|in)"/;
assert.doesNotMatch(JSON.stringify(tracked),privateFields);
assert.doesNotMatch(JSON.stringify(await getPriceSnapshot()),privateFields);
await rejectLine({},'OUT_OF_STOCK');
await check({...order,requestId:randomUUID(),lines:[hiddenLine]},200);
// Both the native classification and physical availability must allow a sale.
live[0].free_qty=7;
await rejectLine({},'OUT_OF_STOCK');
assert.equal((await (await getPrices()).json()).prices[0].status,'Hết hàng');
live[0].x_guo_stock_state='low';
await check({...order,requestId:randomUUID()},200);
assert.equal((await (await getPrices()).json()).prices[0].status,'Còn hàng');
live[0].x_guo_stock_state='in';
live[0].free_qty=0;
await rejectLine({quantity:1},'OUT_OF_STOCK');
live[0].free_qty=4;
live[0].x_guo_stock_stop=4;
await rejectLine({quantity:1},'OUT_OF_STOCK');
live[0].x_guo_stock_stop=3;
await rejectLine({},'INSUFFICIENT_STOCK');
live[0].x_guo_stock_stop=0;
await check({...order,requestId:randomUUID()},200);
live[0].x_guo_stock_state=false;
await rejectLine({},'INVENTORY_UNAVAILABLE');
live[0].x_guo_stock_state='unknown';
await rejectLine({},'INVENTORY_UNAVAILABLE');
for(const row of [live[0],restocked,third]) delete row.x_guo_stock_state;
delete live[0].x_guo_stock_stop;
// Checkout bypasses the 60 s display cache and checks the current whole units.
live[0].free_qty=1.8;
await rejectLine({},'INSUFFICIENT_STOCK');
assert.equal((await (await getPrices()).json()).prices[0].status,'Còn hàng');
live[0].free_qty=2;
const accepted={...order,requestId:randomUUID()};
const proof=await check(accepted,200);
const acceptedReads=reads, acceptedPosts=posts.length;
live[0].free_qty=0;
assert.deepEqual(await check(accepted,200),proof);
assert.equal(reads,acceptedReads);
assert.equal(posts.length,acceptedPosts);
await rejectLine({},'OUT_OF_STOCK');
// Native free_qty remains untouched. GUO only offers the whole units above the hold.
live[0].free_qty=4.8;
live[0].x_guo_stock_stop=3.9;
const beforeHoldRead=reads;
await rejectLine({},'INSUFFICIENT_STOCK');
assert.equal(reads,beforeHoldRead+1);
assert.equal((await (await getPrices()).json()).prices[0].status,'Còn hàng');
await check({...order,requestId:randomUUID(),lines:[{...line,quantity:1}]},200);
live[0].free_qty=3;
await rejectLine({quantity:1},'OUT_OF_STOCK');
assert.equal((await (await getPrices()).json()).prices[0].status,'Hết hàng');
live[0].x_guo_stock_stop=9;
await rejectLine({quantity:1},'OUT_OF_STOCK');
delete live[0].x_guo_stock_stop;
await rejectLine({quantity:1},'INVENTORY_UNAVAILABLE');
live[0].x_guo_stock_stop='1';
await rejectLine({quantity:1},'INVENTORY_UNAVAILABLE');
live[0].x_guo_stock_stop=-2;
await rejectLine({quantity:4},'INSUFFICIENT_STOCK');
await check({...order,requestId:randomUUID(),lines:[{...line,quantity:3}]},200);
live[0].x_guo_stock_stop=1;
await check({...order,requestId:randomUUID()},200);
// Clearing the cutoff explicitly makes subsequent legacy reads safe.
live[0].x_guo_stock_stop=0;
third.x_guo_stock_stop=0;
await check({...order,requestId:randomUUID()},200);
delete live[0].x_guo_stock_stop;
delete third.x_guo_stock_stop;
// Older installations may have a working hold but no computed status. Losing
// the status field alone cannot bypass an existing hold or cause a third read.
for(const status of [400,403,422,500]) {
  const attempts=[];
  getProducts=(_url,opts)=>{
    const {fields}=JSON.parse(opts.body);
    attempts.push(fields);
    if(fields.includes('x_guo_stock_state')) {
      return Response.json({name:'builtins.ValueError',message:"Invalid field 'x_guo_stock_state' on 'product.template'"},{status});
    }
    return Response.json([{...live[0],x_guo_stock_stop:2}]);
  };
  await rejectLine({quantity:2},'INSUFFICIENT_STOCK');
  assert.deepEqual(attempts.map(fields=>[fields.includes('x_guo_stock_state'),fields.includes('x_guo_stock_stop')]),[[true,true],[false,true]]);
  assert.equal((await (await getPrices()).json()).stockStateReadable,false);
}
getProducts=()=>Response.json([{...live[0],x_guo_stock_stop:0}]);
await check({...order,requestId:randomUUID()},200);
// A database without the custom field can still enforce native stock, including
// an Odoo JSON-2 ValueError (HTTP 500) indicating an unknown field.
for (const status of [400,403,422,500]) {
  const attempts=[];
  getProducts=(_url,opts)=>{
    const {fields}=JSON.parse(opts.body);
    attempts.push(fields);
    if(fields.includes('x_guo_stock_stop')) {
      return Response.json({name:'builtins.ValueError',message:"Invalid field 'x_guo_stock_stop' on 'product.template'"},{status});
    }
    return Response.json(live);
  };
  await rejectLine({quantity:4},'INSUFFICIENT_STOCK');
  assert.deepEqual(attempts.map(fields=>[fields.includes('free_qty'),fields.includes('x_guo_stock_stop')]),[[true,true],[true,true],[true,false]]);
  assert.equal((await (await getPrices()).json()).stockSynced,3);
}
const beforeOutage=reads;
getProducts=()=>Response.json({message:'Database error'},{status:500});
await rejectLine({},'INVENTORY_UNAVAILABLE');
assert.equal(reads,beforeOutage+1);
getProducts=()=>Response.json(live);
live[0].free_qty=3;
live[0].sale_ok=false;
await rejectLine({},'OUT_OF_STOCK');
live[0].sale_ok=true;
live[0].active=false;
await rejectLine({},'OUT_OF_STOCK');
live[0].active=true;
live[0].free_qty='3';
await rejectLine({},'INVENTORY_UNAVAILABLE');
assert.equal((await (await getPrices()).json()).stockSynced,2);
// Price-only fallback remains useful without inventing a zero balance. If a
// tracked SKU suddenly loses its inventory fields it cannot be ordered blindly.
getProducts=(_url,opts)=>JSON.parse(opts.body).fields.includes('free_qty')
  ? new Response('Unknown stock field',{status:400})
  : Response.json(live.map(({is_storable,free_qty,...row})=>row));
now+=61_000;
const beforeLegacy=reads;
const legacy=await (await getPrices()).json();
assert.equal(reads,beforeLegacy+4);
assert.equal(legacy.source,'odoo');
assert.equal(legacy.stockReadable,false);
assert.equal(legacy.stockStateReadable,false);
assert.equal(legacy.stockSynced,0);
await rejectLine({},'INVENTORY_UNAVAILABLE');
process.env.ODOO_STOCK_MODE='off';
await check({...order,requestId:randomUUID()},200);
assert.equal((await (await getPrices()).json()).stockReadable,null);
assert.equal((await (await getPrices()).json()).stockStateReadable,false);
process.env.ODOO_STOCK_MODE='required';
await rejectLine({},'INVENTORY_UNAVAILABLE');
getProducts=()=>Response.json([originalRow]);
await rejectLine({},'INVENTORY_UNAVAILABLE');
getProducts=()=>Response.json([{...originalRow,is_storable:'false'}]);
await rejectLine({},'INVENTORY_UNAVAILABLE');
assert.equal((await (await getPrices()).json()).stockReadable,false);
getProducts=()=>Response.json([{...originalRow,is_storable:true,free_qty:'5'}]);
await rejectLine({},'INVENTORY_UNAVAILABLE');
assert.equal((await (await getPrices()).json()).stockReadable,false);
delete process.env.ODOO_STOCK_MODE;
getProducts=()=>Response.json(live.map(({is_storable,free_qty,...row})=>row));
await check({...order,requestId:randomUUID()},200);
getProducts=()=>new Response('private error',{status:403});
now+=61_000;
const rejected=await (await getPrices()).json();
assert.equal(rejected.source,'local');
assert.equal(rejected.stockReadable,false);
assert.equal(rejected.synced,0);
assert.ok(rejected.checkedAt);
assert.equal(JSON.stringify(rejected).includes('private error'),false);
await check(consult(),200);
assert.equal(posts.at(-1)[0].pathname,'/website/form/crm.lead');
Date.now=originalNow;
const limited = {'x-real-ip':'192.0.2.251'};
for(let i=0;i<8;i++) await check(consult(),200,limited);
await check(consult(),429,limited);
console.log('Mock transport, pricing and validation checks passed. Requests:',ip,' GETs:',getter,' POSTs:',posts.length,' price reads:',reads);

const readPolicy = () => getPrices(new Request(origin + '/api/prices?view=leaves'));
const policyRow = {x_guo_leaf_unit:300000, x_guo_leaf_min:300000, x_guo_leaf_days:7,
  x_guo_cost_1:5,x_guo_cost_2:10,x_guo_cost_3:20,x_guo_cost_4:30,
  x_guo_value_1:100000,x_guo_value_2:300000,x_guo_value_3:500000,x_guo_value_4:1000000,
  email:'private@example.com',id:1};
process.env.ODOO_URL = 'https://erp.example';
process.env.ODOO_PRICES_API_KEY='example-only';
let policyRows=[policyRow];
globalThis.fetch=async (url,opts)=>{
  assert.equal(url.pathname,'/json/2/res.company/search_read');
  const args=JSON.parse(opts.body);
  assert.equal(args.fields.length,11);
  assert.ok(args.fields.every(k=>k.startsWith('x_guo_')));
  return Response.json(policyRows);
};
const rulesRes=await readPolicy();
assert.equal(rulesRes.headers.get('cache-control'),'no-store');
assert.deepEqual(await rulesRes.json(),{policy:{unit:300000,minimum:300000,days:7,
  rewards:[[5,100000],[10,300000],[20,500000],[30,1000000]]}});
const sheet=await getPrices(new Request(origin+'/api/prices?view=leaves&format=xlsx'));
assert.ok(sheet.headers.get('Content-Disposition').includes('.xlsx'));
assert.equal(Buffer.from(await sheet.arrayBuffer()).subarray(0,2).toString(),'PK');
policyRow.x_guo_leaf_unit=210000;
assert.equal((await (await readPolicy()).json()).policy.unit,210000);
for(const rows of [[],[policyRow,policyRow],[{...policyRow,x_guo_cost_1:10}],
    [{...policyRow,x_guo_leaf_days:0}],[{...policyRow,x_guo_leaf_unit:0}],[{...policyRow,x_guo_value_3:'500000'}]]){
  policyRows=rows;
  assert.equal((await readPolicy()).status,503);
}
globalThis.fetch=async()=>new Response('private error',{status:403});
assert.deepEqual(await (await readPolicy()).json(),{policy:null});
console.log('Leaf policy synchronization and validation checks passed.');
