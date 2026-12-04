/* Fresh Fries — complete only missing order details before WhatsApp. */
(() => {
  'use strict';
  if (typeof FF360_ITEMS_MODE !== 'undefined' && FF360_ITEMS_MODE) return;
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
      <p class="text-xs text-center text-stone-500">أكمل البيانات الناقصة ثم اضغط اعتماد لإتمام الطلب حسب نوع الخدمة.</p>
      <div id="ffMissingOrderFields" class="space-y-3"></div>
      <p id="ffMissingOrderError" role="alert" class="hidden text-xs text-brand-red font-bold"></p>
      <button type="submit" class="w-full rounded-xl bg-brand-red text-white px-4 py-3 font-extrabold">اعتماد</button>
      <button id="ffMissingOrderCancel" type="button" class="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 font-bold text-stone-700">إلغاء</button>
    </form>
  </div>`);
  const modalId='ffMissingOrderModal', form=byId('ffMissingOrderForm'), fields=byId('ffMissingOrderFields');

  // Payment destination is determined by service, never by a stale selection.
  const payDestinations={
    'شارع القاهرة':{jeeb:[['الفترة الأولى – الكاشير أحمد محفوظ','5540771'],['الفترة الثانية – الكاشير رضوان اليتيم','5540773']],kuraimi:[['الفترة الأولى – الكاشير أحمد محفوظ','1122200#1'],['الفترة الثانية – الكاشير رضوان اليتيم','1122200#2']]},
    'سام مول':{jeeb:[['','5540772']],kuraimi:[['','1122200#3']]},
    'شارع الخمسين':{jeeb:[['','554077']],kuraimi:[['الكاشير محمد الخطيب','1122200#4'],['الكاشير عاهد السالمي','1122200#6']]},
    central:{jeeb:[['','5540774']],kuraimi:[['','1122200#5']]}
  };
  const payValid=(b,t)=>branches.includes(b)&&types.includes(t);
  function payChoices(b,t){
    if(!payValid(b,t))return [];
    const local=t==='محلي', dest=local?payDestinations[b]:payDestinations.central;
    if(!dest)return [];
    return [{code:'cash',label:local?'كاش (دفع نقدي)':'دفع عند الاستلام',rows:[]},
      {code:'jeeb',label:'محفظة جيب',rows:dest.jeeb},
      {code:'kuraimi',label:'حاسب الكريمي',rows:dest.kuraimi}];
  }
  let payCode='',payContext='';
  const payKey=(b,t)=>JSON.stringify([b,t]);
  const payFind=(b,t,code)=>payChoices(b,t).find(x=>x.code===code);
  const payOptionLabel=x=>x.label+(x.rows.length?' — '+x.rows.map(([period,num])=>num+(period?' ('+period+')':'')).join(' / '):'');
  const paymentWrap=document.createElement('div');
  paymentWrap.className='sm:col-span-2 rounded-2xl border border-stone-200 bg-white p-3 space-y-2';
  paymentWrap.id='ffPaymentWrap';
  paymentWrap.innerHTML='<label for="ffPaymentMethod" class="block text-sm font-extrabold text-stone-800">طريقة الدفع <span class="text-brand-red">*</span></label><select id="ffPaymentMethod" class="'+inputClass+'"></select><div id="ffPaymentAccounts" class="space-y-2" aria-live="polite"></div>';
  byId('orderTypeSelector').parentElement.after(paymentWrap);
  const paySelect=byId('ffPaymentMethod'),payAccounts=byId('ffPaymentAccounts');
  function makePayOptions(select,b,t,code){
    select.replaceChildren(new Option(payValid(b,t)?'اختر طريقة الدفع…':'حدد الفرع ونوع الطلب أولاً',''));
    for(const x of payChoices(b,t))select.add(new Option(payOptionLabel(x),x.code));
    select.disabled=!payValid(b,t);
    select.value=payFind(b,t,code)?code:'';
  }
  function showPayAccounts(b,t,code,target=payAccounts){
    target.replaceChildren();
    const x=payFind(b,t,code);
    if(!x||!x.rows.length)return;
    const title=document.createElement('p');
    title.className='text-xs font-extrabold text-stone-700';
    title.textContent=t==='محلي'?'حسابات الفرع: '+b:'حساب خدمة العملاء المركزية';
    target.append(title);
    for(const [period,num] of x.rows){
      const row=document.createElement('div');
      row.className='flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-100 p-2';
      const label=document.createElement('span');label.className='text-xs font-bold text-stone-700';label.textContent=period||x.label;
      const number=document.createElement('b');number.dir='ltr';number.className='text-brand-red text-base tabular-nums';number.textContent=num;
      const copy=document.createElement('button');copy.type='button';copy.className='inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-2 text-xs font-bold text-white';copy.setAttribute('aria-label','نسخ الرقم '+num);copy.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V5a2 2 0 0 1 2-2h11v1"/></svg><span>نسخ الرقم</span>';copy.addEventListener('click',()=>copyText(num,'تم نسخ رقم الدفع'));
      row.append(label,number,copy);target.append(row);
    }
    const note=document.createElement('p');note.className='text-xs text-stone-600';
    note.textContent=(t==='محلي'&&x.rows.length>1?'تأكد من اسم الكاشير الحالي قبل التحويل. ':'')+'اختيار طريقة الدفع لا يعني تأكيد التحويل؛ يتم التحقق من الدفع لدى المطعم'+((t==='توصيل'||t==='حجز')?'، أو إرفاق إشعار التحويل مع رسالة الطلب عبر واتساب.':'.');
    target.append(note);
  }
  function syncPayment(){
    const b=state.branch,t=state.orderType,key=payKey(b,t);
    if(key!==payContext||!getCartStats().count){payCode='';payContext=key;}
    makePayOptions(paySelect,b,t,payCode);showPayAccounts(b,t,payCode);
  }
  function setPayment(code){
    syncPayment();
    if(!payFind(state.branch,state.orderType,code))return false;
    const changed=payCode!==code;payCode=code;
    makePayOptions(paySelect,state.branch,state.orderType,payCode);showPayAccounts(state.branch,state.orderType,payCode);
    if(changed)document.dispatchEvent(new Event('ffPaymentChanged'));
    return true;
  }
  const currentPayment=()=>payContext===payKey(state.branch,state.orderType)&&getCartStats().count?payFind(state.branch,state.orderType,payCode):undefined;
  paySelect.addEventListener('change',()=>{const code=paySelect.value;if(!code){payCode='';syncPayment();document.dispatchEvent(new Event('ffPaymentChanged'));return;}setPayment(code);});
  const originalRender=renderOrderSummaryAndBar;
  renderOrderSummaryAndBar=function(...args){const out=originalRender.apply(this,args);syncPayment();return out;};
  const originalMessage=buildFormattedOrderMessage;
  buildFormattedOrderMessage=function(...args){
    const msg=originalMessage.apply(this,args),x=currentPayment();
    if(!x)return msg;
    return msg+'\n💳 طريقة الدفع: '+x.label+(x.rows.length?' — '+x.rows.map(([period,num])=>num+(period?' ('+period+')':'')).join(' / ')+' (بانتظار التحقق من التحويل)':'');
  };
  const originalValidate=validateBeforeAction;
  validateBeforeAction=function(...args){
    if(!originalValidate.apply(this,args))return false;
    if(!currentPayment()){showToast('يرجى تحديد طريقة الدفع');paySelect.focus();return false;}
    return true;
  };
  syncPayment();
  window.FFPayment={current:currentPayment,choices:payChoices};

  let draft={}, opener=null;
  function error(msg){const e=byId('ffMissingOrderError');e.textContent=msg;e.classList.toggle('hidden',!msg);}
  function addField(key,title,choices){
    const wrap=document.createElement('div');wrap.className='space-y-1';
    const label=document.createElement('label');label.htmlFor='ffMissing_'+key;label.className='block text-sm font-extrabold text-stone-700';label.textContent=title;
    const input=document.createElement(choices?'select':'input');input.id=label.htmlFor;input.className=inputClass;input.dataset.key=key;
    if(choices){
      const placeholder=new Option('اختر…','');input.add(placeholder);
      for(const choice of choices)input.add(typeof choice==='string'?new Option(choice,choice):new Option(payOptionLabel(choice),choice.code));
    }else{
      input.type=key==='customerPhone'?'tel':'text';input.dir=key==='customerPhone'?'ltr':'auto';input.maxLength=key==='customerPhone'?30:300;input.autocomplete=key==='customerPhone'?'tel':key==='recipientName'?'name':'street-address';
    }
    input.value=draft[key]||'';
    input.addEventListener('input',()=>{draft[key]=input.value;error('');});
    if(key==='orderType'||key==='branch')input.addEventListener('change',()=>{draft.payment='';render();});
    wrap.append(label,input);fields.append(wrap);
    if(key==='payment'){
      const preview=document.createElement('div');preview.id='ffMissingPaymentAccounts';preview.className='space-y-2';preview.setAttribute('aria-live','polite');wrap.append(preview);
      const syncDraftPayment=()=>{draft.payment=input.value;showPayAccounts(state.branch||draft.branch,state.orderType||draft.orderType,draft.payment,preview);};
      input.addEventListener('change',syncDraftPayment);syncDraftPayment();
    }
  }
  function eligibleBranches(){return branches.filter(b=>Object.keys(state.cart).every(id=>!ffIsOffer(id)||ffOffers.get(id)?.branches.includes(b)));}
  function render(){
    fields.replaceChildren();
    if(!branches.includes(state.branch))addField('branch','اختر الفرع',eligibleBranches());
    if(!types.includes(state.orderType))addField('orderType','نوع الخدمة',types);
    for(const key of required(state.orderType||draft.orderType))if(!value(key))addField(key,fieldNames[key]);
    const b=state.branch||draft.branch,t=state.orderType||draft.orderType;
    if(!currentPayment()&&payValid(b,t))addField('payment','طريقة الدفع',payChoices(b,t));
  }
  function close(){closeModal(modalId);opener?.focus?.({preventScroll:true});}
  function openIfMissing(){
    const missing=!branches.includes(state.branch)||!types.includes(state.orderType)||required(state.orderType).some(k=>!value(k))||!currentPayment();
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
    const selected=currentPayment()?.code||draft.payment;
    if(!payFind(branch,type,selected)){fail('payment','حدد طريقة الدفع.');return;}
    if(state.branch!==branch){options('branchSelector').find(b=>b.dataset.branch===branch)?.click();if(state.branch!==branch){error('تعذر تحديد الفرع، تحقق من العرض ثم حاول مجدداً.');return;}}
    if(state.orderType!==type)options('orderTypeSelector').find(b=>b.dataset.type===type)?.click();
    for(const key of required(type))if(!value(key)){const input=byId(key);input.value=String(draft[key]||'').trim();input.dispatchEvent(new Event('input',{bubbles:true}));}
    if(!setPayment(selected)){error('تعذر تحديد طريقة الدفع؛ حاول مجدداً.');return;}
    close();
    byId('sendWhatsAppBtn').click();
  });
  byId('ffMissingOrderCancel').addEventListener('click',close);
  byId(modalId).addEventListener('click',e=>{if(e.target.id===modalId)close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!byId(modalId).classList.contains('hidden'))close();});
  window.FFOrderDetails={openIfMissing};
})();

//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));


/* Fresh Fries — distinct offers + local QR order card (no WhatsApp, no personal contact data). */
(() => {
  'use strict';
  if (typeof FF360_ITEMS_MODE !== 'undefined' && FF360_ITEMS_MODE) return;
  const byId=id=>document.getElementById(id);
  const isLocal=()=>/محلي|داخل المطعم/.test(String(state.orderType||''));
  const prefix='#ff-local-v1=';
  const send=byId('sendWhatsAppBtn');
  const oldLabel=send.querySelector('span')?.textContent || 'إرسال الطلب عبر واتساب';
  const style=document.createElement('style');
  style.textContent=
    '#categoryTabs [data-cat="offers"]{background:linear-gradient(120deg,#910b12,#dc1827 70%,#b70e19)!important;color:#fff!important;border:2px solid #f7c45a!important;box-shadow:0 3px 12px #ad121b33;font-weight:900;position:relative}'+
    '#categoryTabs [data-cat="offers"]::before{content:"✦";color:#ffe08a;margin-inline-end:5px}'+
    '#categoryTabs [data-cat="offers"][class*="bg-brand-red"]{outline:2px solid #991b1b;outline-offset:2px}'+
    '#sec-offers{background:linear-gradient(135deg,#fff5ed,#fff,#fff0d3)!important;border:2px solid #d91f2b!important;box-shadow:0 5px 20px #981b1b19!important}'+
    '#sec-offers>div:first-child{background:linear-gradient(110deg,#9e111b,#db1726);padding:12px!important;border-radius:15px;color:white;border:0!important}'+
    '#sec-offers>div:first-child h2{color:white!important}'+
    'body[data-ff-local="1"] #sendWhatsAppBtn{background:#bd1824!important;color:white!important}'+
    'body[data-ff-local="1"] #copyOrderBtn,body[data-ff-local="1"] #shareOrderBtn,body[data-ff-local="1"] #phoneFieldWrap{display:none!important}'+
    '#ffLocalCard{position:fixed;inset:0;z-index:9999;background:#141414d9;display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit}'+
    '#ffLocalCard[hidden]{display:none!important}#ffLocalCard article{width:min(100%,440px);max-height:94dvh;overflow:auto;border-radius:22px;background:#fff;color:#222;padding:20px;box-shadow:0 12px 45px #0006}'+
    '#ffLocalCard h2{font-size:1.3rem;font-weight:900;text-align:center;color:#b91524;margin:0 0 8px}#ffLocalCard p{font-size:13px;line-height:1.6;margin:6px 0}'+
    '#ffLocalCard canvas{display:block;width:min(100%,310px);height:auto;image-rendering:pixelated;margin:12px auto;background:#fff}'+
    '#ffLocalCard .ffline{border-bottom:1px solid #ddd;padding:9px 0;font-size:14px;overflow-wrap:anywhere}#ffLocalCard .ffline small{display:block;color:#555;padding-inline-start:12px}'+
    '#ffLocalCard .fftotal{font-size:20px;font-weight:900;color:#b91524;padding:10px 0;text-align:center}'+
    '#ffLocalCard button{width:100%;padding:12px;border-radius:12px;font-weight:800;margin-top:8px;background:#b91524;color:#fff;border:0}'+
    '#ffLocalCard button.ffsecondary{background:#f2f2f2;color:#242424;border:1px solid #ddd}'+
    '#ffLocalCard .ffnotice{background:#fff4dc;color:#713f12;padding:9px;border-radius:9px}';
  document.head.append(style);
  const modal=document.createElement('div');
  modal.id='ffLocalCard';modal.hidden=true;modal.classList.add('hidden');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  const panel=document.createElement('article');modal.append(panel);document.body.append(modal);
  let priorOverflow='',priorFocus=null, busy=false;
  function el(tag,txt,cls,parent=panel){
    const node=document.createElement(tag);if(txt!==null)node.textContent=txt;if(cls)node.className=cls;parent.append(node);return node;
  }
  function button(txt,fn,secondary=false){const b=el('button',txt,secondary?'ffsecondary':'');b.type='button';b.addEventListener('click',fn);return b;}
  function open(){
    if(modal.hidden){priorOverflow=document.body.style.overflow;priorFocus=document.activeElement;}
    modal.hidden=false;modal.classList.remove('hidden');document.body.style.overflow='hidden';
  }
  function close(){
    modal.hidden=true;modal.classList.add('hidden');document.body.style.overflow=priorOverflow;priorFocus?.focus?.({preventScroll:true});if(!ffDialogOpen(true)&&Date.now()-ffSyncedAt>60000&&!ffSyncPending)void ffRefresh();
  }
  function sync(){
    const local=isLocal();
    document.body.dataset.ffLocal=local?'1':'0';
    const span=send.querySelector('span');const label=local?'توليد كود الطلب المحلي':oldLabel;
    if(span && span.textContent!==label)span.textContent=label;
    const icon=send.querySelector('[data-lucide],svg');
    const wanted=local?'qr-code':'send';
    if(icon&&icon.getAttribute('data-lucide')!==wanted&&icon.getAttribute('data-ff-local-icon')!==wanted){
      const i=document.createElement('i');i.setAttribute('data-lucide',wanted);i.setAttribute('data-ff-local-icon',wanted);i.className='w-4 h-4';icon.replaceWith(i);window.lucide?.createIcons();
    }
  }
  const observe=new MutationObserver(sync);
  observe.observe(byId('orderTypeSelector'),{attributes:true,childList:true,subtree:true,attributeFilter:['class','data-type']});
  byId('orderTypeSelector').addEventListener('click',()=>queueMicrotask(sync));
  sync();
  const money=n=>new Intl.NumberFormat('en-US').format(n)+' ريال';
  const validMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  const validQty=n=>Number.isSafeInteger(n)&&n>0&&n<=999;
  const validText=(s,max)=>typeof s==='string'&&s.length<=max;
  function totalOf(p){return p[2].reduce((sum,line)=>sum+line[1]*line[2]+line[3].reduce((n,a)=>n+a[1]*a[2],0),0);}
  function checked(p){
    if(!Array.isArray(p)||![5,6].includes(p.length)||!validText(p[0],80)||!Number.isSafeInteger(p[1])||!Array.isArray(p[2])||p[2].length===0||p[2].length>200||!validText(p[3],500)||!validText(p[4],30))throw Error('invalid order');
    if(![...byId('branchSelector').querySelectorAll('button')].some(b=>b.dataset.branch===p[0]))throw Error('invalid branch');
    for(const l of p[2]){
      if(!Array.isArray(l)||l.length!==5||!validText(l[0],1000)||!validQty(l[1])||!validMoney(l[2])||!Array.isArray(l[3])||l[3].length>30||!validText(l[4],40))throw Error('invalid line');
      for(const a of l[3])if(!Array.isArray(a)||a.length!==3||!validText(a[0],150)||!Number.isSafeInteger(a[1])||a[1]<1||a[1]>99*l[1]||!validMoney(a[2]))throw Error('invalid addon');
    }
    if(p.length===6&&!window.FFPayment.choices(p[0],'محلي').some(x=>x.code===p[5]))throw Error('invalid payment');
    if(!validMoney(totalOf(p)))throw Error('invalid total');return p;
  }
  function snapshot(existingReference=null,createdAt=Date.now()){
    const rows=groupedCartEntries().map(({item,qty,addons,onion})=>{
      return [String(item.fullTitle||item.name)+(item.offer&&Array.isArray(item.items)?' — '+item.items.map(i=>i.qty+' × '+i.name).join('، '):''),qty,Number(item.price),
        addons.map(a=>[String(a.name),Number(a.count),Number(a.price)]),
        String(onion)];
    });
    const notes=byId('orderNotes').value.trim();
    if(notes.length>500)throw Error('يرجى اختصار الملاحظات إلى 500 حرف.');
    const reference=existingReference??(crypto.randomUUID?crypto.randomUUID().slice(0,8).toUpperCase():Array.from(crypto.getRandomValues(new Uint8Array(4)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase());
    const p=checked([state.branch,createdAt,rows,notes,reference,window.FFPayment.current()?.code]);
    if(totalOf(p)!==getCartStats().total)throw Error('تعذر مطابقة الإجمالي، راجع السلة.');
    return p;
  }
  const b64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  async function encode(p){
    const raw=new TextEncoder().encode(JSON.stringify(p));
    let bytes=raw,mode='r';
    if(typeof CompressionStream==='function'){
      try{const zipped=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
        if(zipped.length<raw.length){bytes=zipped;mode='z';}}catch{}
    }
    return mode+b64(bytes);
  }
  async function decode(s){
    if(!/^[rz][A-Za-z0-9_-]{1,2200}$/.test(s))throw Error('invalid link');
    let bytes=unb64(s.slice(1));
    if(s[0]==='z'){
      const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      const parts=[];let len=0;
      while(true){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>50000){await reader.cancel();throw Error('oversized');}parts.push(value);}
      bytes=new Uint8Array(len);let off=0;for(const a of parts){bytes.set(a,off);off+=a.length;}
    }
    return checked(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  }
  function drawQR(link){
    const qr=qrcode(0,'L');qr.addData(link,'Byte');qr.make();
    const n=qr.getModuleCount(),quiet=4,scale=Math.max(3,Math.floor(560/(n+2*quiet)));
    const canvas=el('canvas',null);canvas.width=canvas.height=(n+2*quiet)*scale;canvas.setAttribute('aria-label','رمز QR للطلب المحلي');
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))ctx.fillRect((c+quiet)*scale,(r+quiet)*scale,scale,scale);
  }
  function render(p,link){
    panel.replaceChildren();
    el('h2',link?'كود طلبك المحلي':'بطاقة طلب محلي | فريش فرايز');
    el('p',link?'اعرض الكود للكاشير ليقرأه بكاميرا جواله.':'طلب محلي — للمراجعة والإدخال لدى الكاشير.');
    el('p','الفرع: '+p[0]+' · مرجع: '+p[4]);
    el('p','وقت الإنشاء: '+new Date(p[1]).toLocaleString('ar-YE',{timeZone:'Asia/Aden'}));
    const payment=window.FFPayment.choices(p[0],'محلي').find(x=>x.code===p[5]);
    el('p','طريقة الدفع: '+(payment?.label||'غير محددة (كود سابق)'));
    if(payment?.rows.length)el('p','الدفع الإلكتروني بانتظار التحقق من التحويل لدى الكاشير.','ffnotice');
    if(link){
      drawQR(link);
      el('p','لا توجد رسالة واتساب، ولم يُرسل الطلب إلى المطعم بعد.','ffnotice');
    }
    for(const l of p[2]){
      const row=el('div',null,'ffline');
      el('strong',l[1]+' × '+l[0],null,row);
      if(l[4])el('small','نوع البصل: '+l[4],null,row);
      for(const a of l[3])el('small','+ '+a[1]+' × '+a[0]+' — '+money(a[1]*a[2]),null,row);
      el('small','المجموع: '+money(l[1]*l[2]+l[3].reduce((s,a)=>s+a[1]*a[2],0)),null,row);
    }
    if(p[3])el('p','الملاحظات: '+p[3]);
    el('div','الإجمالي: '+money(totalOf(p)),'fftotal');
    if(link){
      button('نسخ رابط البطاقة (بديل للمسح)',()=>copyText(link,'تم نسخ رابط بطاقة الطلب'),true);
      button('العودة إلى السلة',close,true);
    }else{
      el('p','بطاقة من جهاز العميل وليست فاتورة أو طلباً معتمداً. على الكاشير مراجعة الفرع والأسعار والعروض السارية قبل إدخالها في الكاشير.','ffnotice');
      button('العودة إلى المنيو',()=>{location.replace(location.origin+location.pathname);},true);
    }
    open();panel.querySelector('button')?.focus();
  }
  async function generate(){
    if(busy)return;
    if(!getCartStats().count){showToast('الرجاء اختيار صنف واحد على الأقل');return;}
    if(window.FFOrderDetails.openIfMissing())return;
    // Use existing validation for branch and current menu rules.
    if(typeof validateBeforeAction==='function'&&!validateBeforeAction())return;
    if(Object.keys(state.cart).some(id=>ffIsOffer(id)&&!ffOffers.get(id)?.branches?.includes(state.branch))){
      showToast('العرض غير متاح للفرع المختار؛ راجع السلة');return;
    }
    busy=true;send.disabled=true;
    try{
      const p=snapshot(),payload=await encode(p);
      const link=location.origin+location.pathname+prefix+payload;
      if(link.length>1850)throw Error('الطلب كبير جداً للكود؛ يرجى تقسيمه إلى طلبين محليين.');
      // Compression yields to the event loop: equal totals do not prove equal orders.
      if(!isLocal()||JSON.stringify(snapshot(p[4],p[1]))!==JSON.stringify(p))throw Error('تغيرت بيانات الطلب؛ أعد توليد الكود.');
      if(Object.keys(state.cart).some(id=>ffIsOffer(id)&&!ffOffers.get(id)?.branches?.includes(state.branch)))throw Error('العرض غير متاح للفرع المختار؛ راجع السلة');
      render(p,link);
      // Count only a successfully generated customer QR, never cashier decoding.
      window.FFCartLifecycle?.recordOrder('local');
    }catch(e){showToast(e.message&&/[\u0600-\u06ff]/.test(e.message)?e.message:'تعذر توليد الكود؛ راجع السلة وحاول مجدداً.');}
    finally{busy=false;send.disabled=false;}
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest?.('#sendWhatsAppBtn,#copyOrderBtn,#shareOrderBtn');
    if(!btn||!isLocal())return;
    e.preventDefault();e.stopImmediatePropagation();void generate();
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden&&!location.hash.startsWith(prefix))close();});
  if(location.hash.startsWith(prefix)){
    panel.replaceChildren();el('h2','بطاقة الطلب المحلي');el('p','جاري قراءة الكود…');open();
    decode(location.hash.slice(prefix.length)).then(p=>render(p,null)).catch(()=>{
      panel.replaceChildren();el('h2','تعذر قراءة بطاقة الطلب');el('p','اطلب من العميل توليد الكود مرة أخرى.');button('العودة إلى المنيو',()=>location.replace(location.origin+location.pathname),true);
    });
  }
})();
