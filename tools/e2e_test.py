#!/usr/bin/env python3
"""End-to-end check in a real browser. Starts shAIker on a scratch data folder, clicks through the main flows
and fails loudly on any console error.  Needs: pip install playwright, and Chrome.

  python3 tools/e2e_test.py [--chrome /usr/bin/google-chrome] [--port 8123]"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser(); ap.add_argument('--chrome', default='/usr/bin/google-chrome'); ap.add_argument('--port', default='8123')
a = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data = tempfile.mkdtemp(prefix='shaiker-e2e-')
srv = subprocess.Popen([sys.executable, os.path.join(ROOT, 'app', 'server.py')], env=dict(os.environ, SHAIKER_DATA=data, SHAIKER_PORT=a.port), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
B = f'http://localhost:{a.port}'
get = lambda p: json.load(urllib.request.urlopen(B + '/api/' + p))
for _ in range(40):
    try:
        get('health'); break
    except Exception:
        time.sleep(0.25)
ok = fails = 0
def check(name, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  ok  ', name)
    else: fails += 1; print('  FAIL', name, extra)
errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=a.chrome)
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
        pg = ctx.new_page()
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        go = lambda h: (pg.goto(B + '/' + h), pg.wait_for_timeout(500))
        meta = get('meta'); drinks = get('drinks')['drinks']
        check('library loaded', len(drinks) >= 10, len(drinks))
        # --- bar: add, typo suggestion, alias, remove + undo
        go('#/bar')
        pg.fill('#add', 'gin, campri, sweet vermouth'); pg.click('#addf button.btn.primary'); pg.wait_for_timeout(600)
        check('typo offers "Did you mean"', 'Did you mean' in pg.inner_text('#app') and 'Campari' in pg.inner_text('.callout.warn'))
        pg.click('[data-sugyes]'); pg.wait_for_timeout(600)
        items = {i['item'] for i in get('bar')['items']}
        check('gin, campari, sweet vermouth in bar', {'gin', 'campari', 'sweet vermouth'} <= items, items)
        v = next(i for i in get('bar')['items'] if i['item'] == 'sweet vermouth')
        check('vermouth lands in the fridge with a use-by date', v['place'] == 'Fridge' and v['use_by'], v)
        neg = get('drink/negroni')
        check('negroni can be made now', neg['tier'] == 0, neg['missing'])
        pg.click('[data-rm="campari"]'); pg.wait_for_timeout(400)
        check('remove works', 'campari' not in {i['item'] for i in get('bar')['items']})
        pg.click('#toast .tact'); pg.wait_for_timeout(700)
        check('undo restores it', 'campari' in {i['item'] for i in get('bar')['items']})
        old = '2020-01-01'
        pg.fill('[data-opened="sweet vermouth"]', old); pg.dispatch_event('[data-opened="sweet vermouth"]', 'change'); pg.wait_for_timeout(600)
        check('old opened date warns', 'Check these' in pg.inner_text('#app') and 'past its best' in pg.inner_text('#app'))
        pg.locator('[data-quick]').first.click(); pg.wait_for_timeout(500)
        check('quick-add chip adds', len(get('bar')['items']) == 4)
        # --- substitutes
        subs = json.load(open(os.path.join(data, 'library', 'substitutes.json')))
        ing = get('meta')['ingredients']; ids = {i['id'] for i in ing}
        used = {n for d in drinks for n in d['needs']}
        pair = next((s for s in subs if s['quality'] in ('good', 'ok') and s['need'] in used and s['use'] in ids and s['use'] not in used | {'gin'} or
                     (s['quality'] in ('good', 'ok') and s['need'] in used and s['use'] in ids)), None)
        if pair:
            d = next(x for x in drinks if pair['need'] in x['needs'])
            req = urllib.request.Request(B + '/api/bar', json.dumps({'remove': [pair['need']], 'add': [pair['use']], 'exact': True}).encode(), {'Content-Type': 'application/json'})
            urllib.request.urlopen(req)
            go('#/d/' + d['id'])
            t = pg.inner_text('.ing')
            check(f'swap shown on {d["id"]} ({pair["use"]} for {pair["need"]})', 'Use your' in t or 'works the same' in t, t[:200])
        # --- drink page: units, servings, batch
        go('#/d/negroni')
        t1 = pg.inner_text('.ing ul')
        pg.click('#d-units [data-v=ml]'); pg.wait_for_timeout(500)
        check('units switch to ml', '30 ml' in pg.inner_text('.ing ul') and 'oz' in t1)
        pg.click('#d-serv [data-v="4"]'); pg.wait_for_timeout(400)
        check('4 drinks scales', '120 ml' in pg.inner_text('.ing ul'))
        pg.click('#d-serv [data-v=batch]'); pg.wait_for_timeout(400)
        check('batch adds dilution water', 'Water' in pg.inner_text('.ing') and 'in the jug' in pg.inner_text('.ing'))
        pg.click('#d-units [data-v=oz]'); pg.wait_for_timeout(400); pg.click('#d-serv [data-v="1"]'); pg.wait_for_timeout(300)
        # --- make it
        go('#/make/negroni')
        check('make mode set-up', 'Set up' in pg.inner_text('#app'))
        pg.click('#next'); pg.wait_for_timeout(200)
        check('make mode steps', 'Step 1' in pg.inner_text('#app'))
        # --- party list
        go('#/d/negroni'); pg.click('.info [data-party]'); pg.wait_for_timeout(400)
        other = next(x for x in drinks if x['id'] != 'negroni' and x['tier'] >= 2 and any(n in ('lime juice', 'lemon juice') for n in x['needs']) and x['serves'] == 1)
        go('#/d/' + other['id']); pg.click('.info [data-party]'); pg.wait_for_timeout(400)
        go('#/party')
        pg.fill('#guests', '10'); pg.dispatch_event('#guests', 'change'); pg.wait_for_timeout(600)
        P = get('party')
        check('party of 10 with 2 drinks = 20', P['guests'] == 10 and P['total_drinks'] == 20, P['total_drinks'])
        check('list has things to buy, citrus counted in fruit', P['to_buy'] and any(any(f in i['buy'] for f in ('lime', 'lemon', 'orange', 'grapefruit')) for i in P['to_buy'] + P['have']), [i['buy'] for i in P['to_buy']])
        check('ice estimated', P['ice'] and P['ice']['lb'] > 0)
        pg.locator('[data-check]').first.check(); pg.wait_for_timeout(500)
        check('tick is saved', any(i['checked'] for i in get('party')['to_buy']))
        check('share text is plain text', 'party list' in get('party')['text'] and '[x]' in get('party')['text'])
        pg.fill('#exi', 'napkins'); pg.click('#exf button'); pg.wait_for_timeout(500)
        check('extra item added', any(e['item'] == 'napkins' for e in get('party')['extras']))
        first = next(i for i in get('party')['to_buy'] if i['checked'])
        pg.click('#p-bought'); pg.wait_for_timeout(700)
        check('bought moves ticked item to the bar', first['item'] in {i['item'] for i in get('bar')['items']}, first['item'])
        # --- syrups
        go('#/syrups'); sy = get('syrups')[0]
        go('#/s/' + sy['id']); pg.click('#s-made'); pg.wait_for_timeout(600)
        row = next((i for i in get('bar')['items'] if i['item'] == sy['makes_item']), None)
        check('made syrup is in the fridge with its keeps_days', row and row['place'] == 'Fridge' and row['shelf_days'] == sy['keeps_days'], row)
        # --- add a drink and a syrup
        go('#/add')
        pg.fill('[name=name]', 'Test Gimlet'); pg.fill('[name=ingredients]', '2 oz gin\n3/4 oz fresh lime juice\n1/2 oz simple syrup\ntop with soda water'); pg.fill('[name=steps]', 'Shake with ice for 12 seconds.\nStrain.')
        pg.click('#pv'); pg.wait_for_timeout(400)
        check('ingredient preview matches lines', 'Lime juice' in pg.inner_text('#prev') and 'Top' in pg.inner_text('#prev'), pg.inner_text('#prev')[:200])
        pg.click('#af button.primary'); pg.wait_for_timeout(900)
        check('own drink saved and opened', pg.url.endswith('#/d/test-gimlet') and get('drink/test-gimlet')['mine'])
        # --- measure
        go('#/measure')
        check('converter 1.5 oz = 44.4 ml', '44.4 ml' in pg.inner_text('#cv-out'))
        check('negroni estimate about 22% ABV', '22' in pg.inner_text('#ab-out').split('%')[0], pg.inner_text('#ab-out')[:60])
        check('batching output', 'drinks.' in pg.inner_text('#bt-out') and 'water' in pg.inner_text('#bt-out'))
        check('sugar helper', 'two thirds' in pg.inner_text('#sg-out'))
        # --- backup and restore
        go('#/settings')
        with pg.expect_download() as dl:
            pg.click('a.bkopt[href="/api/backup"]')
        path = os.path.join(data, 'bk.zip'); dl.value.save_as(path)
        n_before = len(get('bar')['items'])
        urllib.request.urlopen(urllib.request.Request(B + '/api/bar', json.dumps({'remove': ['gin']}).encode(), {'Content-Type': 'application/json'}))
        urllib.request.urlopen(urllib.request.Request(B + '/api/drink/test-gimlet/delete', b'{}', {'Content-Type': 'application/json'}))
        pg.set_input_files('#rs-file', path); pg.wait_for_timeout(700)
        check('restore asks first', 'Restore the backup' in pg.inner_text('#rs-out'))
        pg.click('#rs-go'); pg.wait_for_timeout(1200)
        check('restore brings back the bar and own drinks', len(get('bar')['items']) == n_before and any(d['id'] == 'test-gimlet' for d in get('drinks')['drinks']), pg.inner_text('#rs-out'))
        # --- every page renders, at phone size too
        ph = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True).new_page()
        ph.on('console', lambda m: errs.append('phone: ' + m.text) if m.type == 'error' else None)
        ph.on('pageerror', lambda e: errs.append('phone pageerror: ' + str(e)))
        for h in ['#/', '#/d/negroni', '#/make/negroni', '#/bar', '#/party', '#/syrups', '#/s/' + sy['id'], '#/measure', '#/ask', '#/add', '#/help', '#/help/subs', '#/settings', '#/about', '#/credits']:
            for page in (pg, ph):
                page.goto(B + '/' + h); page.wait_for_timeout(450)
                t = page.inner_text('#app')
                if "didn't load" in t or len(t) < 40: check(f'{h} renders', False, t[:80])
            w = ph.evaluate('document.documentElement.scrollWidth')
            if w > 391: check(f'{h} fits a phone', False, w)
        check('all pages render on desktop and phone', True)
        b.close()
    check('no console errors', not errs, errs[:5])
finally:
    srv.terminate(); shutil.rmtree(data, ignore_errors=True)
print(f'{ok} passed, {fails} failed')
sys.exit(1 if fails else 0)
