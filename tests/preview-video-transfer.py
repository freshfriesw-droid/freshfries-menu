"""C3 hosted preview media cache diagnostic, not full-page acceptance.
Only the fixed development preview MP4 is requested by Chromium. The menu,
analytics, external fonts/scripts, API and order actions are never executed.
No routing/interception that disables HTTP cache. All counters are observations.
"""
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import hashlib
import html
import json
import shutil
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
HOST="chatgpt-f5-menu-counter-evid.freshfries-menu.pages.dev"
PATH="/assets/brand-static/e3c33cfc65d1ef8d49a4b41be415cf4881099287.mp4"
URL="https://"+HOST+PATH
expected=(ROOT/PATH.lstrip("/")).read_bytes()
assert hashlib.sha1(b"blob "+str(len(expected)).encode()+b"\0"+expected).hexdigest()==Path(PATH).stem
assert "."+PATH in (ROOT/"brand-motion.js").read_text(encoding="utf-8")
# No application scripts. Browser-native range requests only. The local page
# and CSP restrict resources to this one media origin; never navigate the menu.
body=('<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">'
      '<video muted playsinline loop preload="none" src="'+html.escape(URL,quote=True)+'"></video>').encode()
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path not in ("/cold","/warm"):
            self.send_error(404);return
        self.send_response(200)
        self.send_header("Content-Type","text/html; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'none'; img-src data:; media-src "+URL+"; base-uri 'none'; form-action 'none'")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers();self.wfile.write(body)

