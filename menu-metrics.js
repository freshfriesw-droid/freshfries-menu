/* Fresh Fries anonymous menu counters; no customer or order data transmitted. */
(() => {
  'use strict';
  if (typeof FF360_ITEMS_MODE !== 'undefined' && FF360_ITEMS_MODE) return;
  const footer=document.querySelector('footer');
  if(!footer||document.getElementById('ffMenuCounters'))return;
  footer.insertAdjacentHTML('beforeend',`<section id="ffMenuCounters" aria-label="إحصائيات المنيو" class="mt-4 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-sm text-stone-900">
    <button id="ffCounterToggle" type="button" aria-expanded="false" aria-controls="ffCounterPanel" class="mx-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand-charcoal px-6 py-2.5 text-sm font-extrabold text-white"><i data-lucide="chart-no-axes-combined" class="w-4 h-4"></i>العداد</button>
    <div id="ffCounterPanel" class="hidden mt-4 pt-3 border-t border-stone-200">
    <div class="grid grid-cols-2 gap-3 divide-x divide-x-reverse divide-stone-200">
      <div><div class="text-xs font-bold text-stone-500">مرات فتح المنيو</div><div id="ffVisitCount" class="text-2xl font-extrabold text-brand-red tabular-nums">—</div></div>
      <div><div class="text-xs font-bold text-stone-500">مرات بدء الطلب</div><div id="ffConfirmedCount" class="text-2xl font-extrabold text-brand-red tabular-nums">—</div></div>
    </div><p class="mt-2 text-[10px] text-stone-500">عداد نشاط تقريبي من المنيو · يحتسب بدء إرسال التوصيل والحجز أو توليد كود محلي؛ لا يثبت استلام الطلب أو تنفيذه أو دفعه، وليس مؤشرًا للمبيعات.</p>
    <p id="ffCounterStatus" role="status" aria-live="polite" class="mt-2 text-[10px] text-stone-600">جارٍ جلب العدادات…</p>
    </div>
  </section>`);
  // Only a single explicit box tag is eligible. Never store arbitrary query values.
  const tags=new URLSearchParams(globalThis.location?.search||'').getAll('source');
  const box=tags.length===1&&tags[0]==='box';
  const queueKey='ff_menu_metrics_pending_v1', sessionKey='ff_menu_visit_id_v1'+(box?':box':'');
  const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const id=()=>globalThis.crypto?.randomUUID?.()||null;
  const valid=e=>e&&['visit','confirmed_order'].includes(e.kind)&&validId(e.id);
  // A single rewritten array loses pending events when two tabs hold different
  // snapshots. Keep each existing anonymous event in its own storage entry.
  // Only eligible unacknowledged events are retained; storage remains best effort.
  const prefix=queueKey+':',limit=100,ttl=24*60*60*1000;
  const fresh=(created,now=Date.now())=>Number.isSafeInteger(created)&&created>=0&&created<=now&&now-created<ttl;
  const eventKey=e=>e.kind+':'+e.id;
  const storageKey=e=>prefix+eventKey(e);
  const queue=new Map();
  // A 204 or explicit pause/ceiling rejection remains terminal in this tab.
  // Keep only recent IDs in memory, never a second persistent queue.
  const acknowledged=new Set();
  const wasAccepted=e=>acknowledged.has(eventKey(e));
  // Membership is local only. Storage failures leave the memory fallback eligible.
  const stored=new WeakSet();
  function retired(e){
    if(!stored.has(e))return false;
    try{
      if(localStorage.getItem(storageKey(e))!==null)return false;
      queue.delete(eventKey(e));
      return true;
    }catch{return false}
  }
  function remember(e,created=Date.now()){
    if(!valid(e)||!fresh(created))return;
    const k=eventKey(e);
    if(!queue.has(k))queue.set(k,{kind:e.kind,id:e.id,created,...(e.box===true?{box:true}:{})});
  }
  function persist(e){
    try{
      const key=storageKey(e);
      if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(e));
      stored.add(e);
      return true;
    }catch{return false}
  }
  function migrateLegacy(){
    try{
      const raw=localStorage.getItem(queueKey);
      if(raw===null)return;
      const old=JSON.parse(raw);
      if(!Array.isArray(old))return;
      let copied=true;
      // Untimestamped legacy events cannot prove they are within the approved TTL.
      for(const e of old.filter(valid).filter(e=>fresh(e.created)).slice(-limit)){
        if(wasAccepted(e))continue;
        remember(e,e.created);
        if(!persist(queue.get(eventKey(e))))copied=false;
      }
      // Leave the legacy value untouched if a copy failed or another tab
      // replaced it. Duplicate replay is already handled by the same RPC ID.
      if(copied&&localStorage.getItem(queueKey)===raw)localStorage.removeItem(queueKey);
    }catch{}
  }
  function pending(){
    migrateLegacy();
    try{
      const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix));
      for(const k of keys){
        const raw=localStorage.getItem(k);if(raw===null)continue;
        let e;try{e=JSON.parse(raw)}catch{continue}
        if(valid(e)&&storageKey(e)===k){
          if(wasAccepted(e)||!fresh(e.created)){
            acknowledge(e);
            continue;
          }
          remember(e,e.created);
          stored.add(queue.get(eventKey(e)));
        }
      }
    }catch{}
    for(const e of queue.values())if(!fresh(e.created))acknowledge(e);
    const rows=[...queue.values()].filter(e=>!retired(e)).sort((a,b)=>a.created-b.created||eventKey(a).localeCompare(eventKey(b)));
    for(const e of rows.slice(0,Math.max(0,rows.length-limit))){
      queue.delete(eventKey(e));try{localStorage.removeItem(storageKey(e))}catch{}
    }
    return rows.slice(-limit);
  }
  function acknowledge(e){
    queue.delete(eventKey(e));
    acknowledged.add(eventKey(e));
    if(acknowledged.size>limit)acknowledged.delete(acknowledged.values().next().value);
    try{localStorage.removeItem(storageKey(e))}catch{}
    // A failed legacy migration can leave both acknowledged and pending IDs.
    // Never discard a pending sibling or overwrite a newer legacy value.
    try{
      const raw=localStorage.getItem(queueKey);
      if(raw===null)return;
      const rows=JSON.parse(raw);
      if(Array.isArray(rows)&&rows.every(row=>valid(row)&&(wasAccepted(row)||!fresh(row.created)))&&
         localStorage.getItem(queueKey)===raw)localStorage.removeItem(queueKey);
    }catch{}
  }
  pending();
  const rpc=async(name,body)=>{
    const write=name==='ff_menu_count_event';
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),6000);
    try{
      const r=await fetch(FF_API.replace(/ff_public_menu_live$/,name),{
        method:'POST',headers:{apikey:FF_PUBLIC_KEY,'Content-Type':'application/json'},
        body:JSON.stringify(body),cache:'no-store',keepalive:write,redirect:'error',
        credentials:'omit',signal:controller.signal
      });
      // The count RPC returns void. A generic success page or 202 cannot retire an event.
      // A queued or partial read cannot establish a fresh counter snapshot.
      if(write&&!r.ok&&!r.redirected&&r.status===400){
        // Only the exact server pause/ceiling error is a terminal rejection.
        // Other failures (including missing totals) remain retryable until TTL.
        let error;try{error=await r.json()}catch{}
        if(error?.code==='55000'&&error.message==='menu activity unavailable')return 'discard';
      }
      if(!r.ok||r.redirected||r.status!==(write?204:200))throw Error('metric RPC');
      // Keep the deadline active through the counter response body as well.
      if(!write)return await r.json();
    }finally{clearTimeout(deadline)}
  };
  // One bounded drain per tab; no parallel fan-out or autonomous retry timer.
  // Failures retain the original anonymous IDs. Repeated UI/network events
  // cannot bypass the monotonic backoff. Counter reads remain independent.
  const batchLimit=8;
  const writeBackoff=new Map(['visit','confirmed_order'].map(kind=>[kind,{failures:0,retryAt:0}]));
  let readFailures=0,readRetryAt=0;
  const retryDelay=n=>Math.min(60000,2000*2**Math.min(n-1,5));
  const enqueue=(kind,eventId)=>{const e={kind,id:eventId,box};if(!valid(e))return;pending();if(wasAccepted(e))return;remember(e);persist(queue.get(eventKey(e)));pending();void flush();};
  let busy=false,again=false,hasSnapshot=false;
  async function drain(){
    if(document.hidden)return;
    let attempted=0;
    for(const e of pending()){
      if(document.hidden||attempted>=batchLimit)return;
      // A peer can acknowledge the next row while the previous fetch is pending.
      if(!fresh(e.created)){acknowledge(e);continue;}
      if(retired(e))continue;
      const backoff=writeBackoff.get(e.kind);
      if(!backoff||performance.now()<backoff.retryAt)continue;
      attempted++;
      try{
        const result=await rpc('ff_menu_count_event',{p_kind:e.box===true?'box:'+e.kind:e.kind,p_event_id:e.id});
        acknowledge(e);
        if(result==='discard'){
          backoff.failures=Math.min(backoff.failures+1,6);
          backoff.retryAt=performance.now()+retryDelay(backoff.failures);
        }else{backoff.failures=0;backoff.retryAt=0;}
      }catch{
        backoff.failures=Math.min(backoff.failures+1,6);
        backoff.retryAt=performance.now()+retryDelay(backoff.failures);
      }
    }
  }
  const counterStatus=document.getElementById('ffCounterStatus');
  async function flush(){
    if(busy){again=true;return;}busy=true;
    try{
      await drain();
      if(document.hidden||performance.now()<readRetryAt)return;
      const data=await rpc('ff_menu_read_counters',{});
      const fields=[['visit','ffVisitCount'],['confirmed_order','ffConfirmedCount']];
      if(!fields.every(([key])=>Number.isSafeInteger(data?.[key])&&data[key]>=0))throw Error('invalid counter snapshot');
      const fmt=new Intl.NumberFormat('en-US');
      for(const [key,element] of fields)document.getElementById(element).textContent=fmt.format(data[key]);
      hasSnapshot=true;readFailures=0;readRetryAt=0;
      counterStatus.textContent='آخر قراءة ناجحة: '+new Intl.DateTimeFormat('ar-YE',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
    }catch{readFailures=Math.min(readFailures+1,6);readRetryAt=performance.now()+retryDelay(readFailures);counterStatus.textContent=hasSnapshot?'تعذر التحديث؛ تظهر آخر قراءة ناجحة.':'العدادات غير متاحة حاليًا.';}finally{busy=false;if(again){again=false;void flush();}}
  }
  const toggle=document.getElementById('ffCounterToggle'),panel=document.getElementById('ffCounterPanel');
  toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));panel.classList.toggle('hidden',!open);if(open)flush();});
  if(window.lucide)window.lucide.createIcons();
  window.FFMenuMetrics={newOrderId:id,confirmOrder:eventId=>enqueue('confirmed_order',eventId)};
  let visitId=null;try{visitId=sessionStorage.getItem(sessionKey);}catch{}
  // An existing session ID must not be re-enqueued with a new creation time
  // after acceptance, explicit rejection, or expiry. Its pending row (if any)
  // is already loaded by pending(). New sessions still create one visit.
  if(!validId(visitId)){
    visitId=id();if(visitId)try{sessionStorage.setItem(sessionKey,visitId);}catch{}
    if(visitId)enqueue('visit',visitId);else flush();
  }else flush();
  window.addEventListener('online',flush);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)flush();});
  setInterval(()=>{if(!document.hidden)flush();},60000);
})();
