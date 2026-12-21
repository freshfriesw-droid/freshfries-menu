"""Offline Chromium fixture; exact production local-QR module and bundled encoder.
Never call real menu, order, or counter endpoints. No user data or network writes."""
import os, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
source=(root/'order-details.js').read_text(encoding='utf-8')
start=source.index('var qrcode = function()')
local=source[start:]
# Preserve application control flow; capture only the caught synthetic error in this isolated fixture.
catch_anchor="}catch(e){showToast(e.message&&"
assert local.count(catch_anchor)==1
local=local.replace(catch_anchor,"}catch(e){console.error('QR FIXTURE caught:',e.stack||String(e));showToast(e.message&&",1)
html='''<!doctype html><html lang="ar" dir="rtl"><head></head><body>
<div id="branchSelector"><button data-branch="فرع اختبار">فرع اختبار</button><button data-branch="فرع آخر">فرع آخر</button></div>
<div id="orderTypeSelector"><button>محلي</button></div><button id="sendWhatsAppBtn"><span>إرسال</span></button>
<button id="copyOrderBtn">نسخ</button><button id="shareOrderBtn">مشاركة</button>
<textarea id="orderNotes"></textarea></body></html>'''
fixture="""window.state={branch:'فرع اختبار',orderType:'محلي',cart:{m1:1}};
window.fixtureRows=[{item:{name:'صنف اختبار',price:1000},qty:1,addons:[],onion:'بصل عادي'}];
window.groupedCartEntries=()=>fixtureRows;
window.getCartStats=()=>({count:fixtureRows.reduce((n,r)=>n+r.qty,0),total:fixtureRows.reduce((n,r)=>n+r.qty*r.item.price+r.addons.reduce((s,a)=>s+a.count*a.price,0),0)});
window.paymentCode='cash';
window.FFPayment={current:()=>({code:paymentCode}),choices:()=>[{code:'cash',label:'نقدي',rows:[]},{code:'wallet',label:'محفظة',rows:[]}]};
window.FFOrderDetails={openIfMissing:()=>false};
window.validateBeforeAction=()=>true;
window.ffOffers=new Map();window.ffIsOffer=id=>id.startsWith('offer');
window.ffDialogOpen=()=>false;window.ffSyncedAt=Date.now();window.ffSyncPending=false;window.ffRefresh=()=>{};
window.metricCalls=[];window.FFCartLifecycle={recordOrder:channel=>metricCalls.push(channel)};
window.toasts=[];window.showToast=s=>toasts.push(s);window.copyText=s=>{window.copiedLink=s};
window.nativeCompression=window.CompressionStream;
window.delayCompression=()=>{const original=Response.prototype.arrayBuffer;Response.prototype.arrayBuffer=async function(){const bytes=await original.call(this);await new Promise(resolve=>window.releaseCompression=resolve);return bytes;}};
"""
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    for width in (390,1280):
        context=browser.new_context(viewport={'width':width,'height':850})
        def route(r):
            if r.request.url.split('#')[0]=='https://fixture.invalid/':
                r.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
            else:
                r.abort()
        context.route('**/*',route)
        def setup(url='https://fixture.invalid/'):
            p=context.new_page();p.on('pageerror',lambda e: print('FIXTURE JS ERROR',str(e),flush=True));p.on('console',lambda m: print(m.text,flush=True) if 'QR FIXTURE caught:' in m.text else None);p.goto(url);p.add_script_tag(content=fixture);p.add_script_tag(content=local)
            assert p.locator('#ffLocalCard').count()==1,'local QR module did not initialize'
            assert p.evaluate("typeof CompressionStream==='function'"),'compression API missing'
            return p
        for label,mutation in [
            ('same total replacement',"fixtureRows[0].item.name='صنف آخر'"),
            ('notes',"document.getElementById('orderNotes').value='ملاحظة مختلفة'"),
            ('onion',"fixtureRows[0].onion='بصل مكرمل'"),
            ('addon identity with unchanged total',"fixtureRows[0].addons[0].name='إضافة مختلفة'"),
            ('branch',"state.branch='فرع آخر'"),
            ('payment',"paymentCode='wallet'"),
            ('order channel',"state.orderType='توصيل'")
        ]:
            p=setup()
            if label=='addon identity with unchanged total':
                p.evaluate("fixtureRows[0].addons=[{name:'إضافة اختبار',count:1,price:100}]")
            p.evaluate('delayCompression()')
            p.locator('#sendWhatsAppBtn').click()
            try:
                p.wait_for_function("typeof window.releaseCompression==='function'",timeout=8000)
            except Exception:
                print('FIXTURE STATE',label,p.evaluate("({toasts,metricCalls,disabled:document.getElementById('sendWhatsAppBtn').disabled,local:document.body.dataset.ffLocal,cart:getCartStats()})"),flush=True)
                raise
            p.evaluate("() => {"+mutation+";releaseCompression()}")
            p.wait_for_function("!document.getElementById('sendWhatsAppBtn').disabled")
            assert p.locator('#ffLocalCard').is_hidden(),label
            assert p.evaluate('metricCalls.length')==0,label
            assert 'تغيرت بيانات الطلب' in p.evaluate('toasts.at(-1)'),label
            print(f'PASS {width} changed {label}: no QR and no count',flush=True)
            p.close()
        p=setup()
        p.locator('#sendWhatsAppBtn').click()
        p.locator('#ffLocalCard canvas').wait_for(state='visible')
        assert p.evaluate('metricCalls')==['local']
        assert p.locator('#ffLocalCard').get_by_text('صنف اختبار',exact=False).count()==1
        p.locator('#ffLocalCard button').filter(has_text='نسخ رابط البطاقة').click()
        link=p.evaluate('copiedLink')
        assert link.startswith('https://fixture.invalid/#ff-local-v1=')
        q=setup(link)
        q.locator('#ffLocalCard').get_by_text('بطاقة طلب محلي | فريش فرايز').wait_for()
        assert q.evaluate('metricCalls')==[]
        assert q.locator('#ffLocalCard').get_by_text('صنف اختبار',exact=False).count()==1
        print(f'PASS {width} successful QR counted once; cashier decode never counts',flush=True)
        context.close()
    browser.close()


