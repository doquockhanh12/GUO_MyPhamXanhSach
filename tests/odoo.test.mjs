// Load the real API handler in Node 24 without starting Next or contacting Odoo.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const catalog = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'));
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === 'server-only') return {url:'data:text/javascript,export default {}', shortCircuit:true};
    if (name === '@/data/catalog.json') return {url:'data:text/javascript,export default '+encodeURIComponent(JSON.stringify(catalog)), shortCircuit:true};
    if (name.startsWith('@/lib/')) return next(new URL('../' + name.slice(2) + '.ts', import.meta.url).href, context);
    return next(name, context);
  }
});
const {POST} = await import('../app/api/request/route.ts');
const {getCatalog} = await import('../lib/odoo-prices.ts');
hooks.deregister();
for(const name of ['ODOO_URL','ODOO_API_KEY','ODOO_PRICES_API_KEY','ODOO_DB','ODOO_FORM_PATH']) delete process.env[name];
const origin='https://guo.example';
const page='<form data-model_name="crm.lead" action="/website/form/"><input type="hidden" value="2" name="team_id"></form>';
let html = page, posts = [], getter = 0, reads = 0, redirect;
let getProducts = () => Response.json([]);
let write = () => Response.json({id:112});
globalThis.fetch = async (url,opts) => {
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
let ip=0;
const request = (data, headers = {}) => POST(new Request(origin+'/api/request', {
  method:'POST',
  headers:{origin, 'content-type':'application/json', 'x-real-ip':'192.0.2.'+(++ip),...headers},
  body:typeof data==='string'?data:JSON.stringify(data),
}));
const check = async (data, code, headers) => {
  const r = await request(data,headers);
  const json = await r.json();
  assert.equal(r.status,code,JSON.stringify(json));
  assert.equal(r.headers.get('cache-control'),'no-store');
  if(code!==200) {
    assert.equal(typeof json.error,'string');
    assert.equal(json.ok,undefined);
  }
  return json;
};
const p = catalog[0],v = p.variants[0];
const line={productId:p.id,variantId:v.id,quantity:2,price:v.price};
const order={kind:'order', requestId:randomUUID(), name:'Demo', phone:'090 0000 000', email:'example@example.invalid', address:'Demo showroom', message:'<b>Hỗ trợ</b>', lines:[line]};
const consult = () => ({kind:'consultation', requestId:randomUUID(), name:'Demo', phone:'+84 90 0000 000', lines:[]});
await check(consult(),503);
assert.equal(getter,0);
process.env.ODOO_URL="https://crm.example";
const [a,b] = await Promise.all([check(order,200),check(order,200)]);
assert.deepEqual(a,b);
assert.equal(getter,1);
assert.equal(posts.length,1);
assert.equal(a.reference,'GUO-'+order.requestId.replaceAll('-','').slice(0,16).toUpperCase());
const [url,opts]=posts[0];
assert.equal(url.pathname,'/website/form/crm.lead');
assert.equal(opts.body.get('phone'),'+84900000000');
assert.equal(opts.body.get('team_id'),'2');
assert.match(opts.body.get('description'),/430\.000.*860\.000/);
assert.match(opts.body.get('name'),/Đặt hàng chờ xác nhận/);
assert.equal(opts.body.get('contact_name'),'Demo');
await check({...order,name:'Changed'},409);
await check(order,403,{origin:'https://another.example'});
await check(order,403,{'sec-fetch-site':'cross-site'});
await check(order,415,{'content-type':'text/plain'});
await check(order,413,{'content-length':'500000'});
await check(' '.repeat(32769),413);
await check('!',400);
await check('null',400);
await check({},400);
for(const patch of [{requestId:'bad'},{name:''},{name:'aa\nx'},{phone:'000'},{email:'@example.invalid'},{address:'abc'},{message:'a'.repeat(2001)},{lines:[]},{lines:null},{lines:[line,line]},{lines:Array(51).fill(line)}]) await check({...order,...patch},400);
for(const patch of [{quantity:'1'},{quantity:-1},{quantity:100},{quantity:2.5},{price:1},{variantId:'missing'},{productId:'missing'}]) await check({...order,lines:[{...line,...patch}]},400);
const unavailable = catalog.find(p=>p.variants.some(v=>v.status!=='Còn hàng'));
if(unavailable) await check({...order,lines:[{...line,productId:unavailable.id,variantId:unavailable.variants.find(v=>v.status!=='Còn hàng').id}]},400);
assert.equal(posts.length,1);
const retry = consult();
html=page.replace('crm.lead','mail.mail');
await check(retry,503);
assert.equal(posts.length,1);
html=page;
await check(retry,200);
assert.match(posts.at(-1)[1].body.get('name'),/tư vấn/);
assert.equal(posts.at(-1)[1].body.has('email_from'),false);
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
assert.equal(reads,1);
const originalNow=Date.now;
let now=Date.now();
Date.now=()=>now;
now+=61_000;
const first = {default_code:v.id,active:true,sale_ok:true,list_price:690000,currency_id:[2,'VND'],private_data:'secret'};
const second = {...first,default_code:catalog[1].variants[0].id,active:false};
getProducts = (url,opts) => {
  const data=JSON.parse(opts.body);
  assert.equal(data.domain[0][2].length,164);
  assert.equal(data.context.active_test,false);
  return Response.json([first,second]);
};
const [fresh,cached]=await Promise.all([getCatalog(),getCatalog()]);
assert.equal(fresh,cached);
assert.equal(fresh[0].variants[0].price,690000);
assert.equal(fresh[0].variants[0].originalPrice,null);
assert.equal(fresh[1].variants[0].status,'Hết hàng');
assert.equal(JSON.stringify(fresh).includes('private_data'),false);
assert.equal(reads,2);
await check({...order,requestId:randomUUID()},400);
await check({...order,requestId:randomUUID(),lines:[{...line,price:690000}]},200);
assert.match(posts.at(-1)[1].body,/1\.380\.000/);
getProducts=()=>Response.json([first,first,{...second,active:true,currency_id:[1,'USD']}]);
now+=61_000;
const wrong=await getCatalog();
assert.equal(wrong[0].variants[0].status,'Cần kiểm tra');
assert.equal(wrong[1].variants[0].status,'Cần kiểm tra');
getProducts=()=>{throw Error('network')};
now+=61_000;
assert.deepEqual(await getCatalog(),catalog);
delete process.env.ODOO_API_KEY;
process.env.ODOO_PRICES_API_KEY='read-only';
now+=61_000;
getProducts=(url,opts)=>{
  assert.equal(opts.headers.get('authorization'),'Bearer read-only');
  return Response.json([first]);
};
write=()=>Response.json({id:921});
assert.equal((await getCatalog())[0].variants[0].price,690000);
await check(consult(),200);
assert.equal(posts.at(-1)[0].pathname,'/website/form/crm.lead');
Date.now=originalNow;
const limited = {'x-real-ip':'192.0.2.251'};
for(let i=0;i<8;i++) await check(consult(),200,limited);
await check(consult(),429,limited);
console.log('Mock transport, pricing and validation checks passed. Requests:',ip,' GETs:',getter,' POSTs:',posts.length,' price reads:',reads);
