from pathlib import Path
import re,json,urllib.request,shutil
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text()
api=re.search(r"const FF_API\s*=\s*'([^']+)'",html).group(1)
key=re.search(r"const FF_PUBLIC_KEY\s*=\s*'([^']+)'",html).group(1)
req=urllib.request.Request(api,data=b'{}',headers={'apikey':key,'Content-Type':'application/json'},method='POST')
with urllib.request.urlopen(req,timeout=15) as res: catalog=json.load(res)
assert catalog['version']=='V14' and len(catalog['options'])>=30
nonce='0123456789abcdef0123456789abcdef'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),args=['--no-sandbox'])
 for w in (390,1280):
  c=browser.new_context(viewport={'width':w,'height':850})
  p=c.new_page()
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)[:300]))
  def route(r):
   url=r.request.url
   if url=='https://freshfriesz.com/qa':
    r.fulfill(content_type='text/html; charset=utf-8',body='<meta charset="utf-8"><iframe id="menu" src="https://menu.freshfriesz.com/?ff360=items"></iframe><script>window.messages=[];window.addEventListener("message",e=>{if(e.origin==="https://menu.freshfriesz.com"){messages.push(e.data);if(e.data.type==="ff360:ready"){document.getElementById("menu").contentWindow.postMessage({type:"ff360:context",nonce:"'+nonce+'",scope:"order",branch:"شارع القاهرة"},e.origin)}}})</script><style>iframe{width:100%;height:800px;border:0}</style>')
   elif url.startswith('https://menu.freshfriesz.com/?'):
    r.fulfill(content_type='text/html',body=html)
   elif url.startswith(api):
    r.fulfill(content_type='application/json',body=json.dumps(catalog),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'})
   elif 'tailwindcss.com' in url:
    r.fulfill(content_type='application/javascript',body='window.tailwind={config:{}};')
   elif 'lucide' in url:
    r.fulfill(content_type='application/javascript',body='window.lucide={createIcons:()=>{}};')
   elif 'supabase-js@' in url:
    r.fulfill(content_type='application/javascript',body='window.supabase={createClient:()=>({channel:()=>({on:(type,filter,cb)=>{window.qaRevision=cb;return {subscribe:(f)=>{f("SUBSCRIBED");}};}})})};')
   elif url.startswith('https://menu.freshfriesz.com/'):
    path=root/url.split('https://menu.freshfriesz.com/',1)[1].split('?',1)[0]
    if path.is_file():r.fulfill(path=str(path))
    else:r.fulfill(status=404,body='')
   else:r.fulfill(status=200,body='')
  c.route('**/*',route)
  p.goto('https://freshfriesz.com/qa',wait_until='domcontentloaded')
  p.wait_for_function("messages.some(m=>m.type==='ff360:ready')",timeout=15000)
  p.evaluate("""()=>document.getElementById('menu').contentWindow.postMessage({type:'ff360:context',nonce:'0123456789abcdef0123456789abcdef',scope:'order',branch:'شارع القاهرة'},'https://menu.freshfriesz.com')""")
  fr=p.frame_locator('#menu')
  try:fr.locator('#ff360-transfer').wait_for(state='visible',timeout=15000)
  except Exception:
   print('DIAGNOSTIC',w,'page errors',errors,'frames',len(p.frames),'messages',p.evaluate('messages.map(x=>x.type)'),'button',fr.locator('#ff360-transfer').count(),flush=True);raise
  assert fr.locator('#ff360-quick-transfer').is_visible() and fr.locator('#ff360-transfer').is_enabled()
  frame=p.frames[1]
  # Seed a valid plain item through the actual menu's state and renderer; use no public counters or write APIs.
  frame.evaluate("""()=>{const id=Object.keys(ITEM_MAP).find(x=>ITEM_MAP[x]?.available===true&&!ITEM_MAP[x]?.requiresMeal&&!getRulesForTest(x));function getRulesForTest(x){return typeof getAddonRules==='function'?getAddonRules(x).length>0:!/^m1$/.test(x)};const key=id||'m1';state.cart={[key]:1};renderMenu();renderOrderSummaryAndBar();}""")
  p.evaluate("""()=>document.getElementById('menu').contentWindow.postMessage({type:'ff360:request-transfer',nonce:'wrong'},'https://menu.freshfriesz.com')""")
  p.wait_for_timeout(200)
  assert not p.evaluate("messages.some(m=>m.type==='ff360:selection')")
  p.evaluate("""()=>document.getElementById('menu').contentWindow.postMessage({type:'ff360:request-transfer',nonce:'0123456789abcdef0123456789abcdef'},'https://menu.freshfriesz.com')""")
  p.wait_for_function("messages.some(m=>m.type==='ff360:selection')",timeout=15000)
  result=p.evaluate("messages.find(m=>m.type==='ff360:selection')")
  assert result['nonce']==nonce and len(result['lines'])==1 and result['total']>0
  p.evaluate("""()=>document.getElementById('menu').contentWindow.postMessage({type:'ff360:result',nonce:'0123456789abcdef0123456789abcdef',ok:true},'https://menu.freshfriesz.com')""")
  p.wait_for_timeout(300)
  assert fr.locator('#ff360-transfer').is_disabled()
  assert frame.evaluate("typeof qaRevision==='function'")
  print('PASS',w,'visible confirm, nonce rejection, selection, duplicate guard, revision subscription')
  c.close()
 browser.close()
