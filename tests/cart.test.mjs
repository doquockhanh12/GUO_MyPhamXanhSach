import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkoutIntent, resumeCheckout, restoreCart, serializeCart, dayKey, groupCart, selectCartLines,
  selectedCartLines, afterCartPurchase, toStoredLine
} from '../lib/cart-state.ts';

const build=(id, category, status='Còn hàng')=>({
  id, name:id, category, images:[], variants:[{id:'v'+id, price:100000, status}]
});
const a=build('a','Da mặt'), b=build('b','Cơ thể'), c=build('c','Cơ thể'), d=build('d','Da mặt','Hết hàng');
const products=new Map([a,b,c,d].map(p=>[p.id,p]));
const row=(p, extra={})=>({productId:p.id, variantId:p.variants[0].id, quantity:1,...extra});

test('Legacy basket remains usable without inventing dates; restores latest catalogue and caps quantities',()=>{
  const restored=restoreCart([row(a,{quantity:100}),row(b,{quantity:-1}),row(c,{addedAt:'bogus'}),row(d)],products);
  assert.equal(restored.length,3);
  assert.equal(restored[0].quantity,99);
  assert.equal(restored[0].addedAt,null);
  assert.equal(restored[1].addedAt,null);
  assert.equal(restored[2].selected,false);
  assert.equal(restored[0].variant.price,100000);
});
test('Date groups follow Vietnam time, newest first, then category, with unknown dates last',()=>{
  const lines=restoreCart([
    row(a,{addedAt:'2026-12-28T16:59:59Z'}),
    row(b,{addedAt:'2026-12-28T17:00:00Z'}),
    row(c,{addedAt:'2026-12-29T04:00:00Z'}),
    row(d)
  ],products);
  assert.equal(dayKey(lines[1].addedAt),'2026-12-29');
  const grouped=groupCart(lines);
  assert.deepEqual(grouped.map(g=>g.day),['2026-12-29','2026-12-28','']);
  assert.equal(grouped[0].categories[0].name,'Cơ thể');
  assert.equal(grouped[0].categories[0].items.length,2);
});
test('Selection is preserved on reload, can toggle all/group/item, and does not select sold-out items',()=>{
  const all=restoreCart([row(a),row(b),row(c),row(d,{selected:true})],products);
  const cleared=selectCartLines(all,new Set(all.map(l=>l.variant.id)),false);
  assert.equal(selectedCartLines(cleared).length,0);
  const picked=selectCartLines(cleared,new Set(['va','vd']),true);
  assert.deepEqual(selectedCartLines(picked).map(l=>l.variant.id),['va']);
  assert.deepEqual(restoreCart(serializeCart(picked),products),picked);
});
test('Only selected order lines are removed, preserving unselected quantities and additions during submission',()=>{
  const all=restoreCart([row(a,{quantity:2,selected:true}),row(b,{quantity:3,selected:false}),row(c,{quantity:1,selected:true})],products);
  const submitted=selectedCartLines(all);
  assert.deepEqual(submitted.map(l=>l.variant.id),['va','vc']);
  assert.equal(submitted.reduce((sum,l)=>sum+l.quantity*l.variant.price,0),300000);
  const concurrentlyAdded=all.map(l=>l.variant.id==='va'?{...l,quantity:4}:l);
  const remaining=afterCartPurchase(concurrentlyAdded,submitted);
  assert.deepEqual(remaining.map(l=>[l.variant.id,l.quantity,l.selected]),[['va',2,true],['vb',3,false]]);
});
test('Cart persists no price or personal data; Odoo payload excludes UI-only metadata',()=>{
  const [line]=restoreCart([row(a,{addedAt:'2026-12-29T00:00:00Z',selected:false})],products);
  assert.deepEqual(Object.keys(serializeCart([line])[0]),['productId','variantId','quantity','addedAt','selected']);
  assert.deepEqual(toStoredLine(line),{productId:'a',variantId:'va',quantity:1});
});

test('A login round trip restores the selection or the separate Buy Now item without sending a sale',()=>{
  const basket=restoreCart([row(a,{selected:false}),row(b,{quantity:3})],products);
  const stored=serializeCart(basket);
  const saved=checkoutIntent(null,basket);
  assert.deepEqual(resumeCheckout(saved,restoreCart(stored,products),products),{direct:null});
  assert.equal(resumeCheckout(saved,restoreCart([row(a)],products),products),null);
  const direct=restoreCart([row(c,{quantity:2})],products)[0];
  const intent=checkoutIntent(direct,basket);
  assert.doesNotMatch(intent,/price|email|phone|name|token|address|addedAt/);
  assert.equal(resumeCheckout(intent,basket,products).direct.variant.id,'vc');
  assert.equal(resumeCheckout(intent,basket,products).direct.quantity,2);
  assert.deepEqual(serializeCart(basket),stored);
  for(const raw of [null,'{',JSON.stringify({direct:row(d)}),JSON.stringify({direct:row(a,{quantity:100})})])
    assert.equal(resumeCheckout(raw,basket,products),null);
});
