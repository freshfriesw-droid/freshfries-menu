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
      <div><div class="text-xs font-bold text-stone-500">الطلبات المنفذة</div><div id="ffConfirmedCount" class="text-2xl font-extrabold text-brand-red tabular-nums">—</div></div>
    </div><p class="mt-2 text-[10px] text-stone-500">إحصائيات تراكمية · يحتسب التوصيل والحجز عند الإرسال والمحلي عند توليد الكود بنجاح؛ لا يعني ذلك تأكيد الاستلام أو الدفع</p>
    </div>
  </section>`);
  const queueKey='ff_menu_metrics_pending_v1', sessionKey='ff_menu_visit_id_v1';
  const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const id=()=>globalThis.crypto?.randomUUID?.()||null;
  const valid=e=>e&&['visit','confirmed_order'].includes(e.kind)&&validId(e.id);
  let queue=[];try{const q=JSON.parse(localStorage.getItem(queueKey)||'[]');if(Array.isArray(q))queue=q.filter(valid).slice(-100);}catch{}
  const save=()=>{try{localStorage.setItem(queueKey,JSON.stringify(queue));}catch{}};
  const rpc=async(name,body)=>{const options={method:'POST',headers:{apikey:FF_PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',keepalive:name==='ff_menu_count_event'};if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')options.signal=AbortSignal.timeout(6000);const r=await fetch(FF_API.replace(/ff_public_menu_live$/,name),options);if(!r.ok)throw Error('metric RPC');return r;};
  const inFlight=new Map();
  function sendEvent(e){
    const k=e.kind+':'+e.id;
    if(inFlight.has(k))return inFlight.get(k);
    const task=rpc('ff_menu_count_event',{p_kind:e.kind,p_event_id:e.id}).then(()=>{queue=queue.filter(q=>q.kind!==e.kind||q.id!==e.id);save();}).finally(()=>inFlight.delete(k));
    inFlight.set(k,task);return task;
  }
  const enqueue=(kind,eventId)=>{const e={kind,id:eventId};if(!valid(e))return;if(!queue.some(q=>q.kind===kind&&q.id===eventId)){queue.push(e);queue=queue.slice(-100);save();}void sendEvent(e).then(()=>flush(),()=>{});};
  let busy=false,again=false;
  async function flush(){
    if(busy){again=true;return;}busy=true;
    try{
      await Promise.allSettled([...queue].map(sendEvent));
      const data=await (await rpc('ff_menu_read_counters',{})).json();
      const fmt=new Intl.NumberFormat('en-US');
      for(const [key,element] of [['visit','ffVisitCount'],['confirmed_order','ffConfirmedCount']]){const n=data?.[key];if(Number.isSafeInteger(n)&&n>=0)document.getElementById(element).textContent=fmt.format(n);}
    }catch{}finally{busy=false;if(again){again=false;void flush();}}
  }
  const toggle=document.getElementById('ffCounterToggle'),panel=document.getElementById('ffCounterPanel');
  toggle.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));panel.classList.toggle('hidden',!open);if(open)flush();});
  if(window.lucide)window.lucide.createIcons();
  window.FFMenuMetrics={newOrderId:id,confirmOrder:eventId=>enqueue('confirmed_order',eventId)};
  let visitId=null;try{visitId=sessionStorage.getItem(sessionKey);}catch{}
  if(!validId(visitId)){visitId=id();if(visitId)try{sessionStorage.setItem(sessionKey,visitId);}catch{}}
  if(visitId)enqueue('visit',visitId);else flush();
  window.addEventListener('online',flush);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)flush();});
  setInterval(()=>{if(!document.hidden)flush();},60000);
})();