server=ThreadingHTTPServer(("127.0.0.1",0),Fixture)
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
local="http://127.0.0.1:"+str(server.server_port)
try:
    with sync_playwright() as pw:
        chrome=shutil.which("google-chrome-stable") or shutil.which("google-chrome") or shutil.which("chromium")
        assert chrome,"browser unavailable"
        browser=pw.chromium.launch(executable_path=chrome,headless=True,args=[
            "--no-sandbox","--disable-background-networking","--autoplay-policy=no-user-gesture-required",
            "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE "+HOST+", EXCLUDE 127.0.0.1"
        ])
        context=browser.new_context(service_workers="block")
        page=context.new_page()
        print("Browser media diagnostic: "+Path(chrome).name,flush=True)
        cdp=context.new_cdp_session(page)
        cdp.send("Network.enable")
        cdp.send("Network.setCacheDisabled",{"cacheDisabled":False})
        current="cold"
        records=defaultdict(dict)
        owner={}
        unexpected=[]
        media_failures=[]
        def request(event):
            request=event["request"]
            url=request["url"]
            if url==URL:
                assert request["method"]=="GET","non-read media request"
                key=event["requestId"]
                owner[key]=current
                records[current][key]={"range":next((v for k,v in request.get("headers",{}).items() if k.lower()=="range"),None),
                    "status":None,"cache":False,"data_encoded":0,"finished_encoded":None,"failed":False}
            elif url not in (local+"/cold",local+"/warm","data:,"):
                unexpected.append(url.split("?")[0])
        def response(event):
            key=event["requestId"]
            if key not in owner:return
            record=records[owner[key]][key]
            r=event["response"]
            assert r["url"]==URL,"unexpected media response destination"
            record["status"]=r["status"]
            record["cache"]|=bool(r.get("fromDiskCache") or r.get("fromPrefetchCache"))
            h={k.lower():str(v).lower() for k,v in r.get("headers",{}).items()}
            record["immutable"]=all(v in {x.strip() for x in h.get("cache-control","").split(",")} for v in ("public","max-age=31536000","immutable"))
        def cached(event):
            key=event["requestId"]
            if key in owner:records[owner[key]][key]["cache"]=True
        def data(event):
            key=event["requestId"]
            if key in owner:records[owner[key]][key]["data_encoded"]+=event.get("encodedDataLength",0)
        def done(event):
            key=event["requestId"]
            if key in owner:records[owner[key]][key]["finished_encoded"]=event.get("encodedDataLength",0)
        def failed(event):
            key=event["requestId"]
            if key in owner:
                records[owner[key]][key]["failed"]=True
                media_failures.append({"visit":owner[key],"error":event.get("errorText"),"blocked_reason":event.get("blockedReason")})
        for name,fn in [("requestWillBeSent",request),("responseReceived",response),("requestServedFromCache",cached),
                        ("dataReceived",data),("loadingFinished",done),("loadingFailed",failed)]:
            cdp.on("Network."+name,fn)
        def visit(label):
            page.goto(local+"/"+label,wait_until="domcontentloaded")
            try:
                page.evaluate("async()=>{const v=document.querySelector('video');v.muted=true;await v.play();}")
            except Exception:
                details=page.evaluate("""()=>{const v=document.querySelector('video');return {mp4:v.canPlayType('video/mp4'),h264:v.canPlayType('video/mp4; codecs="avc1.42E01E"'),error:v.error?.code,network:v.networkState,ready:v.readyState}}""")
                print("BLOCKED preview video diagnostic "+json.dumps({"browser":Path(chrome).name,"media":details,"network_failures":media_failures,"responses":list(records[label].values())},sort_keys=True),flush=True)
                raise
            # CDP evaluate works with the strict no-script CSP. Playwright's
            # wait_for_function uses in-page eval and is intentionally blocked.
            for _ in range(200):
                if page.evaluate("()=>{const v=document.querySelector('video');return v.readyState>=2&&v.currentTime>0.05&&v.videoWidth>0}"):
                    break
                page.wait_for_timeout(100)
            else:
                raise AssertionError("preview video did not advance in bounded playback observation")
            # Observe actual loop playback until the first second or full short clip.
            page.wait_for_timeout(1100)
            media=page.evaluate("""()=>{const v=document.querySelector('video');v.pause();return {duration:v.duration,width:v.videoWidth,height:v.videoHeight,bufferedEnd:v.buffered.length?v.buffered.end(v.buffered.length-1):0}}""")
            # Let pending range transfers finish; any cancelled/incomplete request
            # is reported separately and never counted as proof of full transfer.
            page.wait_for_timeout(700)
            return media
        cold=visit("cold")
        current="warm"
        warm=visit("warm")
        assert not unexpected,"unexpected browser request destination"
        def summarize(label,media):
            rows=list(records[label].values())
            assert rows and any(r["status"] in (200,206,304) or r["cache"] for r in rows),"no successful media response"
            assert all(r["status"] in (None,200,206,304) for r in rows),"unexpected media response"
            # A cached response can omit Cache-Control in the CDP event;
            # any actual network 200/206 must retain the scoped directive.
            assert all(r.get("immutable") for r in rows if r["status"] in (200,206) and not r["cache"]),"immutable preview directive missing"
            return {"requests":len(rows),"range_requests":sum(bool(r["range"]) for r in rows),
                    "cached_events":sum(r["cache"] for r in rows),
                    "encoded_data_bytes":sum(r["data_encoded"] for r in rows),
                    "finished_transfer_bytes":sum(r["finished_encoded"] or 0 for r in rows),
                    "incomplete_requests":sum(r["finished_encoded"] is None for r in rows),
                    "duration_seconds":round(media["duration"],3),"buffered_seconds":round(media["bufferedEnd"],3),
                    "width":media["width"],"height":media["height"]}
        summary={"scope":"development preview MP4 only; browser-native range/cache diagnostic",
                 "cold":summarize("cold",cold),"warm":summarize("warm",warm),
                 "full_page_c3_verified":False,"public_release":False}
        print("OBSERVATION "+json.dumps(summary,sort_keys=True),flush=True)
        print("PASS preview media played on both visits; no menu execution or event/API calls",flush=True)
        context.close();browser.close()
finally:
    server.shutdown();server.server_close();thread.join(timeout=3)
