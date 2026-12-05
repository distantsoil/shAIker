#!/usr/bin/env python3
"""Take the README screenshots (and optionally every page in light and dark, desktop and phone).

  python3 tools/make_demo.py demo-data
  SHAIKER_DATA=demo-data SHAIKER_PORT=8100 python3 app/server.py &
  python3 tools/screenshots.py                 # the README set, into docs/screenshots
  python3 tools/screenshots.py --all out-dir   # every page, 1440x900 and 390x844, light and dark"""
import os, sys
from playwright.sync_api import sync_playwright

B = os.environ.get('SHAIKER_URL', 'http://localhost:8100')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = {'cocktails': '#/', 'drink': '#/d/margarita', 'make': '#/make/margarita', 'bar': '#/bar', 'party': '#/party', 'syrups': '#/syrups', 'syrup': '#/s/simple-syrup',
         'measure': '#/measure', 'ask': '#/ask', 'add': '#/add', 'help': '#/help', 'help-substitutes': '#/help/subs', 'settings': '#/settings', 'about': '#/about', 'credits': '#/credits'}
README = [('cocktails', 'd', 'light'), ('drink', 'd', 'light'), ('bar', 'd', 'light'), ('party', 'd', 'light'), ('make', 'm', 'light'), ('cocktails-dark', 'd', 'dark'), ('drink-phone-dark', 'm', 'dark')]
all_dir = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == '--all' else None
out = all_dir or os.path.join(ROOT, 'docs', 'screenshots')
os.makedirs(out, exist_ok=True)
problems = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    def shoot(name, page, size, scheme, scale=1):
        ctx = b.new_context(viewport={'width': 1440, 'height': 900} if size == 'd' else {'width': 390, 'height': 844}, color_scheme=scheme, device_scale_factor=scale,
                            is_mobile=size == 'm', has_touch=size == 'm')
        pg = ctx.new_page()
        pg.on('console', lambda m: problems.append(f'{name}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: problems.append(f'{name}: {e}'))
        pg.goto(B + '/' + PAGES[page]); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(900)
        if page == 'make':
            pg.click('#next'); pg.wait_for_timeout(300)
        if pg.evaluate('document.documentElement.scrollWidth - window.innerWidth') > 1:
            problems.append(f'{name}: wider than the screen')
        pg.screenshot(path=os.path.join(out, name + '.png'))
        ctx.close()
    if all_dir:
        for page in PAGES:
            for size in 'dm':
                for scheme in ('light', 'dark'):
                    shoot(f"{page}-{'desktop' if size == 'd' else 'phone'}-{scheme}", page, size, scheme)
    else:
        for name, size, scheme in README:
            shoot(name, name.split('-')[0], size, scheme, 2 if size == 'm' else 1)
    b.close()
for x in problems:
    print('PROBLEM', x)
print(f'{len(os.listdir(out))} files in {out}, {len(problems)} problems')