# Exact menu counter module, with synthetic RPC responses and no external network.
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    context.route('**/*',lambda r: r.fulfill(status=200,content_type='text/html',body='<html><body><footer></footer></body></html>') if r.request.url=='https://metrics-fixture.invalid/' else r.abort())
    p=context.new_page()
    p.goto('https://metrics-fixture.invalid/')
    p.add_script_tag(content="""
        window.FF_PUBLIC_KEY='synthetic';
        window.FF_API='https://metrics-fixture.invalid/ff_public_menu_live';
        window.counterFixture={visit:12,confirmed_order:3};
        window.clock=0;Object.defineProperty(performance,'now',{value:()=>clock});
        window.readStatus=200;window.counterFailure=false;window.eventCalls=[];
        window.fetch=async (url,options)=>{
            if(url.endsWith('ff_menu_count_event')){
                eventCalls.push(JSON.parse(options.body));
                return {ok:true,status:204};
            }
            if(counterFailure)throw Error('synthetic unavailable');
            return new Response(JSON.stringify(counterFixture),{status:readStatus,headers:{"Content-Type":"application/json"}});
        };
    """)
    p.add_script_tag(content=(root/'menu-metrics.js').read_text(encoding='utf-8'))
    p.wait_for_function("document.getElementById('ffVisitCount').textContent==='12'")
    p.locator('#ffCounterToggle').click()
    p.wait_for_function("document.getElementById('ffCounterStatus').textContent.includes('آخر قراءة ناجحة:')")
    assert p.locator('#ffConfirmedCount').inner_text()=='3'
    assert 'مرات بدء الطلب' in p.locator('#ffCounterPanel').inner_text()
    assert 'ليس مؤشرًا للمبيعات' in p.locator('#ffCounterPanel').inner_text()
    # A pending or partial response must not replace the last complete pair.
    for status in (202,206):
        p.evaluate("s=>{clock+=60000;readStatus=s;counterFixture={visit:99,confirmed_order:7};window.dispatchEvent(new Event('online'))}",status)
        p.wait_for_function("document.getElementById('ffCounterStatus').textContent.includes('تعذر التحديث')",timeout=2000)
        assert [p.locator(k).inner_text() for k in ('#ffVisitCount','#ffConfirmedCount')]==['12','3']
        p.evaluate("clock+=60000;readStatus=200;counterFixture={visit:12,confirmed_order:3};window.dispatchEvent(new Event('online'))")
        p.wait_for_function("document.getElementById('ffCounterStatus').textContent.includes('آخر قراءة ناجحة:')")
    print('PASS pending and partial counter reads keep the last complete pair until HTTP 200',flush=True)
    p.evaluate("counterFixture={visit:99,confirmed_order:-1};window.dispatchEvent(new Event('online'))")
    p.wait_for_function("document.getElementById('ffCounterStatus').textContent.includes('تعذر التحديث')")
    assert p.locator('#ffVisitCount').inner_text()=='12'
    assert p.locator('#ffConfirmedCount').inner_text()=='3'
    p.evaluate("clock+=60000;counterFailure=true;window.dispatchEvent(new Event('online'))")
    p.wait_for_timeout(100)
    assert 'تعذر التحديث' in p.locator('#ffCounterStatus').inner_text()
    p.evaluate("clock+=60000;counterFailure=false;counterFixture={visit:0,confirmed_order:0};window.dispatchEvent(new Event('online'))")
    p.wait_for_function("document.getElementById('ffVisitCount').textContent==='0'")
    assert p.locator('#ffConfirmedCount').inner_text()=='0'
    assert p.evaluate("eventCalls.length")==1
    assert p.evaluate("Object.keys(eventCalls[0]).sort().join(',')")=='p_event_id,p_kind'
    assert p.evaluate("eventCalls[0].p_kind")=='visit'
    print('PASS menu activity label, atomic counter freshness, zero and offline recovery; no extra events',flush=True)
    context.close()
    browser.close()

