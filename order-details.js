/* Fresh Fries — complete only missing order details before WhatsApp. */
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const options=id=>[...byId(id).querySelectorAll('button')];
  const value=id=>byId(id).value.trim();
  const required=(type)=>type==='توصيل'?['customerPhone','customerAddress']:type==='حجز'?['customerPhone','recipientName']:[];
  const fieldNames={customerPhone:'رقم التواصل',recipientName:'اسم المستلم',customerAddress:'العنوان'};
  const branches=options('branchSelector').map(b=>b.dataset.branch);
  const types=options('orderTypeSelector').map(b=>b.dataset.type);
  const inputClass='w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-brand-red/30';
  document.body.insertAdjacentHTML('beforeend',`
  <div id="ffMissingOrderModal" class="hidden fixed inset-0 z-[80] flex items-center justify-center bg-black/65 p-3" role="dialog" aria-modal="true" aria-labelledby="ffMissingOrderTitle">
    <form id="ffMissingOrderForm" class="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl space-y-4" novalidate>
      <h2 id="ffMissingOrderTitle" class="text-lg font-extrabold text-center text-stone-900">استكمال بيانات الطلب</h2>
      <p class="text-xs text-center text-stone-500">أكمل البيانات الناقصة ثم اضغط اعتماد للانتقال إلى واتساب.</p>
      <div id="ffMissingOrderFields" class="space-y-3"></div>
      <p id="ffMissingOrderError" role="alert" class="hidden text-xs text-brand-red font-bold"></p>
      <button type="submit" class="w-full rounded-xl bg-brand-red text-white px-4 py-3 font-extrabold">اعتماد</button>
      <button id="ffMissingOrderCancel" type="button" class="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 font-bold text-stone-700">إلغاء</button>
    </form>
  </div>`);
  const modalId='ffMissingOrderModal', form=byId('ffMissingOrderForm'), fields=byId('ffMissingOrderFields');
  let draft={}, opener=null;
  function error(msg){const e=byId('ffMissingOrderError');e.textContent=msg;e.classList.toggle('hidden',!msg);}
  function addField(key,title,choices){
    const wrap=document.createElement('div');wrap.className='space-y-1';
    const label=document.createElement('label');label.htmlFor='ffMissing_'+key;label.className='block text-sm font-extrabold text-stone-700';label.textContent=title;
    const input=document.createElement(choices?'select':'input');input.id=label.htmlFor;input.className=inputClass;input.dataset.key=key;
    if(choices){
      const placeholder=new Option('اختر…','');input.add(placeholder);
      for(const choice of choices)input.add(new Option(choice,choice));
    }else{
      input.type=key==='customerPhone'?'tel':'text';input.dir=key==='customerPhone'?'ltr':'auto';input.maxLength=key==='customerPhone'?30:300;input.autocomplete=key==='customerPhone'?'tel':key==='recipientName'?'name':'street-address';
    }
    input.value=draft[key]||'';
    input.addEventListener('input',()=>{draft[key]=input.value;error('');});
    if(key==='orderType')input.addEventListener('change',render);
    wrap.append(label,input);fields.append(wrap);
  }
  function eligibleBranches(){return branches.filter(b=>Object.keys(state.cart).every(id=>!ffIsOffer(id)||ffOffers.get(id)?.branches.includes(b)));}
  function render(){
    fields.replaceChildren();
    if(!branches.includes(state.branch))addField('branch','اختر الفرع',eligibleBranches());
    if(!types.includes(state.orderType))addField('orderType','نوع الخدمة',types);
    for(const key of required(state.orderType||draft.orderType))if(!value(key))addField(key,fieldNames[key]);
  }
  function close(){closeModal(modalId);opener?.focus?.({preventScroll:true});}
  function openIfMissing(){
    const missing=!branches.includes(state.branch)||!types.includes(state.orderType)||required(state.orderType).some(k=>!value(k));
    if(!missing)return false;
    draft={};opener=document.activeElement;error('');render();openModal(modalId);fields.querySelector('select,input')?.focus();return true;
  }
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const branch=state.branch||draft.branch, type=state.orderType||draft.orderType;
    const fail=(key,msg)=>{error(msg);byId('ffMissing_'+key)?.focus();};
    if(!eligibleBranches().includes(branch)){fail('branch','اختر فرعاً متاحاً لجميع العروض المختارة.');return;}
    if(!types.includes(type)){fail('orderType','حدد نوع الخدمة.');return;}
    for(const key of required(type))if(!(value(key)||String(draft[key]||'').trim())){fail(key,'يرجى إدخال '+fieldNames[key]+'.');return;}
    if(state.branch!==branch){options('branchSelector').find(b=>b.dataset.branch===branch)?.click();if(state.branch!==branch){error('تعذر تحديد الفرع، تحقق من العرض ثم حاول مجدداً.');return;}}
    if(state.orderType!==type)options('orderTypeSelector').find(b=>b.dataset.type===type)?.click();
    for(const key of required(type))if(!value(key)){const input=byId(key);input.value=String(draft[key]||'').trim();input.dispatchEvent(new Event('input',{bubbles:true}));}
    close();
    byId('sendWhatsAppBtn').click();
  });
  byId('ffMissingOrderCancel').addEventListener('click',close);
  byId(modalId).addEventListener('click',e=>{if(e.target.id===modalId)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!byId(modalId).classList.contains('hidden'))close();});
  window.FFOrderDetails={openIfMissing};
})();
