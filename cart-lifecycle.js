/* Fresh Fries V14 — confirmed cart lifecycle */
(() => {
  'use strict';
  if (typeof FF360_ITEMS_MODE !== 'undefined' && FF360_ITEMS_MODE) return;
  const key = 'fresh_fries_whatsapp_pending_v1';
  const byId = id => document.getElementById(id);
  const sort = o => Object.fromEntries(Object.keys(o || {}).sort().map(k => [k, o[k] && typeof o[k] === 'object' ? sort(o[k]) : o[k]]));
  const signature = () => JSON.stringify([sort(state.cart), sort(state.itemAddons), sort(state.itemOnion)]);
  let pending = null, mode = '', confirmationSignature = '';
  try { pending = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_) {}
  if (!pending || typeof pending.signature !== 'string' || !Number.isFinite(pending.created)) pending = null;
  const controls = byId('sendWhatsAppBtn').parentElement;
  controls.insertAdjacentHTML('beforeend', `
    <div id="ffPendingOrder" class="hidden rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center space-y-2" role="status">
      <p class="text-sm font-extrabold text-stone-800">هل تريد بدء طلب جديد؟</p>
      <p class="text-xs text-stone-600">تم اعتماد الطلب في العداد. يمكنك الاحتفاظ بالسلة.</p>
      <button id="ffReviewSentBtn" type="button" class="w-full rounded-xl bg-brand-red text-white px-3 py-2.5 text-sm font-extrabold">بدء طلب جديد</button>
    </div>
    <button id="ffClearBottomBtn" type="button" class="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-red-200 bg-white text-brand-red text-sm font-extrabold hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed">
      <i data-lucide="trash-2" class="w-4 h-4"></i><span>إفراغ السلة</span>
    </button>`);
  document.body.insertAdjacentHTML('beforeend', `
    <div id="ffCartConfirm" class="hidden fixed inset-0 z-[80] flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true" aria-labelledby="ffCartConfirmTitle">
      <div class="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl space-y-4 text-center">
        <div class="mx-auto w-12 h-12 rounded-full bg-red-50 text-brand-red flex items-center justify-center"><i data-lucide="shopping-bag" class="w-6 h-6"></i></div>
        <h2 id="ffCartConfirmTitle" class="text-lg font-extrabold text-stone-900"></h2>
        <p id="ffCartConfirmText" class="text-sm text-stone-600 leading-relaxed"></p>
        <button id="ffCartConfirmYes" type="button" class="w-full rounded-xl bg-brand-red text-white px-4 py-3 font-extrabold text-sm"></button>
        <button id="ffCartConfirmNo" type="button" class="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 font-extrabold text-sm text-stone-800">الاحتفاظ بالسلة</button>
      </div>
    </div>`);
  function forgetPending() {
    pending = null;
    try { sessionStorage.removeItem(key); } catch (_) {}
  }
  function hidePrompt() {
    if (mode) closeModal('ffCartConfirm');
    mode = ''; confirmationSignature = '';
  }
  function sync() {
    const count = getCartStats().count;
    if (pending && (!count || pending.signature !== signature())) {
      forgetPending();
      if (mode === 'sent') hidePrompt();
    }
    byId('ffPendingOrder').classList.toggle('hidden', !pending || !count);
    byId('ffClearBottomBtn').disabled = !count;
  }
  function prompt(kind) {
    sync();
    if (!getCartStats().count || (kind === 'sent' && !pending)) return;
    if (mode || ffDialogOpen()) return;
    mode = kind;
    confirmationSignature = signature();
    byId('ffCartConfirmTitle').textContent = kind === 'sent' ? 'هل تريد بدء طلب جديد؟' : 'هل تريد إفراغ السلة بالكامل؟';
    byId('ffCartConfirmText').textContent = kind === 'sent' ? 'تم احتساب الطلب. يمكنك إفراغ السلة لبدء طلب جديد أو الاحتفاظ بها لإعادة الإرسال أو عرض الكود.' : 'سيتم حذف جميع الأصناف والإضافات وملاحظات الطلب وإلغاء تحديد الفرع ونوع الخدمة. لن يُرسل أي طلب.';
    byId('ffCartConfirmYes').textContent = kind === 'sent' ? 'نعم، بدء طلب جديد' : 'نعم، إفراغ السلة';
    openModal('ffCartConfirm');
  }
  function clearConfirmed() {
    if (!mode) return;
    const sent = mode === 'sent';
    if (confirmationSignature !== signature() || (sent && (!pending || pending.signature !== signature()))) {
      hidePrompt(); forgetPending(); sync(); showToast('تغيرت السلة؛ راجع طلبك قبل الإفراغ'); return;
    }
    hidePrompt(); forgetPending();
    window.FFOfferLifecycle?.clearPending();
    Object.keys(state.cart).forEach(removeLine);
    state.cart = {}; state.itemAddons = {}; state.itemOnion = {};
    state.branch = ''; state.orderType = ''; ffRenderOfferList();
    state.editingAddonItemId = null; state.draftAddons = {}; state.draftOnion = 'بصل عادي';
    activeAssignItemId = null;
    byId('orderNotes').value = '';
    saveState(); renderMenu(); renderOrderSummaryAndBar(); sync();
    showToast(sent ? 'تم إفراغ السلة، يمكنك بدء طلب جديد' : 'تم إفراغ السلة');
  }
  function keep() {
    if (mode === 'sent' && pending) {
      pending.dismissed = true;
      try { sessionStorage.setItem(key, JSON.stringify(pending)); } catch (_) {}
    }
    hidePrompt(); sync();
  }
  function recordOrder(channel = 'whatsapp') {
    if (!getCartStats().count) return;
    const sig = signature();
    const metricId = pending?.signature === sig && pending.metricId ? pending.metricId : window.FFMenuMetrics?.newOrderId();
    pending = {signature: sig, created: Date.now(), metricId, dismissed: channel === 'local'};
    try { sessionStorage.setItem(key, JSON.stringify(pending)); } catch (_) {}
    // WhatsApp: after validation. Local: after successful QR rendering.
    if (metricId) window.FFMenuMetrics?.confirmOrder(metricId);
    sync();
  }
  function onReturn() {
    if (document.hidden || !pending) return;
    // Return is only for optional cart clearing; it does not change the counter.
    sync();
    if (pending && !pending.dismissed) prompt('sent');
  }
  function cancelOnEdit() {
    if (!pending) return;
    forgetPending();
    if (mode === 'sent') hidePrompt();
    sync();
  }
  byId('ffClearBottomBtn').addEventListener('click', () => prompt('clear'));
  byId('ffReviewSentBtn').addEventListener('click', () => prompt('sent'));
  byId('ffCartConfirmYes').addEventListener('click', clearConfirmed);
  byId('ffCartConfirmNo').addEventListener('click', keep);
  byId('ffCartConfirm').addEventListener('click', e => { if (e.target.id === 'ffCartConfirm') keep(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && mode) keep(); });
  ['customerPhone','recipientName','customerAddress','orderNotes'].forEach(id => byId(id).addEventListener('input', cancelOnEdit));
  ['branchSelector','orderTypeSelector'].forEach(id => byId(id).addEventListener('click', e => { if (e.target.closest('button')) cancelOnEdit(); }));
  document.addEventListener('ffPaymentChanged', cancelOnEdit);
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  window.addEventListener('pageshow', onReturn);
  window.FFCartLifecycle = {sync, recordOrder, beforeWhatsApp: () => recordOrder('whatsapp'), requestClear: () => prompt('clear')};
  sync();
  if (window.lucide) window.lucide.createIcons();
  if (pending) setTimeout(onReturn, 0);
})();
