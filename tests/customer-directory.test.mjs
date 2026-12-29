import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryDomains,storeLabel,loyaltyPhone,syncBuyer,tagId} from '../lib/customer-directory.ts';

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
test('Only confirmed administrator counter sales qualify as walk-ins. Web members always stay in one list',()=>{
  const {registered,guest,all}=directoryDomains(3,5);
  const matches=(d,person)=>d.every(([key,op,value])=>{
    if(key==='category_id')return (op==='in')===person.tags.includes(value[0]);
    if(key==='user_ids')return !person.staff;
    if(key==='sale_order_ids')return person.sales.some(order=>value.every(([field,op,val])=>{
      if(op==='in')return order[field].includes(val[0]);
      if(op==='not ilike')return !String(order[field]).toLowerCase().includes(val.toLowerCase());
      assert.equal(op,'=');
      return order[field]===val;
    }));
    return person[key]===value;
  });
  assert.deepEqual(all.slice(-3),['|',registered.at(-1),guest.at(-1)]);
  const sale={state:'sale','tag_ids.name':storeLabel,'create_uid.group_ids':[5],x_guo_web_ref:false,client_order_ref:false};
  for(const [tags,sales,staff,expected] of [
    [[],[],false,[false,false]],[[3],[],false,[true,false]],[[3],[sale],false,[true,false]],
    [[3,8],[sale,{...sale,x_guo_web_ref:'GUO-01'}],false,[true,false]],
    [[],[sale,sale],false,[false,true]],[[],[{...sale,'tag_ids.name':'CRM'}],false,[false,false]],
    [[],[{...sale,'create_uid.group_ids':[31]}],false,[false,false]],
    [[],[{...sale,x_guo_web_ref:'GUO-03'}],false,[false,false]],
    [[],[{...sale,client_order_ref:'WC-56'}],false,[false,false]],
    [[],[{...sale,state:'draft'}],false,[false,false]],[[],[{...sale,state:'cancel'}],false,[false,false]],
    [[3],[sale],true,[false,false]]
  ]){
    const person={tags,sales,staff,type:'contact',parent_id:false,active:true,is_company:false};
    assert.deepEqual([matches(registered,person),matches(guest,person)],expected);
  }
});
test('Normalize the store phone but never grant access to a guest ledger using a matching phone alone',async()=>{
  assert.equal(loyaltyPhone('+84 900 000 000'),'0900000000');
  assert.equal(loyaltyPhone('090.000.0000'),'0900000000');
  assert.equal(loyaltyPhone(''),'');
  assert.equal(loyaltyPhone('000'),'');
  const {rpc,writes}=model([{...row,phone:buyer.phone,email:false}]);
  assert.equal(await syncBuyer(rpc,3,{...buyer,verified:true}),'conflict');
  assert.equal(writes.length,0);
});