# Multiple tabs must not overwrite each other's queued anonymous events.
# All calls are synthetic; no actual event or sales count is written.
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    origin='https://metrics-tabs.invalid/'
    context.route('**/*',lambda r: r.fulfill(status=200,content_type='text/html',body='<html><body><footer></footer></body></html>') if r.request.url==origin else r.abort())
    script=(root/'menu-metrics.js').read_text(encoding='utf-8')
    fixtures="""
        window.FF_PUBLIC_KEY='synthetic';
        window.FF_API='https://metrics-tabs.invalid/ff_public_menu_live';
        window.allowEvents=false;window.allowedEvent=null;window.events=[];window.reads=0;
        window.clock=0;Object.defineProperty(performance,'now',{value:()=>clock});
        window.fetch=async (url,options)=>{
            if(url.endsWith('ff_menu_count_event')){
                const value=JSON.parse(options.body);events.push(value);
                if(!allowEvents&&value.p_event_id!==allowedEvent)throw Error('offline fixture');
                return {ok:true,status:204};
            }
            reads++;return {ok:true,status:200,json:async()=>({visit:0,confirmed_order:0})};
        };
    """
    p=context.new_page();q=context.new_page()
    for page in (p,q):
        page.goto(origin);page.add_script_tag(content=fixtures)
    legacy='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    p.evaluate("id=>localStorage.setItem('ff_menu_metrics_pending_v1',JSON.stringify([{kind:'confirmed_order',id,created:Date.now()}]))",legacy)
    for page in (p,q):page.add_script_tag(content=script)
    a='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    b='cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    p.evaluate("id=>FFMenuMetrics.confirmOrder(id)",a)
    q.evaluate("id=>FFMenuMetrics.confirmOrder(id)",b)
    key=lambda id:'ff_menu_metrics_pending_v1:confirmed_order:'+id
    for id in (legacy,a,b):
        assert p.evaluate("k=>localStorage.getItem(k)!==null",key(id)),id
    assert p.evaluate("localStorage.getItem('ff_menu_metrics_pending_v1')===null")
    # Repeated enqueue and UI events during failure backoff cannot re-send.
    p.wait_for_function("events.length>0")
    p.wait_for_timeout(100)
    initial=p.evaluate("events.length")
    p.evaluate("id=>{for(let i=0;i<20;i++){FFMenuMetrics.confirmOrder(id);window.dispatchEvent(new Event('online'))}}",a)
    p.wait_for_timeout(150)
    assert p.evaluate("events.length")==initial
    for id in (legacy,a,b):
        assert p.evaluate("k=>localStorage.getItem(k)!==null",key(id)),id
    # Retry after cooldown; only successful acknowledgements are removed.
    p.evaluate("clock+=60000;allowEvents=true;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:')).length===0")
    assert p.evaluate("events.every(e=>Object.keys(e).sort().join(',')==='p_event_id,p_kind')")
    # An offline tab must not drain its stale in-memory copy after a peer
    # has already acknowledged every persisted event.
    q.evaluate("clock+=60000;allowEvents=true;window.beforeRetry=events.length;window.beforeReads=reads;window.dispatchEvent(new Event('online'))")
    q.wait_for_function("reads>beforeReads")
    assert q.evaluate("events.length===beforeRetry"),"peer-acknowledged events replayed"
    # Peer acknowledgement while a batch is waiting on the preceding request.
    q.evaluate("""() => {
        const first='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        window.nextId='ffffffff-ffff-4fff-8fff-ffffffffffff';
        const fetchFixture=window.fetch;
        window.fetch=async(url,opts)=>{
            if(JSON.parse(opts.body).p_event_id===first)await new Promise(resolve=>window.resumeFirst=resolve);
            return fetchFixture(url,opts);
        };
        [first,nextId].forEach((id,created)=>localStorage.setItem('ff_menu_metrics_pending_v1:confirmed_order:'+id,
            JSON.stringify({kind:'confirmed_order',id,created:Date.now()-100+created})));
        window.batchReads=reads;window.dispatchEvent(new Event('online'));
    }""")
    q.wait_for_function("typeof resumeFirst==='function'")
    p.evaluate("k=>localStorage.removeItem(k)",key('ffffffff-ffff-4fff-8fff-ffffffffffff'))
    q.evaluate("resumeFirst()")
    q.wait_for_function("reads>batchReads")
    assert q.evaluate("!events.some(e=>e.p_event_id===nextId)")
    # A failed write to browser storage must not masquerade as a peer acknowledgement.
    q.evaluate("""() => {
        const put=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
            if(k.startsWith('ff_menu_metrics_pending_v1:'))throw new Error('quota fixture');
            return put.call(this,k,v);
        };
        window.allowEvents=false;
        window.localOnly='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
        FFMenuMetrics.confirmOrder(localOnly);
    }""")
    q.wait_for_function("events.filter(e=>e.p_event_id===localOnly).length===1")
    q.evaluate("clock+=60000;allowEvents=true;window.dispatchEvent(new Event('online'))")
    q.wait_for_function("events.filter(e=>e.p_event_id===localOnly).length===2")
    # While quota blocks migration, a successful send must not be replayed
    # by every refresh. Keep the other legacy ID eligible until acknowledged.
    q.evaluate("""()=>{
        window.one='12340000-0000-4000-8000-000000000001';
        window.two='12340000-0000-4000-8000-000000000002';
        const key='ff_menu_metrics_pending_v1';
        localStorage.setItem(key,JSON.stringify([one,two].map(id=>({kind:'confirmed_order',id,created:Date.now()}))));
        window.allowEvents=false;window.allowedEvent=one;
        window.startReads=reads;clock+=60000;window.dispatchEvent(new Event('online'));
    }""")
    q.wait_for_function("reads>startReads")
    assert q.evaluate("localStorage.getItem('ff_menu_metrics_pending_v1')!==null")
    q.evaluate("startReads=reads;clock+=60000;allowEvents=true;window.dispatchEvent(new Event('online'))")
    q.wait_for_function("reads>startReads")
    assert q.evaluate("events.filter(e=>e.p_event_id===one).length===1"),'replayed acknowledged legacy ID'
    assert q.evaluate("events.filter(e=>e.p_event_id===two).length===2")
    assert q.evaluate("localStorage.getItem('ff_menu_metrics_pending_v1')===null")
    # A failed cleanup of a per-event key must not result in resubmission.
    p.evaluate("""()=>{
        window.cleanupId='12340000-0000-4000-8000-000000000003';
        window.remove=Storage.prototype.removeItem;
        Storage.prototype.removeItem=function(k){
            if(k.endsWith(cleanupId))throw Error('storage unavailable');
            return remove.call(this,k);
        };
        window.startReads=reads;FFMenuMetrics.confirmOrder(cleanupId);
    }""")
    p.wait_for_function("reads>startReads")
    p.evaluate("startReads=reads;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("reads>startReads")
    assert p.evaluate("events.filter(e=>e.p_event_id===cleanupId).length===1")
    p.evaluate("Storage.prototype.removeItem=remove;startReads=reads;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("reads>startReads")
    assert p.evaluate("!Object.keys(localStorage).some(k=>k.endsWith(cleanupId))")
    assert p.evaluate("events.filter(e=>e.p_event_id===cleanupId).length===1")
    print('PASS partial legacy migration, failed cleanup and recovery without resubmission',flush=True)
    print('PASS peer retirement and memory-only retry after storage failure',flush=True)
    print('PASS multi-tab anonymous pending event isolation and legacy migration; only acknowledged events removed',flush=True)
    context.close();browser.close()


# Bounded sequential event drain and backoff, exact production script, no network.
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    origin='https://metrics-drain.invalid/'
    context.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body><footer></footer></body></html>') if r.request.url==origin else r.abort())
    p=context.new_page();p.goto(origin)
    p.add_script_tag(content="""
      window.FF_PUBLIC_KEY='synthetic';window.FF_API='https://metrics-drain.invalid/ff_public_menu_live';
      window.clock=0;Object.defineProperty(performance,'now',{value:()=>clock});
      window.eventCalls=[];window.concurrent=0;window.maxConcurrent=0;window.rejectEvents=true;window.reads=0;
      const prefix='ff_menu_metrics_pending_v1:confirmed_order:';
      for(let i=0;i<30;i++){let id='aaaa0000-0000-4000-8000-'+String(i).padStart(12,'0');localStorage.setItem(prefix+id,JSON.stringify({kind:'confirmed_order',id,created:Date.now()-100+i}));}
      window.fetch=async(url,options)=>{
        if(url.endsWith('ff_menu_count_event')){
          const e=JSON.parse(options.body);eventCalls.push(e);concurrent++;maxConcurrent=Math.max(maxConcurrent,concurrent);
          await new Promise(r=>setTimeout(r,10));concurrent--;
          if(rejectEvents===true||(rejectEvents==='orders'&&e.p_kind==='confirmed_order'))return {ok:false};return {ok:true,status:204};
        }
        reads++;return {ok:true,status:200,json:async()=>({visit:1,confirmed_order:2})};
      };
    """)
    p.add_script_tag(content=(root/'menu-metrics.js').read_text(encoding='utf-8'))
    p.wait_for_function("reads===1&&concurrent===0")
    assert p.evaluate("eventCalls.length")==2
    assert p.evaluate("new Set(eventCalls.map(x=>x.p_kind)).size")==2
    p.evaluate("for(let i=0;i<40;i++)window.dispatchEvent(new Event('online'))")
    p.wait_for_timeout(150)
    assert p.evaluate("eventCalls.length")==2
    assert p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:')).length")==31
    p.evaluate("clock=1999;window.dispatchEvent(new Event('online'))")
    p.wait_for_timeout(100);assert p.evaluate("eventCalls.length")==2
    # Keep order activity closed, allow the independently capped visit.
    p.evaluate("clock=2000;rejectEvents='orders';window.dispatchEvent(new Event('online'))")
    p.wait_for_function("eventCalls.length===4&&concurrent===0")
    p.wait_for_timeout(100)
    assert p.evaluate("eventCalls[0].p_event_id===eventCalls[2].p_event_id")
    assert p.evaluate("eventCalls[1].p_event_id===eventCalls[3].p_event_id")
    assert p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:visit:')).length")==0
    assert p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:confirmed_order:')).length")==30
    p.evaluate("clock=6000;rejectEvents=false;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("eventCalls.length===12&&concurrent===0")
    p.wait_for_timeout(100)
    assert p.evaluate("eventCalls.length")==12
    assert p.evaluate("eventCalls[0].p_event_id===eventCalls[4].p_event_id")
    assert p.evaluate("maxConcurrent")==1
    assert p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:')).length")==22
    # Each further existing trigger can drain one bounded batch, never invent IDs.
    for remaining in (14,6,0):
        p.evaluate("clock+=60000;window.dispatchEvent(new Event('online'))")
        p.wait_for_function("n=>Object.keys(localStorage).filter(k=>k.startsWith('ff_menu_metrics_pending_v1:')).length===n",arg=remaining)
        p.wait_for_timeout(100)
    assert p.evaluate("maxConcurrent")==1
    assert p.evaluate("eventCalls.length")==34
    assert p.evaluate("new Set(eventCalls.map(x=>x.p_event_id)).size")==31
    assert p.evaluate("eventCalls.every(e=>Object.keys(e).sort().join(',')==='p_event_id,p_kind')")
    print('PASS bounded sequential activity drain, independent kind cooldown, same-ID retry and acknowledged-only removal',flush=True)
    context.close();browser.close()

# Use browser fetch, not a stub: a redirect must not forward an event or count
# a successful HTML response as its acknowledgement. Retry with the same ID.
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    seen=[];forwarded=[];reads=[]
    from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
    from threading import Thread
    import json
    class MetricHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers()
            self.wfile.write(b'<footer></footer>')
        def do_POST(self):
            data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            if self.path=='/ff_menu_count_event':
                seen.append(data)
                if len(seen)==1:
                    self.send_response(307);self.send_header('Location','/unexpected');self.end_headers()
                    return
                if len(seen)==2:
                    self.do_GET()  # proxy HTML with status 200, without a redirect
                    return
                if len(seen)==3:
                    self.send_response(202);self.end_headers()
                    return
                self.send_response(204);self.end_headers()
            elif self.path=='/ff_menu_read_counters':
                reads.append(True)
                self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers()
                self.wfile.write(json.dumps({'visit':len(reads),'confirmed_order':0}).encode())
            else:
                forwarded.append(True)
                self.do_GET()
    service=ThreadingHTTPServer(('127.0.0.1',0),MetricHandler)
    Thread(target=service.serve_forever,daemon=True).start()
    p=context.new_page()
    p.goto('http://127.0.0.1:%s/'%service.server_port)
    p.evaluate("""()=>{
        window.FF_PUBLIC_KEY='synthetic';window.FF_API=location.origin+'/ff_public_menu_live';
        window.clock=0;Object.defineProperty(performance,'now',{value:()=>clock});
        Object.defineProperty(AbortSignal,'timeout',{value:undefined});
    }""")
    p.add_script_tag(content=(root/'menu-metrics.js').read_text(encoding='utf-8'))
    p.wait_for_function("document.getElementById('ffVisitCount').textContent==='1'")
    assert not forwarded and len(seen)==1, 'redirected metric request'
    assert p.evaluate("Object.keys(localStorage).some(k=>k.endsWith(':'+sessionStorage.getItem('ff_menu_visit_id_v1')))")
    p.evaluate("clock=60000;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("document.getElementById('ffVisitCount').textContent==='2'")
    assert len(seen)==2 and seen[0]==seen[1] and not forwarded
    for expected in (3,4):
        assert p.evaluate("Object.keys(localStorage).some(k=>k.endsWith(':'+sessionStorage.getItem('ff_menu_visit_id_v1')))"), 'unverified event was dropped'
        p.evaluate("clock+=60000;window.dispatchEvent(new Event('online'))")
        p.wait_for_function("n=>document.getElementById('ffVisitCount').textContent===String(n)",arg=expected)
        assert len(seen)==expected and all(event==seen[0] for event in seen) and not forwarded
    assert not p.evaluate("Object.keys(localStorage).some(k=>k.startsWith('ff_menu_metrics_pending_v1:'))")
    service.shutdown();service.server_close()
    browser.close()
    print('PASS browser rejects redirects, 200 HTML and 202, retries same ID until 204',flush=True)

# D219: approved 24h pending TTL and terminal rejection, no real requests.
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    origin='https://metrics-policy.invalid/'
    context.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<footer></footer>') if r.request.url==origin else r.abort())
    p=context.new_page();p.goto(origin)
    setup="""
      window.FF_PUBLIC_KEY='synthetic';window.FF_API=location.origin+'/ff_public_menu_live';
      window.clock=0;window.wall=1800000000000;
      Object.defineProperty(performance,'now',{value:()=>clock});
      Date.now=()=>wall;window.events=[];window.reads=0;window.mode='pause';
      window.fetch=async(url,opts)=>{
        if(url.endsWith('ff_menu_count_event')){
          const e=JSON.parse(opts.body);events.push(e);
          if(mode==='pause')return {ok:false,status:400,json:async()=>({code:'55000',message:'menu activity unavailable'})};
          if(mode==='other')return {ok:false,status:400,json:async()=>({code:'55000',message:'menu activity total missing'})};
          return {ok:true,status:204};
        }
        reads++;return {ok:true,status:200,json:async()=>({visit:7,confirmed_order:2})};
      };
    """
    p.add_script_tag(content=setup)
    p.evaluate("""()=>{
      const k='ff_menu_metrics_pending_v1';
      window.expired='00000000-0000-4000-8000-000000000001';
      window.freshId='00000000-0000-4000-8000-000000000002';
      window.unknown='00000000-0000-4000-8000-000000000003';
      window.future='00000000-0000-4000-8000-000000000004';
      for(const [id,created] of [[expired,wall-86400000],[freshId,wall-86399999],[future,wall+1]])
          localStorage.setItem(k+':confirmed_order:'+id,JSON.stringify({kind:'confirmed_order',id,created}));
      localStorage.setItem(k,JSON.stringify([{kind:'confirmed_order',id:unknown}]));
    }""")
    script=(root/'menu-metrics.js').read_text(encoding='utf-8')
    p.add_script_tag(content=script)
    p.wait_for_function("reads>0")
    assert p.evaluate("events.length===2 && events.some(e=>e.p_event_id===freshId)")
    assert p.evaluate("!events.some(e=>[expired,unknown,future].includes(e.p_event_id))")
    assert p.evaluate("!Object.keys(localStorage).some(k=>k.startsWith('ff_menu_metrics_pending_v1'))")
    p.evaluate("clock+=60000;window.before=reads;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("reads>before")
    assert p.evaluate("events.length===2")
    # Same visit session after reload must not recreate its rejected event.
    p.reload();p.add_script_tag(content=setup);p.add_script_tag(content=script)
    p.wait_for_function("reads>0")
    assert p.evaluate("events.length===0")
    p.evaluate("""()=>{mode='other';window.id2='00000000-0000-4000-8000-000000000005';FFMenuMetrics.confirmOrder(id2)}""")
    p.wait_for_function("events.length===1")
    assert p.evaluate("Object.keys(localStorage).some(k=>k.endsWith(id2))")
    p.evaluate("clock+=60000;wall+=86400000;mode='ok';window.before=reads;window.dispatchEvent(new Event('online'))")
    p.wait_for_function("reads>before")
    assert p.evaluate("events.length===1 && !Object.keys(localStorage).some(k=>k.endsWith(id2))")
    assert p.locator('#ffVisitCount').inner_text()=='7'
    print('PASS D219: strict TTL, unknown/future age rejection, exact 55000 terminal discard, other error retention, same-session reload and counter independence',flush=True)
    context.close();browser.close()
