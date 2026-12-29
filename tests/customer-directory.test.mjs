import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryDomains,syncBuyer,tagId} from '../lib/customer-directory.ts';

const buyer={email:'Guest+test@example.test',name:'Khách thử',address:'Đường thử nghiệm',phone:'0900000000',verified:false};
const row={id:19,email:'guest+test@example.test',name:'Khách cũ',phone:false,street:false,
  category_id:[8],sale_order_ids:[60],points:17};
const model=(found=[])=>{
  const writes=[];
  return {writes,rpc:async(m,method,body)=>{
    assert.equal(m,'res.partner');
    if(method==='search_read'){
      assert.deepEqual(body.domain[0],['email_normalized','=','guest+test@example.test']);
      assert.deepEqual(body.domain.at(-1),['user_ids','not any',[['share','=',false]]]);
      assert.equal(body.context.active_test,false);
      return found;
    }
    writes.push({method,body});
    return method==='create'?[24]:true;
  }};
};
test('A new GUO account requires no purchase, internal user, or portal invitation',async()=>{
  const {rpc,writes}=model();
  assert.equal(await syncBuyer(rpc,3,{...buyer,password:'do-not-copy',challenge:{},salt:'private'}),'created');
  assert.deepEqual(writes[0].body.vals_list,[{name:buyer.name,email:row.email,street:buyer.address,
    phone:buyer.phone,type:'contact',is_company:false,category_id:[[4,3,0]]}]);
});
test('A guest registering later keeps the same contact, existing tags, sale, name and points',async()=>{
  const {rpc,writes}=model([row]);
  assert.equal(await syncBuyer(rpc,3,buyer),'linked');
  assert.deepEqual(writes[0].body.ids,[19]);
  assert.deepEqual(writes[0].body.vals,{category_id:[[4,3,0]]});
  const second=model([{...row,category_id:[8,3]}]);
  assert.equal(await syncBuyer(second.rpc,3,buyer),'current');
  assert.equal(second.writes.length,0);
});
test('Do not guess between duplicate addresses or update a protected contact',async()=>{
  for(const data of [[row,{...row,id:23}],[{...row,name:'Hồ sơ - 12345678'}],[{...row,email:'other@example.test'}]]){
    const {rpc,writes}=model(data);
    assert.equal(await syncBuyer(rpc,3,{...buyer,verified:true}),'conflict');
    assert.equal(writes.length,0);
  }
  await assert.rejects(()=>tagId(async()=>[{id:2,active:true},{id:3,active:true}]));
});
test('Verified details fill missing information without replacing the name on an order',async()=>{
  const {rpc,writes}=model([{...row,category_id:[3]}]);
  await syncBuyer(rpc,3,{...buyer,verified:true});
  assert.deepEqual(writes[0].body.vals,{street:buyer.address,phone:buyer.phone});
});
test('The categories partition real buyers including pending web orders and exclude leads',()=>{
  const {registered,guest,all}=directoryDomains(3);
  const matches=(d,person)=>d.every(condition=>{
    if(condition==='|')return true;
    const [key,op,value]=condition;
    if(key==='category_id')return (op==='in')===person.tags.includes(value[0]);
    if(key==='user_ids')return !person.staff;
    if(key==='sale_order_ids')return person.sales.some(order=>value.slice(2).some(([field,op,val])=>
      op==='='?order[field]===val:order[field]?.startsWith(val.slice(0,-1))));
    return person[key]===value;
  });
  assert.deepEqual(all.slice(-3),['|',registered.at(-1),guest.at(-1)]);
  for(const [tags,sales,staff,expected] of [
    [[],[],false,[false,false]],[[3],[],false,[true,false]],[[3],[{state:'sale'}],false,[true,false]],
    [[3,8],[{x_guo_web_ref:'GUO-3',state:'draft'}],false,[true,false]],
    [[8],[{x_guo_web_ref:'GUO-3',state:'draft'}],false,[false,true]],
    [[],[{state:'draft'}],false,[false,false]],[[],[{state:'sale'}],false,[false,true]],
    [[],[{state:'cancel',client_order_ref:'WC-56'}],false,[false,true]],
    [[3],[{state:'sale'}],true,[false,false]]
  ]){
    const person={tags,sales,staff,type:'contact',parent_id:false,active:true,is_company:false};
    assert.deepEqual([matches(registered,person),matches(guest,person)],expected);
  }
});
