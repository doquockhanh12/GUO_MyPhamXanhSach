import assert from 'node:assert/strict';
import {test} from 'node:test';
import {GET} from '../app/api/orders/assignment/route.ts';
const ref='GUO-0000000000000001';
const site='https://edu-uit-crm-guo-ec213.odoo.com';
let sale={name:'S00010',state:'draft',user_id:[2,'Sales A'],x_guo_web_ref:ref,email:'hidden@example.com'};
const bearer='Bearer '+ 'test_'.repeat(8);
const read=(key=bearer,id=ref)=>GET(new Request('https://store.example/api/orders/assignment?reference='+id,{headers:{Authorization:key}}));
test('Only the assignee or a manager can read a single web order. No catalog credentials.', async()=>{
 process.env.ODOO_URL=site;
 process.env.ODOO_PRICES_API_KEY='must-never-be-used';
 let groups=new Set(['sales_team.group_sale_salesman']),rows=[sale],calls=0;
 globalThis.fetch=async(url,opts)=>{
  calls++;
  assert.equal(new URL(url).origin,site);
  assert.equal(opts.headers.Authorization,bearer);
  assert.equal(opts.redirect,'error'); assert.equal(opts.cache,'no-store');
  const data=JSON.parse(opts.body);
  if(url.endsWith('/res.users/context_get'))return Response.json({uid:2});
  if(url.endsWith('/res.users/has_group')){assert.deepEqual(data.ids,[2]);return Response.json(groups.has(data.group_ext_id))}
  assert.ok(url.endsWith('/sale.order/search_read'));assert.deepEqual(data.domain,[['x_guo_web_ref','=',ref]]);
  return Response.json(rows);
 };
 assert.equal((await read('')).status,401);
 assert.equal((await read(bearer,'GUO-??')).status,400);
 assert.equal(calls,0);
 let r=await read();assert.match(r.headers.get('cache-control'),/no-store/);
 assert.deepEqual(await r.json(),{reference:ref,state:'draft',quotation:'S00010',assignedTo:{id:2,name:'Sales A'}});
 rows=[{...sale,user_id:[3,'Sales B']}];assert.equal((await read()).status,404);
 groups.add('sales_team.group_sale_manager');assert.equal((await read()).status,200);
 rows=[];assert.equal((await read()).status,404);
 rows=[sale,sale];assert.equal((await read()).status,409);
 groups.clear();assert.equal((await read()).status,403);
 globalThis.fetch=async()=>new Response(null,{status:401});assert.equal((await read()).status,401);
 globalThis.fetch=async()=>{throw Error('timeout')};assert.equal((await read()).status,503);
 process.env.ODOO_URL='https://untrusted.example';assert.equal((await read()).status,503);
});
