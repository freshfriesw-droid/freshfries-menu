"""KH decision 248: the add-on window names its destination and really goes there.
Runs the checked-out index.html offline; every external request is aborted."""
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
page_html = (root/'index.html').read_text(encoding='utf-8')
# Tailwind is served by a CDN; only the utilities this behaviour depends on are needed.
css = '<style>.hidden{display:none!important}.fixed{position:fixed}.inset-0{inset:0}.sticky{position:sticky}.top-0{top:0}.z-30{z-index:30}.z-50{z-index:50}</style>'
page_html = page_html.replace('</head>', css+'</head>', 1)

# KH decision 247: wording that must not reach customers.
for phrase in ('الوجبات الرئيسية', 'الوجبة الرئيسية', 'وجبة رئيسية', 'القائمة الأساسية'):
    assert phrase not in page_html, phrase

MAIN, BURGER = ('الانتقال إلى الأصناف الرئيسية', '#sec-main'), ('الانتقال إلى أصناف البرجر', '#sec-burger')
SMASH = ('الانتقال إلى سماش فرايز', '#menuContainer [data-card-id="m3"]')
MAIN_PICK = 'اختر صنفًا من الأصناف الرئيسية أولًا'
BOTH_PICK = 'اختر صنفًا من الأصناف الرئيسية أو صنف برجر أولًا'
EXPECTED = {
    'a1': (MAIN_PICK, [MAIN]),
    'a2': (MAIN_PICK, [MAIN]),
    'a3': ('اختر صنف برجر أو سماش فرايز أولًا', [BURGER, SMASH]),
    'a4': (MAIN_PICK, [MAIN]),
    'a5': (MAIN_PICK, [MAIN]),
    'a6': ('اختر صنف برجر أولًا', [BURGER]),
    'a7': (BOTH_PICK, [MAIN, BURGER]),
    'a8': (BOTH_PICK, [MAIN, BURGER]),
}

with sync_playwright() as pw:
    chrome = shutil.which('chromium') or shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser = pw.chromium.launch(executable_path=chrome, headless=True, args=['--no-sandbox'])
    for width in (390, 1280):
        # Reduced motion does not affect scripted smooth scrolling, so wait for the scroll to settle.
        context = browser.new_context(viewport={'width': width, 'height': 850})
        context.route('**/*', lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body=page_html)
                      if r.request.url == 'https://menu-fixture.invalid/' else r.abort())
        for addon, (pick, buttons) in EXPECTED.items():
            for index, (label, target) in enumerate(buttons):
                p = context.new_page()
                p.goto('https://menu-fixture.invalid/')
                # Hostile starting point: category filter plus a search that hides the destination.
                p.locator('#categoryTabs [data-cat="addons"]').click()
                name = p.evaluate('id=>ITEM_MAP[id].name', addon)
                p.locator('#searchInput').fill(name)
                p.locator(f'#menuContainer [data-card-id="{addon}"] h4').click()
                body = p.locator('#assignAddonBody')
                assert pick in body.inner_text(), (addon, body.inner_text())
                found = [t.strip() for t in body.locator('button').all_inner_texts()]
                assert found == [b[0] for b in buttons], (addon, found)
                body.locator('button').nth(index).click()
                assert p.locator('#assignAddonModal').is_hidden(), addon
                assert p.locator('#searchInput').input_value() == '' and p.evaluate('state.searchQuery') == '', addon
                p.wait_for_function("""()=>{const y=scrollY,same=window.__y===y;window.__y=y;window.__n=same?(window.__n||0)+1:0;return window.__n>5}""", polling=100)
                top = p.locator(target).evaluate('e=>e.getBoundingClientRect().top')
                bar = p.locator('#stickyBar').evaluate('e=>e.getBoundingClientRect().bottom')
                assert bar <= top <= bar + 40, (width, addon, label, top, bar)
                p.close()
        # With an accepting item already in the cart, the window still assigns the add-on.
        p = context.new_page()
        p.goto('https://menu-fixture.invalid/')
        p.locator('#menuContainer [data-card-id="b1"] h4').click()
        p.evaluate("document.querySelectorAll('[role=dialog]').forEach(d=>closeModal(d.id));openAssignAddonModal('a6')")
        assert p.locator('#assignAddonBody [data-go-cat]').count() == 0
        p.locator('#assignAddonBody [data-assign-act="inc"]').first.click()
        assert p.evaluate("Object.values(state.itemAddons).some(a=>a.cheddar_slice===1)")
        context.close()
        print(f'PASS {width} every linked add-on names and reaches its destination', flush=True)
    browser.close()
