"""The page follows the central menu by itself: sections, items, add-ons, rules, removal and return.
Synthetic changes over a copy of the published public menu; no network, no order is sent."""
import copy, datetime, http.server, json, os, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
BASE=json.loads((ROOT/'tests/fixtures/central-menu.json').read_text())
CATS=[['main',[f'm{i}' for i in range(1,8)]],['burger',['b1','b2','b3','b4']],['sambosa',['s1','s2','s3']],['addons',[f'a{i}' for i in range(1,15)]],['drinks',['d1','d2']]]
def menu(cats=True):
    d=copy.deepcopy(BASE)
    if cats: d['categories']=[{'id':'offers','options':[]}]+[{'id':a,'options':list(b)} for a,b in CATS]
    return d
def opt(d,k,cat=None,**v):
    d['options'][k]={**{'desc':None,'unit':None,'badge':None,'allergy':None,'components':None,'available':True,'requiresMeal':False,'linkAddonIds':[]},**d['options'].get(k,{}),**v}
    if cat: next(c for c in d['categories'] if c['id']==cat)['options'].append(k)
    return d
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=str(ROOT),**k)
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{srv.server_port}/'
current={'d':menu(False)};n=0
def ok(c,m):
    global n
    assert c,'FAIL '+m
    n+=1;print('PASS',m)
