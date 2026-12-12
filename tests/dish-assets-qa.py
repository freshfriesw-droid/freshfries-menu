"""Exact existing approved menu images, extracted without re-encoding.
All browser requests fulfilled from the checkout; no external calls or order events.
"""
import base64, hashlib, re, shutil, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root = Path(__file__).resolve().parents[1]
source = (root/'index.html').read_text(encoding='utf-8')
baseline = subprocess.check_output(['git','show','1ce14d3417f2eadbe28eb97f9873a2f465967c6f:index.html'],cwd=root).decode('utf-8')
def block(s):
    return re.search(r'const DISH_IMAGES\s*=\s*\{[\s\S]*?\n\s*\};',s).group()
old = dict(re.findall(r"^\s*([a-z]\d+): 'data:image/jpeg;base64,([A-Za-z0-9+/=]+)'",block(baseline),re.M))
new = dict(re.findall(r"^\s*([a-z]\d+): '(\./assets/menu-dishes/[a-f0-9]{40}\.jpg)'",block(source),re.M))
assert len(old)==30 and new.keys()==old.keys()
assert len(set(new.values()))==len(set(old.values()))
assert not re.search(r'data:image/jpeg;base64,',block(source))
assert len(block(source))<5000
assert 'loading="lazy" decoding="async"' in source
for key, rel in new.items():
    data=(root/rel.removeprefix('./')).read_bytes()
    assert data==base64.b64decode(old[key],validate=True),key
    assert data.startswith(b'\xff\xd8') and data.endswith(b'\xff\xd9'),key
    blob=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
    assert Path(rel).stem==blob,key
print('PASS exact original JPEG bytes, all 30 option mappings, deduplicated immutable asset names',flush=True)
with sync_playwright() as pw:
    chrome=shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context()
    allowed={rel.removeprefix('./') for rel in new.values()}
    def route(r):
        from urllib.parse import urlsplit
        u=urlsplit(r.request.url)
        path=u.path.lstrip('/')
        if u.netloc!='dish-fixture.invalid':return r.abort()
        if path in allowed:
            return r.fulfill(status=200,content_type='image/jpeg',body=(root/path).read_bytes())
        if path in ('','index.html'):
            return r.fulfill(status=200,content_type='text/html',body='<html><body></body></html>')
        return r.abort()
    context.route('**/*',route)
    for url in ('https://dish-fixture.invalid/','https://dish-fixture.invalid/?ff360=items','https://dish-fixture.invalid/index.html#ff-local-v1=fixture'):
        p=context.new_page();p.goto(url)
        result=p.evaluate("""async mapping=>Promise.all(Object.entries(mapping).map(async ([id,src])=>{const img=new Image();img.src=src;await img.decode();return [id,img.naturalWidth,img.naturalHeight]}))""",new)
        assert len(result)==30 and all(w>0 and h>0 for _,w,h in result)
        p.close()
    context.close();browser.close()
print('PASS Chromium decoded each approved asset on root, integration query and local-QR URL',flush=True)

# Route interception above deliberately disables the browser HTTP cache.
# Exercise an actual loopback HTTP server instead, with no route interception.
# Apply only the exact header entries checked into the Pages asset directory.
import gzip
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
header_text=(root/'_headers').read_text(encoding='utf-8')
header_rows=re.findall(r'^(/assets/(?:menu-dishes/[a-f0-9]{40}\.jpg|brand-static/[a-f0-9]{40}\.(?:png|mp4)))\n  Cache-Control: (public, max-age=31536000, immutable)$',header_text,re.M)
brand_paths={
    '/assets/brand-static/9ba2fd6a67aea9de5392cfb9769ba6452fdcfc9b.png':'assets/ff-logo-v1.1-web-1024.png',
    '/assets/brand-static/e3c33cfc65d1ef8d49a4b41be415cf4881099287.mp4':'brand/logo-loop.mp4',
}
for path, original in brand_paths.items():
    data=(root/path.lstrip('/')).read_bytes()
    assert data==subprocess.check_output(['git','show','1ce14d3417f2eadbe28eb97f9873a2f465967c6f:'+original],cwd=root),path
    assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==Path(path).stem,path
