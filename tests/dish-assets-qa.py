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
