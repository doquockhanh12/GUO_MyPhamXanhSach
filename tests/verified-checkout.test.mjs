// Run both real API routes against a private in-memory account and a fake Odoo.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';

const catalog=JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url),'utf8'));
const data=s=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hooks=registerHooks({
  resolve(name,ctx,next){
    if(name==='server-only')return data('export default {}');
    if(name==='next/server')return data('export function after(){throw Error("Unexpected background task")}');
    if(name==='@/data/catalog.json')return data('export default '+JSON.stringify(catalog));
    if(name==='@vercel/blob')return data(`
      const rows=new Map();
      export class BlobPreconditionFailedError extends Error{}
      export const get=key=>rows.get(key)||null;
      export function put(key,stream,opts){
        const old=rows.get(key);
        if(old?.blob.etag!==opts.ifMatch)throw new BlobPreconditionFailedError();
        rows.set(key,{statusCode:200,stream,blob:{etag:String(1+Number(old?.blob.etag||0))}});
      }
    `);
    if(name.startsWith('@/lib/'))return next(new URL('../'+name.slice(2)+'.ts',import.meta.url).href,ctx);
    return next(name,ctx);
  }
});
process.env.VERCEL_ENV='preview';
process.env.ODOO_URL='https://guo-crm.example.test';
process.env.ODOO_CUSTOMER_API_KEY='unit-test';
for(const k of ['ODOO_API_KEY','ODOO_PRICES_API_KEY','ODOO_DB','ODOO_FORM_PATH','ODOO_STOCK_MODE'])delete process.env[k];
const {POST:account}=await import('../app/api/customer/route.ts');
const {POST:checkout}=await import('../app/api/request/route.ts');
hooks.deregister();
const origin='https://shop.example.test';
const post=(fn,body,cookie='')=>fn(new Request(origin+(fn===account?'/api/customer':'/api/request'),{
  method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)}));
const getCookie=(response,type='customer')=>response.headers.getSetCookie()
  .find(c=>c.startsWith('__Host-guo_'+type+'=')).split(';')[0];

test('Registration, OTP, session rotation, same-email checkout, retry and logout share a single identity',async()=>{
  const email='shopper@example.test',password='fixture-only-2044';
  const product=catalog[0],variant=product.variants[0];
  const order={kind:'order',requestId:randomUUID(),name:'Người nhận',phone:'0900000000',
    address:'Địa chỉ thử nghiệm',email,lines:[{productId:product.id,variantId:variant.id,quantity:1,price:variant.price}]};
  let code;
  const sales=[], reads=[]; let reply=[{name:'S00034'}];
  globalThis.fetch=async (uri,opts)=>{
    assert.equal(uri.origin,'https://guo-crm.example.test');
    switch(uri.pathname){
      case '/json/2/mail.template/search_read':return Response.json([{id:1,use_default_to:false,auto_delete:true,attachment_ids:[],report_template_ids:[]}]);
      case '/json/2/res.company/search_read':return Response.json([{id:1}]);
      case '/json/2/mail.template/send_mail':{
        const values=JSON.parse(opts.body).email_values;
        assert.equal(values.email_to,email);
        code=values.body_html.match(/<strong>(\d{8})<\/strong>/)[1];
        return Response.json(2);
      }
      case '/json/2/sale.order/search_read':{
        const query=JSON.parse(opts.body);
        reads.push(query);
        assert.equal(opts.headers.get('authorization'),'Bearer unit-test');
        assert.deepEqual(query.domain,[['x_guo_web_ref','=',sales.at(-1).get('name').slice(1,21)],['x_guo_confirm_email','=',email]]);
        assert.deepEqual(query.fields,['name']);
        assert.equal(query.limit,2);
        if(reply===null)throw Error('Read interrupted');
        return Response.json(reply);
      }
      case '/tu-van':return new Response('<form data-model_name="crm.lead" action="/website/form/"><input type="hidden" value="2" name="team_id"></form>');
      case '/website/form/crm.lead':sales.push(opts.body);return Response.json({id:1});
      default:throw Error('Unexpected endpoint');
    }
  };
  const auth=(action,session='',extra={})=>post(account,{action,email,...extra},session);
  const reject=async(c,status,o=order)=>assert.equal((await post(checkout,o,c)).status,status);
  await reject('session_id=odoo-only',401);
  const initial=getCookie(await auth('register','',{password,name:'Người mua',phone:'+84900000000'}));
  await reject(initial,403);
  const proof=getCookie(await auth('verify-send',initial),'proof');
  const verified=getCookie(await auth('verify',initial+'; '+proof,{code}));
  await reject(initial,401);
  await reject(verified,403,{...order,email:'someone-else@example.test'});
  assert.equal(sales.length,0);
  const send=()=>post(checkout,order,verified);
  const first=await send();
  assert.equal(first.status,200);
  assert.deepEqual(await first.json(),{ok:true,reference:'S00034'});
  assert.equal(reads.length,1);
  assert.equal((await send()).status,200);
  assert.equal(sales.length,1);
  assert.equal(sales[0].get('x_guo_buyer_email'),email);
  assert.equal(sales[0].get('x_guo_buyer_name'),order.name);
  assert.equal((await auth('logout',verified)).status,200);
  await reject(verified,401);
  const fresh=getCookie(await auth('login','',{password}));
  assert.deepEqual(await (await post(checkout,order,fresh)).json(),{ok:true,reference:'S00034'});
  assert.equal(sales.length,1);
  assert.equal(reads.length,1);
  for(reply of [null,[{name:'S00035'},{name:'S00036'}],[{name:'Internal notes'}],[]]){
    const next={...order,requestId:randomUUID()},before=sales.length;
    for(let retry=0;retry<2;retry++)
      assert.deepEqual(await (await post(checkout,next,fresh)).json(),{ok:true,reference:null});
    assert.equal(sales.length,before+1);
  }
});
