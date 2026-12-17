"""Read-only deployment parity; compare actual hosted bytes to checked-out release."""
import argparse, hashlib, re, time, urllib.request, urllib.parse
from pathlib import Path

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description='Read-only exact static release parity')
parser.add_argument('--preview',action='store_true',help='Read only the fixed development branch preview, never the public customer domain')
args=parser.parse_args()
origin='https://chatgpt-f5-menu-counter-evid.freshfries-menu.pages.dev/' if args.preview else 'https://menu.freshfriesz.com/'
expected_host=urllib.parse.urlsplit(origin).netloc
class SameHostRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        target=urllib.parse.urlsplit(newurl)
        if target.scheme!='https' or target.netloc!=expected_host:
            raise ValueError('unexpected redirect destination')
        return super().redirect_request(req,fp,code,msg,headers,newurl)
opener=urllib.request.build_opener(SameHostRedirect())
source=(root/'index.html').read_bytes()
beacon=re.compile(rb'<script type="module" src="https://static\.cloudflareinsights\.com/beacon\.min\.js/v[0-9a-f]+" integrity="sha512-[A-Za-z0-9+/=]+" data-cf-beacon=\'\{[^<>\r\n]*\}\' crossorigin="anonymous"></script>\n(?=</body>\s*</html>\s*\Z)')
paths=re.findall(rb'<script\b[^>]+src="(\./[^"]+\.js(?:\?[^"]*)?)"',source)
assert len(paths)==4 and len(set(paths))==4
checks=[('',source,True),('index.html',source,True),('?ff360=items',source,True)]
for raw in paths:
    path=raw.decode().removeprefix('./')
    local=path.split('?')[0]
    assert '/' not in local
    checks.append((path,(root/local).read_bytes(),False))
# Check actual published local photo bytes too.
images=sorted(set(re.findall(rb"'(\./assets/menu-dishes/[a-f0-9]{40}\.jpg)'",source)))
assert images
for raw in images:
    path=raw.decode().removeprefix('./')
    checks.append((path,(root/path).read_bytes(),False))
brand_assets=('assets/brand-static/9ba2fd6a67aea9de5392cfb9769ba6452fdcfc9b.png','assets/brand-static/e3c33cfc65d1ef8d49a4b41be415cf4881099287.mp4')
assert ('./'+brand_assets[0]).encode() in source
assert ('./'+brand_assets[1]).encode() in (root/'brand-motion.js').read_bytes()
for path in brand_assets:
    checks.append((path,(root/path).read_bytes(),False))
for attempt in range(12):
    failures=[]
    for path, expected, html in checks:
        url=urllib.parse.urljoin(origin,path)
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'FF360 release parity QA','Cache-Control':'no-cache','Pragma':'no-cache'})
            with opener.open(req,timeout=15) as response:
                assert response.status==200
                assert urllib.parse.urlsplit(response.url).scheme=='https' and urllib.parse.urlsplit(response.url).netloc==expected_host
                if path.startswith('assets/menu-dishes/') or path in brand_assets:
                    directives={v.strip().lower() for h in response.headers.get_all('Cache-Control',[]) for v in h.split(',')}
                    assert {'public','max-age=31536000','immutable'}<=directives
                    assert not directives.intersection({'no-cache','no-store','private','must-revalidate'})
                    assert {v for v in directives if v.startswith('max-age=')}=={'max-age=31536000'}
                actual=response.read(5_000_001)
            normalized,count=beacon.subn(b'',actual) if html else (actual,0)
            assert actual==expected or (html and count==1 and normalized==expected)
            print('PASS exact',path or '/',hashlib.sha256(expected).hexdigest(),flush=True)
        except Exception as exc:
            failures.append(path or '/')
            print('Mismatch/unavailable',attempt+1,path or '/',type(exc).__name__,flush=True)
    if not failures:
        print('PASS exact '+('development preview' if args.preview else 'published menu')+' HTML, all four local JS assets, dish images and brand assets',flush=True)
        break
    if attempt==11:
        raise AssertionError('Deployment not verified: '+', '.join(failures))
    time.sleep(20)
