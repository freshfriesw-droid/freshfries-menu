"""Read-only full development-preview browsing diagnostic for C3.
No order interaction, counter write, analytics beacon, realtime or production
domain. One exact public STABLE menu-read RPC is allowlisted (POST, {} only).
Every page request is intercepted before transport; all other writes are blocked.
This is not unmodified full-page production acceptance.
"""
from collections import Counter,defaultdict
from pathlib import Path
from urllib.parse import urlsplit
import json,re,shutil
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
HOST="chatgpt-f5-menu-counter-evid.freshfries-menu.pages.dev"
ORIGIN="https://"+HOST+"/"
API_HOST="bnlwciukxfpsmdbjhclr.supabase.co"
API_PATH="/rest/v1/rpc/ff_public_menu_live"
source=(ROOT/"index.html").read_text(encoding="utf-8")
assert 'https://'+API_HOST+API_PATH in source
local_scripts={"/"+p.removeprefix("./").split("?")[0] for p in re.findall(r'<script\b[^>]+src="(\./[^"]+\.js(?:\?[^"]*)?)"',source)}
assert len(local_scripts)==4
media_paths={"/"+p.relative_to(ROOT).as_posix() for folder in ("assets/menu-dishes","assets/brand-static","offers") for p in (ROOT/folder).glob("*") if p.is_file() and p.suffix.lower() in (".jpg",".jpeg",".png",".webp",".mp4")}
preview_paths={"/","/index.html","/favicon.ico"}|local_scripts|media_paths
cdn_paths={
 "cdn.tailwindcss.com":{"/3.4.17"},
 "unpkg.com":{"/lucide@0.460.0/dist/umd/lucide.min.js"},
 "cdn.jsdelivr.net":{"/npm/@supabase/supabase-js@2.48.1/dist/umd/supabase.min.js"},
}
def kind(request):
    u=urlsplit(request["url"])
    method=request.get("method")
    if u.scheme!="https" or u.username or u.password or u.port not in (None,443):return None
    host=u.hostname
    if host==API_HOST and u.path==API_PATH and not u.query:
        if method=="OPTIONS":return "catalog_read"
        if method=="POST":
            try:
                if json.loads(request.get("postData","null"))=={}:return "catalog_read"
            except (ValueError,TypeError):pass
        return None
    if method not in ("GET","HEAD"):return None
    if host==HOST and u.path in preview_paths:return "preview_static"
    if host in cdn_paths and u.path in cdn_paths[host]:return "cdn_static"
    if host=="cdn.jsdelivr.net" and u.path.startswith("/npm/@fontsource/cairo@5.1.0/") and u.path.endswith((".css",".woff",".woff2")):return "cdn_static"
    return None
# Explicit negative controls for the actual transport predicate.
assert kind({"url":"https://"+API_HOST+API_PATH,"method":"POST","postData":"{}"})=="catalog_read"
for req in [
 {"url":"https://"+API_HOST+"/rest/v1/rpc/ff_menu_count_event","method":"POST","postData":"{}"},
 {"url":"https://"+API_HOST+API_PATH,"method":"POST","postData":'{"unexpected":true}'},
 {"url":"https://"+API_HOST+API_PATH+"?unexpected=true","method":"POST","postData":"{}"},
 {"url":ORIGIN,"method":"POST","postData":"{}"},
 {"url":"https://menu.freshfriesz.com/","method":"GET"},
 {"url":"https://static.cloudflareinsights.com/beacon.min.js","method":"GET"},
 {"url":"https://wa.me/123","method":"GET"},
]:assert kind(req) is None,"unsafe request allowlist"

