import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {webcrypto as crypto} from 'node:crypto';
const script=fs.readFileSync(new URL('../menu-metrics.js',import.meta.url),'utf8');
class Storage {
 getItem(k){return this[k]??null}
 setItem(k,v){this[k]=v}
 removeItem(k){delete this[k]}
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function open(search,localStorage=new Storage(),sessionStorage=new Storage(),status=204){
 const writes=[],widget={addEventListener(){},insertAdjacentHTML(){}};
 const window={addEventListener(){}};
 const document={querySelector:()=>widget,getElementById:id=>id==='ffMenuCounters'?null:widget,addEventListener(){}};
 vm.runInNewContext(script,{document,window,location:{search},URLSearchParams,crypto,localStorage,sessionStorage,
  setInterval(){},performance,AbortController,setTimeout,clearTimeout,FF_API:'ff_public_menu_live',FF_PUBLIC_KEY:'fixture',
  fetch:async(name,opts)=>{
   if(name==='ff_menu_count_event'){
    writes.push(JSON.parse(opts.body));return {ok:status===204,status,json:async()=>({code:'55000',message:'menu activity unavailable'})};
   }
   return {ok:true,status:200,json:async()=>({visit:0,confirmed_order:0})};
  }});
 await settle();
 return {writes,api:window.FFMenuMetrics};
}
test('tagged visit and confirmation, suppress replay',async()=>{
 const session=new Storage();
 const {writes,api}=await open('?source=box',undefined,session);
 const id=api.newOrderId();api.confirmOrder(id);await settle();api.confirmOrder(id);await settle();
 assert.deepEqual(writes.map(x=>x.p_kind),['box:visit','box:confirmed_order']);
 assert.deepEqual((await open('?source=box',undefined,session)).writes,[]);
 assert.equal((await open('',undefined,session)).writes[0].p_kind,'visit');
});
test('unknown and ambiguous tags do not label events',async()=>{
 for(const s of ['','?source=Box','?source=box&source=x','?source=bag','?source=box2'])
  assert.equal((await open(s)).writes[0].p_kind,'visit');
});
test('pending box visit survives offline retry on general page',async()=>{
 const storage=new Storage();
 const first=await open('?source=box',storage,undefined,503);
 const retry=await open('',storage);
 assert.deepEqual(retry.writes.find(x=>x.p_event_id===first.writes[0].p_event_id),first.writes[0]);
 assert.equal(retry.writes.length,2);
});
test('closed capacity drops tagged event',async()=>{
 const storage=new Storage();
 await open('?source=box',storage,undefined,400);
 assert.equal(Object.keys(storage).length,0);
});
test('native share and copy use the general URL',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const handler=html.split("document.getElementById('shareMenuBtn').addEventListener")[1].split('// Init')[0];
 for(const native of [true,false]){
  let url;
  vm.runInNewContext('listen'+handler,{listen:(_,fn)=>fn(),FF360_ITEMS_MODE:false,
   window:{location:new URL('https://menu.freshfriesz.com/?source=box')},
   navigator:native?{share:async data=>{url=data.url}}:{},copyText:value=>{url=value}});
  assert.equal(url,'https://menu.freshfriesz.com/');
 }
});
