import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('    const ffOffers = new Map();'),end=html.indexOf('    function ffValidate(data)',start);
assert(start>=0&&end>start);
let now=0;const ctx=vm.createContext({window:{},performance:{now:()=>now},state:{branch:'',cart:{}},ITEM_MAP:{},MENU_CATEGORIES:[{id:'offers',groups:[{items:[]}]}],ffPendingOfferQty:{},ffSafeText:()=>true,ffBaseIds:[],ffIsOffer:id=>id.startsWith('ofr_'),showToast:()=>{},removeLine:id=>delete ctx.state.cart[id],saveState:()=>{},renderMenu:()=>{},renderOrderSummaryAndBar:()=>{}});
vm.runInContext(html.slice(start,end)+';globalThis.qa={validate:ffValidateOffers,apply:ffApplyOffers,allowed:ffOfferAllowed,expire:ffExpireOffers,branch:ffOfferBranchChange,active:ffOfferActiveBranches,review:()=>ffOfferReviewRequired};',ctx);
const branches=['شارع القاهرة','سام مول','شارع الخمسين'],id='ofr_FF-OFR-002',at='2026-12-09T21:59:00+03:00',endEarly='2026-12-09T22:00:00+03:00',endLate='2026-12-10T01:00:00+03:00';
const offer={id,sku:'FF-OFR-002',name:'QA offer',desc:'QA',price:2000,startsAt:'2026-12-07T09:00:00+03:00',endsAt:endEarly,offerEndsAt:endLate,branches,items:[{name:'QA',qty:1}],imagePath:'offers/qa.png',branchWindows:Object.fromEntries(branches.map((b,i)=>[b,{startsAt:'2026-12-09T10:00:00+03:00',endsAt:i?endEarly:endLate}]))};
const reply={serverNow:at,offers:[offer]};ctx.qa.validate(reply);ctx.qa.apply(reply,0);
assert(ctx.qa.allowed(id));ctx.state.cart[id]=1;ctx.state.branch=branches[1];now=60000;
assert(!ctx.qa.allowed(id));ctx.qa.expire();assert(!ctx.state.cart[id]&&ctx.qa.review());assert(!ctx.qa.active(offer,Date.parse(endEarly)).includes(branches[1]));assert(ctx.qa.active(offer,Date.parse(endEarly)).includes(branches[0]));
ctx.state.branch=branches[0];assert(ctx.qa.allowed(id));ctx.state.cart[id]=1;assert(!ctx.qa.branch(branches[2]));ctx.qa.expire();assert.equal(ctx.state.cart[id],1);
now=Date.parse(endLate)-Date.parse(at);ctx.qa.expire();assert(!ctx.state.cart[id]);
for(const mutate of [o=>delete o.branchWindows[branches[1]],o=>o.branchWindows[branches[1]].endsAt='invalid',o=>o.endsAt=endLate,o=>o.branches.push(branches[0])]){
 const o=structuredClone(offer);mutate(o);assert.throws(()=>ctx.qa.validate({serverNow:at,offers:[o]}));
}
const legacy={...offer};delete legacy.branchWindows;delete legacy.offerEndsAt;ctx.qa.validate({serverNow:at,offers:[legacy]});
assert.equal(ctx.qa.active(legacy,Date.parse(endEarly)).length,0);
console.log('PASS actual offer UI logic: per-branch exact cutoff, cart removal/review, compatible Cairo preservation, malformed schedule, legacy expiry');

const marketing={...offer,endsAt:endLate};delete marketing.branchWindows;delete marketing.offerEndsAt;
const morning='2026-12-08T08:05:00+03:00',opening='2026-12-08T09:05:00+03:00';
const items=()=>ctx.MENU_CATEGORIES[0].groups[0].items;
now=0;ctx.state.branch='';ctx.state.cart={};
const closed={serverNow:morning,offers:[],marketingOffers:[marketing]};
ctx.qa.validate(closed);ctx.qa.apply(closed,0);
assert.equal(items().length,1);assert.equal(items()[0].available,false);assert(!ctx.qa.allowed(id));
const openCairo={...offer,branches:[branches[0]],endsAt:'2026-12-09T01:00:00+03:00',branchWindows:{[branches[0]]:{startsAt:'2026-12-08T09:00:00+03:00',endsAt:'2026-12-09T01:00:00+03:00'}}};
const open={serverNow:opening,offers:[openCairo],marketingOffers:[marketing]};
ctx.qa.validate(open);ctx.qa.apply(open,0);
assert.equal(items().length,1);assert(items()[0].available);assert(ctx.qa.allowed(id));
ctx.state.branch=branches[1];ctx.qa.expire();assert.equal(items().length,1);assert(!items()[0].available);assert(!ctx.qa.allowed(id));
ctx.state.branch=branches[0];ctx.qa.expire();assert(items()[0].available);ctx.state.cart[id]=1;
now=Date.parse(openCairo.endsAt)-Date.parse(opening);ctx.qa.expire();assert.equal(items().length,1);assert(!items()[0].available);assert(!ctx.state.cart[id]);assert(!ctx.qa.allowed(id));
now=Date.parse(endLate)-Date.parse(opening);ctx.qa.expire();assert.equal(items().length,0);assert(!ctx.ITEM_MAP[id]);
assert.throws(()=>ctx.qa.validate({...open,marketingOffers:[{...marketing,price:2001}]}));
console.log('PASS marketing visibility: closed hours, branch selection, open purchase, closure cart pruning, final expiry and mismatched prices');

