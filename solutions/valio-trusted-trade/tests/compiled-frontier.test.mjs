import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePurchasableBasket,planPurchasableBasket} from '../src/purchase-units.mjs';
const need={family:'dairy-milk',quantityLitres:24,lactoseFree:true,deliverBy:'2026-11-16'};
const product=(sku,extra={})=>({sku,name:'Fictional '+sku,family:'dairy-milk',lactoseFree:true,
 deliverBy:'2026-11-16',unitsAvailable:20,priceCents:10,version:1,packLitres:1,minOrderPacks:1,...extra});
const captured=fn=>{try{return {value:fn()}}catch(e){return {error:e.code,message:e.message,details:e.details}}};

test('compiled frontier returns identical full plans and packing refusals for every demand',()=>{
 for(let seed=0;seed<100;seed++){
  const catalog=Array.from({length:3},(_,i)=>{
   const packLitres=1+((seed+i*3)%4);
   return product(String(i),{packLitres,minOrderPacks:1+((seed+i)%2),unitsAvailable:packLitres*((seed*(i+2)+i)%5),priceCents:1+((seed+i*2)%3)});
  });
  const compiled=compilePurchasableBasket({catalog,need});
  for(let q=1;q<=24;q++){
   const query={quantityLitres:q,deliveryFeeCents:seed,taxBps:q*100};
   assert.deepEqual(captured(()=>compiled.plan(query)),
    captured(()=>planPurchasableBasket({catalog,need:{...need,quantityLitres:q},deliveryFeeCents:seed,taxBps:q*100})));
  }
 }
});
test('retained stock, version, price and diet are frozen; output mutation cannot alter next plan',()=>{
 const catalog=[product('A',{unitsAvailable:24}),product('B',{priceCents:20})];
 const compiled=compilePurchasableBasket({catalog,need});
 const expected=compiled.plan({quantityLitres:12});
 const result=compiled.plan({quantityLitres:12});
 result.lines[0].quantityLitres=0;
 catalog[0].unitsAvailable=0;catalog[0].version=2;catalog[0].priceCents=999;need.lactoseFree=false;
 assert.deepEqual(compiled.plan({quantityLitres:12}),expected);
 assert.notDeepEqual(compilePurchasableBasket({catalog,need}).plan({quantityLitres:12}),expected);
 need.lactoseFree=true;
});
test('changing frozen family, delivery, diet or exceeding the bound refuses; pricing remains exact',()=>{
 const catalog=[product('A')];
 const compiled=compilePurchasableBasket({catalog,need});
 for(const query of [null,{quantityLitres:0},{quantityLitres:25},{quantityLitres:1.5},
  {quantityLitres:1,lactoseFree:false},{quantityLitres:1,deliverBy:'2026-11-20'},{quantityLitres:1,family:'oat-drink'}])
  assert.throws(()=>compiled.plan(query),e=>e.code==='INVALID_NEED');
 assert.throws(()=>compiled.plan({quantityLitres:1,taxBps:10001}),e=>e.code==='INVALID_PRICING');
 assert.equal(compiled.plan({quantityLitres:1,deliveryFeeCents:1,taxBps:5000}).totalCents,17);
});
test('explicit source constraints and missing eligible facts fail closed',()=>{
 const catalog=[product('cheap',{lactoseFree:false,priceCents:1}),product('late',{deliverBy:'2026-11-17',priceCents:1}),product('valid',{priceCents:20})];
 const compiled=compilePurchasableBasket({catalog,need});
 assert.deepEqual(compiled.plan({quantityLitres:3}).lines.map(x=>x.sku),['valid']);
 assert.throws(()=>compilePurchasableBasket({catalog:[product('A'),product('A')],need}),e=>e.code==='INVALID_CATALOG');
 assert.throws(()=>compilePurchasableBasket({catalog:[product('A',{version:0})],need}),e=>e.code==='INVALID_CATALOG');
});