assert './assets/brand-static/9ba2fd6a67aea9de5392cfb9769ba6452fdcfc9b.png' in source
assert './assets/brand-static/e3c33cfc65d1ef8d49a4b41be415cf4881099287.mp4' in (root/'brand-motion.js').read_text(encoding='utf-8')
print('PASS exact approved static logo and animation bytes, content-addressed',flush=True)
cache_headers=dict(header_rows)
expected_paths={'/'+rel.removeprefix('./') for rel in new.values()}
assert len(header_rows)==len(cache_headers)==len(expected_paths)+len(brand_paths)
assert set(cache_headers)==expected_paths|set(brand_paths)
assert header_text=='\n\n'.join(path+'\n  Cache-Control: '+cache_headers[path] for path in sorted(cache_headers))+'\n'
requests=Counter()
transferred=Counter()
static_scripts={
    '/'+p.removeprefix('./').split('?')[0]
    for p in re.findall(r'<script\b[^>]+src="(\./[^"]+\.js(?:\?[^"]*)?)"',source)
}
assert len(static_scripts)==4
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        path=urlsplit(self.path).path
        if path in cache_headers:
            requests[path]+=1
            body=(root/path.lstrip('/')).read_bytes()
            mime='image/jpeg' if path.endswith('.jpg') else 'image/png' if path.endswith('.png') else 'video/mp4'
            cache=cache_headers[path]
        elif path=='/':
            body=b'<!doctype html><meta charset="utf-8"><body></body>'
            mime='text/html; charset=utf-8'
            cache='no-store'
        elif path=='/index.html' or path in static_scripts:
            body=(root/path.lstrip('/')).read_bytes()
            mime='text/html; charset=utf-8' if path.endswith('.html') else 'application/javascript'
            cache='no-store'
        else:
            self.send_error(404);return
        # Conservative local model: do not cache the HTML or four mutable scripts.
        # gzip models a compressed static response; actual provider headers may differ.
        compressed=path=='/index.html' or path in static_scripts
        if compressed:body=gzip.compress(body,mtime=0)
        transferred[path]+=len(body)
        self.send_response(200)
        self.send_header('Content-Type',mime)
        self.send_header('Cache-Control',cache)
        if compressed:self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers();self.wfile.write(body)
server=ThreadingHTTPServer(('127.0.0.1',0),Fixture)
thread=Thread(target=server.serve_forever,daemon=True);thread.start()
origin='http://127.0.0.1:'+str(server.server_port)
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
        context=browser.new_context(service_workers='block')
        page=context.new_page()
        def visit(query):
            page.goto(origin+'/?visit='+query)
            dimensions=page.evaluate("""async mapping=>Promise.all(Object.values(mapping).map(async src=>{const img=new Image();document.body.append(img);img.src=src;await img.decode();return [img.naturalWidth,img.naturalHeight]}))""",new)
            assert len(dimensions)==30 and all(w>0 and h>0 for w,h in dimensions)
        visit('cold')
        assert set(requests)==expected_paths and all(n==1 for n in requests.values()),requests
        cold_bytes=sum((root/path.lstrip('/')).stat().st_size*n for path,n in requests.items())
        cold=requests.copy()
        visit('warm')
        assert requests==cold,('warm visit re-requested immutable JPEGs',requests-cold)
        print(f'PASS local HTTP cache: cold JPEG body bytes={cold_bytes}; warm JPEG body bytes=0; 26 exact JPEG rules',flush=True)
        context.close()
        # Separate complete first-party static inventory, with a fresh cache.
        # Fetch (do not execute) real HTML/scripts and complete media resources.
        # No navigation to the application, API call, order event or CDN request.
        requests.clear();transferred.clear()
        context=browser.new_context(service_workers='block')
        page=context.new_page()
        page.goto(origin+'/?inventory=fixture')
        inventory=sorted(expected_paths|set(brand_paths)|static_scripts|{'/index.html'})
        def measure():
            sizes=page.evaluate("""async paths=>Promise.all(paths.map(async path=>{
                const r=await fetch(path);if(!r.ok)throw Error('static fixture unavailable');
                return [path,(await r.arrayBuffer()).byteLength];
            }))""",inventory)
            assert dict(sizes)=={path:(root/path.lstrip('/')).stat().st_size for path in inventory}
        before=transferred.copy()
        measure()
        cold=transferred-before
        assert set(cold)==set(inventory) and all(v>0 for v in cold.values())
        before=transferred.copy()
        # A second document in the same browser context reuses the HTTP cache.
        page.goto(origin+'/?inventory=warm')
        measure()
        warm=transferred-before
        assert all(warm[path]==0 for path in expected_paths|set(brand_paths)),warm
        mutable={'/index.html'}|static_scripts
        assert all(warm[path]>0 for path in mutable)
        total=sum(warm[path] for path in inventory)
        print(f'PASS local first-party static inventory: cold encoded body bytes={sum(cold.values())}; warm encoded body bytes={total}; cached 26 JPEGs, PNG and complete MP4; HTML and mutable JS re-fetched',flush=True)
        print('OBSERVATION local static payload below 100000 bytes='+str(total<100000)+'; excludes CDN, API, response headers, actual playback range requests and published delivery',flush=True)
        context.close();browser.close()
finally:
    server.shutdown();server.server_close();thread.join(timeout=3)