with sync_playwright() as pw:
    chrome=shutil.which("google-chrome-stable") or shutil.which("google-chrome") or shutil.which("chromium")
    assert chrome
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=["--no-sandbox","--disable-background-networking","--autoplay-policy=no-user-gesture-required"])
    context=browser.new_context(viewport={"width":390,"height":850},service_workers="block")
    # These APIs bypass or complicate page HTTP interception. The preview
    # measurement needs none of them; no live session or actual event is sent.
    context.add_init_script("""(() => {
      const deny=()=>{throw new Error('FF360 read-only preview fixture')};
      for(const k of ['WebSocket','Worker','SharedWorker','EventSource']) {
        if(k in window)Object.defineProperty(window,k,{value:deny,writable:false,configurable:false});
      }
      Object.defineProperty(Navigator.prototype,'sendBeacon',{value:()=>false,writable:false,configurable:false});
    })();""")
    page=context.new_page()
    cdp=context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Fetch.enable",{"patterns":[{"urlPattern":"*","requestStage":"Request"}]})
    cdp.send("Network.setCacheDisabled",{"cacheDisabled":False})
    phase="cold"
    records=defaultdict(dict)
    permitted=defaultdict(Counter)
    denied=defaultdict(Counter)
    owner={}
    errors=[]
    def paused(event):
        req=event["request"]
        k=kind(req)
        if k is None:
            category="write" if req.get("method") not in ("GET","HEAD","OPTIONS") else "unapproved_read"
            denied[phase][category]+=1
            try:cdp.send("Fetch.failRequest",{"requestId":event["requestId"],"errorReason":"BlockedByClient"})
            except Exception:errors.append("could not block request")
            return
        permitted[phase][k]+=1
        try:cdp.send("Fetch.continueRequest",{"requestId":event["requestId"]})
        except Exception:errors.append("could not continue allowed request")
    def requested(event):
        req=event["request"]
        k=kind(req)
        if k is None:return
        key=event["requestId"]
        if key in owner and event.get("redirectResponse"):
            previous=records[owner[key]][key]
            previous["redirect_bytes"]+=event["redirectResponse"].get("encodedDataLength",0)
            previous["status"]=None
            return
        owner[key]=phase
        u=urlsplit(req["url"])
        records[phase][key]={"kind":k,"method":req["method"],"path":u.path,"status":None,"cache":False,"data":0,"finished":None,"redirect_bytes":0,"failed":False}
    def response(event):
        key=event["requestId"]
        if key not in owner:return
        record=records[owner[key]][key]
        r=event["response"]
        record["status"]=r["status"]
        record["cache"]|=bool(r.get("fromDiskCache") or r.get("fromPrefetchCache"))
        if kind({"url":r["url"],"method":record["method"],"postData":"{}" if record["kind"]=="catalog_read" else None}) is None:
            errors.append("unexpected allowed response destination")
    def cached(event):
        key=event["requestId"]
        if key in owner:records[owner[key]][key]["cache"]=True
    def data(event):
        key=event["requestId"]
        if key in owner:records[owner[key]][key]["data"]+=event.get("encodedDataLength",0)
    def finished(event):
        key=event["requestId"]
        if key in owner:records[owner[key]][key]["finished"]=event.get("encodedDataLength",0)
    def failed(event):
        key=event["requestId"]
        if key in owner:records[owner[key]][key]["failed"]=True
    cdp.on("Fetch.requestPaused",paused)
    for name,fn in [("requestWillBeSent",requested),("responseReceived",response),("requestServedFromCache",cached),
                    ("dataReceived",data),("loadingFinished",finished),("loadingFailed",failed)]:
        cdp.on("Network."+name,fn)
    def until(expression,label,attempts=150):
        for _ in range(attempts):
            if page.evaluate(expression):return
            page.wait_for_timeout(100)
        raise AssertionError(label)
    def visit():
        page.goto(ORIGIN,wait_until="load",timeout=45000)
        assert page.url==ORIGIN,"unexpected preview navigation"
        until("()=>typeof ffSyncedAt==='number'&&ffSyncedAt>0&&!ffSyncPending","approved read-only catalog refresh did not complete")
        until("()=>document.querySelectorAll('#menuContainer [data-card-id]').length>0","actual preview did not render catalog")
        # Full-inventory diagnostic: request every rendered lazy image, not
        # just the first viewport. Change only this disposable browser DOM.
        # Instant scrolling avoids the application's smooth-scroll animation.
        for _ in range(200):
            image_state=page.evaluate("""()=>{
              const images=[...document.querySelectorAll('#menuContainer img')];
              for(const i of images)if(!i.complete){i.loading='eager'}
              return {total:images.length,pending:images.filter(i=>!i.complete).length,
                broken:images.filter(i=>i.complete&&!i.naturalWidth).length}
            }""")
            if image_state["total"] and not image_state["pending"] and not image_state["broken"]:break
            page.wait_for_timeout(100)
        else:
            # Report aggregate diagnostics only, never live payloads or URLs.
            print("IMAGE_DIAGNOSTIC "+json.dumps({"state":image_state,
                "allowed":dict(permitted[phase]),"blocked":dict(denied[phase]),
                "media_responses":dict(Counter(str(x["status"]) for x in records[phase].values() if x["path"] in media_paths))},sort_keys=True),flush=True)
            raise AssertionError("menu images not fully loaded")
        page.evaluate("()=>window.scrollTo({top:0,behavior:'instant'})")
        page.wait_for_timeout(1000)
        result=page.evaluate("""()=>({cards:document.querySelectorAll('#menuContainer [data-card-id]').length,
          images:document.querySelectorAll('#menuContainer img').length,
          catalogRead:ffSyncedAt>0,media:document.querySelector('header video')?.readyState??null})""")
        assert result["cards"]>0 and result["images"]>0
        return result
    cold=visit()
    page.goto("about:blank",wait_until="load")
    phase="warm"
    warm=visit()
    page.goto("about:blank",wait_until="load")
    assert not errors,"read-only transport boundary could not be verified"
    def summarize(label,render):
        rr=list(records[label].values())
        assert any(x["kind"]=="catalog_read" and x["method"]=="POST" and x["status"]==200 for x in rr),"no successful exact public read"
        assert any(x["kind"]=="preview_static" and x["path"]=="/" and x["status"]==200 for x in rr),"no exact preview document response"
        out={}
        for k in ("preview_static","cdn_static","catalog_read"):
            rows=[x for x in rr if x["kind"]==k]
            out[k]={"requests":len(rows),"cache_events":sum(x["cache"] for x in rows),
                    "finished_transfer_bytes":sum((x["finished"] or 0)+x["redirect_bytes"] for x in rows),
                    "incomplete_data_bytes":sum(x["data"] for x in rows if x["finished"] is None),
                    "incomplete_requests":sum(x["finished"] is None for x in rows),
                    "failed_requests":sum(x["failed"] for x in rows)}
        return {"render":render,"groups":out,"allowed_request_events":dict(permitted[label]),"blocked_request_events":dict(denied[label]),
                "observed_transfer_bytes":sum(v["finished_transfer_bytes"]+v["incomplete_data_bytes"] for v in out.values()),
                "immutable_media_cache_events":sum(x["cache"] for x in rr if x["kind"]=="preview_static" and x["path"] in media_paths)}
    result={"scope":"actual development preview read-only full-inventory diagnostic; eager image loading in disposable DOM; real public stable menu read; metrics/realtime and other writes blocked",
            "cold":summarize("cold",cold),"warm":summarize("warm",warm),"public_release":False,"full_page_c3_verified":False}
    print("OBSERVATION "+json.dumps(result,sort_keys=True),flush=True)
    print("PASS read-only preview rendered both visits; transport allowlist retained; no public release or write",flush=True)
    context.close();browser.close()
