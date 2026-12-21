// Exact revision/refresh functions extracted from the existing public menu.
// All transport and time are synthetic. No network or operational writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const range=(start,end)=>{
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert(a>=0&&b>a);return source.slice(a,b);
};
const state=range('let ffSyncedAt =','const ffBaseIds');
const refresh=range('async function ffRefresh(){','function ffOrderReady(){');
const revision=range('function ffRevisionChanged(){','setInterval(()=>{if(ffRevisionApplied');
function fixture(){
 let time=100000,dialog=false,calls=0;
 const pending=[],applied=[],messages=[];
 const ctx=vm.createContext({
  document:{hidden:false},performance:{now:()=>time},Date,AbortSignal,
  FF_API:'https://fixture.invalid',FF_PUBLIC_KEY:'synthetic',
  ffDialogOpen:()=>dialog,ffSetStatus:x=>messages.push(x),
  ffApply:(value,start)=>applied.push([value,start]),
  fetch:()=>{calls++;return new Promise((resolve,reject)=>pending.push({resolve,reject}));}
 });
 vm.runInContext(state+refresh+revision+';globalThis.qa={refresh:ffRefresh,changed:ffRevisionChanged,apply:ffApplyRevision,state:()=>({generation:ffRevisionGeneration,applied:ffRevisionApplied,synced:ffSyncedAt,pending:ffSyncPending,busy:ffRevisionBusy,retry:ffRevisionRetryAt,failures:ffRevisionFailures})}',ctx);
 const ok=(x)=>({ok:true,json:async()=>x});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 return {qa:ctx.qa,pending,applied,messages,tick,ok,count:()=>calls,advance:x=>time+=x,dialog:x=>dialog=x,hidden:x=>ctx.document.hidden=x};
}
test('revision during pending HTTP response cannot restore old readiness',async()=>{
 const f=fixture(),p=f.qa.refresh();assert.equal(f.count(),1);
 f.qa.changed();assert.equal(f.count(),1);
 f.pending.shift().resolve(f.ok('old'));assert.equal(await p,false);
 assert.equal(f.applied.length,0);assert.equal(f.qa.state().synced,0);
 const next=f.qa.apply();f.pending.shift().resolve(f.ok('new'));await next;
 assert.equal(f.applied[0][0],'new');assert.equal(f.qa.state().applied,1);assert(f.qa.state().synced>0);
});
test('revision during body decoding discards the obsolete body',async()=>{
 const f=fixture(),p=f.qa.refresh();let finish;
 f.pending.shift().resolve({ok:true,json:()=>new Promise(r=>finish=r)});await f.tick();
 assert.equal(typeof finish,'function');f.qa.changed();finish('old body');
 assert.equal(await p,false);assert.equal(f.applied.length,0);assert.equal(f.qa.state().synced,0);
 const next=f.qa.apply();f.pending.shift().resolve(f.ok('current body'));await next;
 assert.equal(f.qa.state().applied,1);
});
test('manual refresh acknowledges pending generation without an extra automatic fetch',async()=>{
 const f=fixture();f.dialog(true);f.qa.changed();assert.equal(f.count(),0);f.dialog(false);
 const p=f.qa.refresh();f.pending.shift().resolve(f.ok('fresh'));assert.equal(await p,true);
 await f.qa.apply();assert.equal(f.count(),1);assert.equal(f.qa.state().applied,1);
});
test('failed revision retry backs off and resets only after a successful current read',async()=>{
 const f=fixture();f.qa.changed();f.pending.shift().reject(Error('synthetic offline'));await f.tick();
 assert.equal(f.qa.state().synced,0);assert.equal(f.qa.state().failures,1);
 for(let i=0;i<5;i++)await f.qa.apply();
 assert.equal(f.count(),1);f.advance(1999);await f.qa.apply();assert.equal(f.count(),1);
 f.advance(1);const p=f.qa.apply();assert.equal(f.count(),2);f.pending.shift().reject(Error('synthetic offline'));await p;
 assert.equal(f.qa.state().failures,2);f.advance(3999);await f.qa.apply();assert.equal(f.count(),2);
 f.advance(1);const q=f.qa.apply();f.pending.shift().resolve(f.ok('current'));await q;
 assert.equal(f.qa.state().applied,1);assert.equal(f.qa.state().retry,0);assert.equal(f.qa.state().failures,0);
});
test('hidden and open dialog defer pending revisions; response cannot replace open customization',async()=>{
 const f=fixture();f.hidden(true);f.qa.changed();await f.qa.apply();assert.equal(f.count(),0);
 f.hidden(false);f.dialog(true);await f.qa.apply();assert.equal(f.count(),0);
 f.dialog(false);const p=f.qa.apply();f.dialog(true);f.pending.shift().resolve(f.ok('deferred'));await p;
 assert.equal(f.applied.length,0);assert.equal(f.qa.state().applied,0);
 f.dialog(false);const q=f.qa.apply();f.pending.shift().resolve(f.ok('current'));await q;
 assert.equal(f.qa.state().applied,1);assert.equal(f.count(),2);
});
