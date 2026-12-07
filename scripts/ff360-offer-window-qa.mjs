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