now=0;ctx.state.branch='';ctx.state.cart={};
const dateOnly={serverNow:morning,offers:[marketing]};
ctx.qa.validate(dateOnly);ctx.qa.apply(dateOnly,0);
assert.equal(items().length,1);assert(items()[0].available);assert(ctx.qa.allowed(id));ctx.state.cart[id]=1;
for(const b of branches){assert(ctx.qa.branch(b));ctx.state.branch=b;ctx.qa.expire();assert(ctx.qa.allowed(id));assert.equal(ctx.state.cart[id],1);}
now=Date.parse(endEarly)-Date.parse(morning);ctx.qa.expire();assert(items()[0].available);assert(ctx.qa.allowed(id));assert.equal(ctx.state.cart[id],1);
now=Date.parse(endLate)-Date.parse(morning)-1;ctx.qa.expire();assert(ctx.qa.allowed(id));assert.equal(items().length,1);
now++;ctx.qa.expire();assert(!ctx.qa.allowed(id));assert.equal(items().length,0);assert(!ctx.state.cart[id]);
console.log('PASS date-only offers: all branches orderable before opening and after closing; exact global expiration');

const mixId='ofr_FF-OFR-001',mixStart='2026-12-15T00:00:00+03:00',mixEnd='2026-12-17T22:00:00+03:00',cairo=branches[0],reason='محل لقيمات وصوص مغلق حالياً، والعرض مرتبط بدوامهم.';
const mix={id:mixId,sku:'FF-OFR-001',name:'مكس السعادة',desc:'طلب العرض مرتبط بدوام المحل',price:3000,startsAt:mixStart,endsAt:mixEnd,branches:[cairo],items:[{name:'بان كيك',qty:1}],imagePath:'offers/qa.webp',orderUnavailableReason:reason};
function partnerOpen(day,at){
 const startsAt='2026-12-'+day+'T09:00:00+03:00',endsAt='2026-12-'+day+'T22:00:00+03:00';
 const o={...mix,endsAt,offerEndsAt:mixEnd,branchWindows:{[cairo]:{startsAt,endsAt}}};delete o.orderUnavailableReason;
 return {serverNow:at,offers:[o],marketingOffers:[mix]};
}
now=0;ctx.state.branch='';ctx.state.cart={};
const closedMix={serverNow:'2026-12-15T08:59:59+03:00',offers:[],marketingOffers:[mix]};
ctx.qa.validate(closedMix);ctx.qa.apply(closedMix,0);assert(!ctx.qa.allowed(mixId));assert.equal(items().length,1);assert(items()[0].desc.includes(reason));assert.equal(items()[0].available,false);
const openMix=partnerOpen(15,'2026-12-15T09:00:00+03:00');ctx.qa.validate(openMix);ctx.qa.apply(openMix,0);assert(ctx.qa.allowed(mixId));assert(!items()[0].desc.includes(reason));ctx.state.cart[mixId]=1;
now=13*3600000;ctx.qa.expire();assert.equal(items().length,1);assert.equal(items()[0].available,false);assert(items()[0].desc.includes(reason));assert(!ctx.state.cart[mixId]);assert(!ctx.qa.allowed(mixId));
now=0;const next=partnerOpen(16,'2026-12-16T09:00:00+03:00');ctx.qa.validate(next);ctx.qa.apply(next,0);assert(ctx.qa.allowed(mixId));assert(!items()[0].desc.includes(reason));ctx.state.branch=branches[1];ctx.qa.expire();assert.equal(items().length,0);assert(!ctx.qa.allowed(mixId));
ctx.state.branch=cairo;now=0;const last=partnerOpen(17,'2026-12-17T09:00:00+03:00');ctx.qa.validate(last);ctx.qa.apply(last,0);now=13*3600000;ctx.qa.expire();assert.equal(items().length,0);assert(!ctx.qa.allowed(mixId));
console.log('PASS Mix Happiness: partner closure text, exact cutoff, visible marketing, stale cart removal, next-day reopen, Cairo only, final expiry');