with sync_playwright() as p:
    exe=os.environ.get('CHROMIUM');b=p.chromium.launch(**({'executable_path':exe} if exe else {}))
    ctx=b.new_context(viewport={'width':390,'height':844})
    def route(r):
        u=r.request.url
        if 'ff_public_menu_live' in u:
            r.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*'},body=json.dumps({**current['d'],'serverNow':datetime.datetime.now(datetime.timezone.utc).isoformat()}))
        elif u.startswith(URL): r.continue_()
        else: r.abort()
    ctx.route('**/*',route);errs=[]
    def page(path=''):
        g=ctx.new_page();g.on('pageerror',lambda e:'tailwind' in str(e) or errs.append(str(e)));g.goto(URL+path,wait_until='domcontentloaded');g.wait_for_function('ffSyncedAt>0||document.getElementById("catalogSyncText").textContent.startsWith("تعذر")');return g
    g=page()
    def sync(d): current['d']=d;return g.evaluate('ffRefresh()')
    shot=lambda: g.evaluate('JSON.stringify([MENU_CATEGORIES,MEAL_ADDON_RULES,LINKABLE_ADDONS,ONION_OPTIONS,[...BURGER_IDS],ADDON_SKUS])')
    html=lambda: g.evaluate('document.getElementById("menuContainer").innerHTML')
    cards=lambda: g.evaluate('[...document.querySelectorAll("[data-card-id]")].map(e=>e.dataset.cardId)')
    a,h=shot(),html()
    ok(len(cards())==30,'published menu: all 30 items shown')
    ok(sync(menu()) and shot()==a and html()==h,'adding the central section list changes nothing in today\'s menu')
    # new meal, burger, add-on, section
    d=opt(menu(),'m8','main',sku='FF-MN-008',name='وجبة جديدة',price=1800,unit='وجبة')
    d['rules']['m8']=[{'addonId':'extra_cheese','maxPerUnit':1},{'addonId':'extra_onion','maxPerUnit':2}]
    opt(d,'b5','burger',sku='FF-BG-005',name='برجر تربل',badge='خبز أبيض',price=2100);d['rules']['b5']=[{'addonId':'extra_onion','maxPerUnit':1}]
    opt(d,'a15','addons',sku='FF-ADD-011',name='إكسترا بصل',price=200,requiresMeal=True,linkAddonIds=['extra_onion']);d['addonSkus']['extra_onion']='FF-ADD-011'
    opt(d,'k1',None,sku='FF-DS-001',name='كيك',price=900);d['categories'].append({'id':'desserts','title':'الحلويات','options':['k1']})
    ok(sync(d) and {'m8','b5','a15','k1'}<=set(cards()),'new meal, burger, add-on and section appear alone')
    ok('الحلويات' in g.locator('#categoryTabs').inner_text(),'new section has its tab')
    g.locator('[data-card-id="m8"]').click();g.evaluate('state.itemAddons["m8~1"]={extra_onion:2};renderOrderSummaryAndBar()')
    ok(g.evaluate('[state.cart["m8~1"],getCartStats().total]')==[1,2200],'new meal is ordered with its new add-on and the right total')
    g.evaluate('document.querySelectorAll("[aria-modal=true]").forEach(e=>e.classList.add("hidden"));updateQty("b5",1);updateQty("k1",2);document.querySelectorAll("[aria-modal=true]").forEach(e=>e.classList.add("hidden"))')
    ok(g.evaluate('[getBurgerOnion("b5~1"),state.cart.k1,getCartStats().total]')==['بصل عادي',2,6100],'new burger asks for the onion type')
    # saved cart of new items survives a reload
    g.evaluate('saveState()');g.close();g=page()
    ok(g.evaluate('[state.cart["m8~1"],state.itemAddons["m8~1"]?.extra_onion,state.cart["b5~1"],state.cart.k1,getCartStats().total]')==[1,2,1,2,6100],'saved cart with new items returns after reload')
    # change, move, remove, restore
    x=copy.deepcopy(d);x['options']['k1'].update(price=950,name='كيك شوكولاتة');sync(x)
    ok(g.evaluate('[ITEM_MAP.k1.name,getCartStats().total]')==['كيك شوكولاتة',6200],'rename and price reach the card and the cart')
    x=copy.deepcopy(d);x['categories'][1]['options']=['m2','m1']+x['categories'][1]['options'][2:];sync(x)
    ok(cards()[:2]==['m2','m1'],'order follows the centre')
    ok(sync(menu()) and g.evaluate('[Object.keys(state.cart).length,Boolean(ITEM_MAP.m8),Boolean(ITEM_MAP["m8~1"]),MENU_CATEGORIES.some(c=>c.id==="desserts"),Boolean(LINKABLE_ADDONS.extra_onion)]')==[0,False,False,False,False],'removed items leave the menu and the cart')
    ok(shot()==a,'and the menu returns exactly to today\'s')
    x=menu();x['rules'].pop('m1');g.evaluate('updateQty("m1",1);document.querySelectorAll("[aria-modal=true]").forEach(e=>e.classList.add("hidden"))');sync(x)
    ok(g.evaluate('state.cart')=={'m1':1},'meal that loses add-ons stays in the cart');sync(menu())
    ok(g.evaluate('state.cart')=={'m1~1':1},'and when it gains them again');g.evaluate('removeLine("m1~1");saveState()')
    x=menu();x['onionOptions']=['بصل نيء','بصل مكرمل','بدون بصل'];sync(x);ok(g.evaluate('getBurgerOnion("b1")')=='بصل نيء','onion choices follow the centre');sync(menu())
    # damaged data
    for v in [{'price':'1000'},{'price':-1},{'name':'<b>x</b>'},{'name':None},{'sku':'bad'},{'available':'yes'},{'requiresMeal':True},{'allergy':'x'}]:
        x=menu();x['options']['m1'].update(v);assert sync(x),v
        c=cards();assert 'm1' not in c and 'm2' in c,v
    ok(True,'a damaged item is left out and the rest keeps working');sync(menu())
    x=menu();x['options']['a9']['price']=600;sync(x);ok(not {'a9','a5'}&set(cards()),'one code with two prices is not guessed');sync(menu())
    x=menu();x['categories'].append({'id':'x"><img','title':'<img>','options':['m1']});ok(sync(x) and '<img>' not in g.locator('#categoryTabs').inner_html(),'unsafe section is ignored')
    x=menu();x['options']={'m1':x['options']['m1']}
    ok(sync(x) is False and len(cards())==30 and g.evaluate('ffSyncedAt')==0,'truncated menu is refused and ordering stays closed until verified')
    x=menu();x['onionOptions']=[];ok(sync(x) is False,'missing onion choices refused');ok(sync(menu()),'recovers alone')
    ok(not errs,'no page errors '+str(errs[:2]))
    b.close()
print(n,'checks passed')
