"""shAIker: a home bar. Cocktails ranked by what's on your shelf, substitutes, house syrups and a party list.
Web UI (/), JSON API (/api/*) and an MCP endpoint (/mcp) share one engine.
The drink library ships with the app (data-seed/) and is copied into the data folder on first start.
Your own drinks live as JSON in <data>/user; the bar, party list and history live in <data>/state.db."""
import os, json, re, glob, sqlite3, threading, time, shutil, hashlib, datetime, math
from mcp.server.fastmcp import FastMCP
from starlette.responses import JSONResponse, FileResponse, Response

VERSION = '0.1'
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('SHAIKER_DATA', '/data')
WEB = os.environ.get('SHAIKER_WEB', os.path.join(HERE, 'web'))
SEED = os.environ.get('SHAIKER_SEED', os.path.join(HERE, 'data-seed'))
PORT = int(os.environ.get('SHAIKER_PORT', '8000'))
LIB, USER = f'{DATA}/library', f'{DATA}/user'
UIMG = f'{USER}/images'
LOCK = threading.Lock()

# Things every kitchen has. Never counted against a drink and never put on a shopping list.
ASSUMED = {'water', 'ice', 'hot water', 'boiling water', 'cold water', 'crushed ice', 'ice cubes', 'filtered water', 'ice cube'}
FAMILIES = ['sour', 'stirred', 'highball', 'fizz', 'collins', 'julep', 'tiki', 'flip', 'punch', 'hot', 'frozen', 'shot', 'low-abv', 'mocktail', 'other']
GLASSES = ['coupe', 'martini', 'rocks', 'double-rocks', 'highball', 'collins', 'nick-and-nora', 'copper-mug', 'hurricane', 'tiki', 'wine', 'flute', 'mug', 'julep-cup', 'shot']
METHODS = ['shake', 'stir', 'build', 'blend', 'swizzle', 'throw', 'muddle-shake', 'layer']
ICES = ['none', 'cubes', 'large cube', 'crushed', 'pebble']
UNITS = ['oz', 'ml', 'dash', 'barspoon', 'tsp', 'tbsp', 'drop', 'piece', 'leaf', 'sprig', 'slice', 'wedge', 'top', 'splash', 'cup', 'scoop']
PLACES = ['Bar shelf', 'Fridge', 'Freezer', 'Pantry']
WHERE = {'bar': 'Bar shelf', 'fridge': 'Fridge', 'freezer': 'Freezer', 'pantry': 'Pantry'}
# Bar convention: 1 oz is poured as 30 ml. Small measures are typical figures.
ML = {'oz': 30.0, 'ml': 1.0, 'cl': 10.0, 'dash': 0.9, 'barspoon': 5.0, 'tsp': 5.0, 'tbsp': 15.0, 'drop': 0.05, 'splash': 7.5, 'cup': 240.0, 'scoop': 60.0}
# Water that melts into the drink while you mix it, as a share of what went in. Estimates.
DILUTION = {'stir': 0.22, 'shake': 0.25, 'muddle-shake': 0.25, 'throw': 0.2, 'build': 0.12, 'swizzle': 0.3, 'blend': 0.4, 'layer': 0.0}
ABV_TYPE = {'spirit': 40, 'liqueur': 24, 'fortified-wine': 17, 'wine': 12, 'beer': 5, 'bitters': 44}
ABV_HINT = [(r'overproof|151|navy strength', 57), (r'absinthe', 60), (r'green chartreuse', 55), (r'yellow chartreuse', 43), (r'cointreau|grand marnier|dry curacao|curaçao|curacao', 40),
            (r'benedictine|bénédictine|drambuie', 40), (r'maraschino', 32), (r'fernet', 39), (r'campari', 24), (r'aperol', 11), (r'amaretto', 28), (r'cynar', 16.5),
            (r'coffee liqueur|kahl', 20), (r'irish cream|baileys', 17), (r'elderflower|st[- ]germain', 20), (r'triple sec', 30), (r'creme de|crème de', 20), (r'sloe gin', 26),
            (r'falernum', 11), (r'pimm', 25), (r'amaro', 28), (r'sherry', 17), (r'port', 20), (r'lillet|cocchi|vermouth', 16.5), (r'sake', 15), (r'cider', 5), (r'cachaça|cachaca|pisco', 40)]

try:
    from mcp.server.transport_security import TransportSecuritySettings
    mcp = FastMCP('shaiker', host='0.0.0.0', port=PORT, stateless_http=True,
                  transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))
except Exception:
    mcp = FastMCP('shaiker', host='0.0.0.0', port=PORT, stateless_http=True)

# ---------- data ----------
def jload(p, d=None):
    try:
        with open(p, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return d

def jsave(p, x):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(x, f, indent=1, ensure_ascii=False)
    os.replace(tmp, p)

def norm(s):
    return re.sub(r'\s+', ' ', str(s or '').strip().lower())

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', norm(s)).strip('-')

ING, ALIAS, FOLD, D, SY, SUBS = {}, {}, {}, {}, {}, {}

def seed_hash():
    h = hashlib.sha1()
    for p in sorted(glob.glob(f'{SEED}/**/*', recursive=True)):
        if os.path.isfile(p):
            h.update(os.path.relpath(p, SEED).encode())
            h.update(str(os.path.getsize(p)).encode())
            if p.endswith(('.json', '.md')):
                with open(p, 'rb') as f:
                    h.update(f.read())
    return h.hexdigest()

def sync_seed():
    """Copy the drink library that ships with the app into the data folder. Runs on first start and again
    whenever a new version ships a changed library. A library you imported yourself is left alone."""
    if not os.path.isfile(f'{SEED}/cocktails.json'):
        return
    mark = jload(f'{LIB}/.seed', {}) or {}
    sh = seed_hash()
    if os.path.isfile(f'{LIB}/cocktails.json') and (mark.get('source') == 'import' or mark.get('hash') == sh):
        return
    tmp = LIB + '.new'
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(SEED, tmp)
    jsave(f'{tmp}/.seed', {'source': 'seed', 'hash': sh, 'copied': time.strftime('%Y-%m-%dT%H:%M:%S')})
    shutil.rmtree(LIB, ignore_errors=True)
    os.replace(tmp, LIB)

def fold(s):
    """Spelling-proof key: lowercase, no accents or punctuation, whisky = whiskey, singular words."""
    import unicodedata
    t = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    t = re.sub(r"[’'`.]", '', t)
    t = re.sub(r'[^a-z0-9%]+', ' ', t).strip()
    t = re.sub(r'^(fresh|freshly squeezed|fresh squeezed|chilled|cold) ', '', t)
    out = []
    for w in t.split():
        w = {'whisky': 'whiskey', 'whiskies': 'whiskey', 'liquor': 'liqueur', 'liqeur': 'liqueur', 'bitter': 'bitters', 'leaves': 'leaf', 'cherries': 'cherry',
             'berries': 'berry', 'st': 'saint', 'ste': 'saint'}.get(w, w)
        if len(w) > 3 and w.endswith('ies'):
            w = w[:-3] + 'y'
        elif len(w) > 3 and w.endswith('oes'):
            w = w[:-2]
        elif len(w) > 3 and w.endswith('s') and not w.endswith(('ss', 'us', 'is', 'bitters')):
            w = w[:-1]
        out.append(w)
    return ' '.join(out)

def resolve(name, fuzzy=False):
    """Any spelling of an ingredient -> (canonical id, how it matched).
    how: exact, alias (a brand or other name), spelling (accents, plurals, whisky/whiskey), partial ("angostura" for
    angostura bitters), close (a likely typo; only offered when fuzzy=True, as a suggestion), or new."""
    n = norm(name)
    if n in ING:
        return n, 'exact'
    if n in ALIAS:
        return ALIAS[n], 'alias'
    k = fold(n)
    if not k:
        return n, 'new'
    if k in FOLD:
        return FOLD[k], 'spelling'
    qt = set(k.split())
    cands = [(len(key.split()), key, i) for key, i in FOLD.items() if qt <= set(key.split())]
    if cands:
        m = min(c[0] for c in cands)
        ids = {c[2] for c in cands if c[0] == m}
        if len(ids) == 1:
            return ids.pop(), 'partial'
        if len(qt) > 1 or len(k) >= 6:
            return n, 'new'
    if fuzzy and len(k) >= 4:
        import difflib
        hit = difflib.get_close_matches(k, list(FOLD), n=1, cutoff=0.8)
        if hit:
            return FOLD[hit[0]], 'close'
    return n, 'new'

# Words that name a size, label or freshness rather than a different ingredient: "large limes" are limes, "organic
# fresh-squeezed orange juice" is orange juice. Words that change the drink (dry, sweet, aged, blanco, dark) are left alone.
VARIETY_RE = re.compile(r'^(?:(?:organic|fresh(?:ly)?(?:[- ]squeezed)?|squeezed|large|jumbo|extra[- ]large|medium|small|premium|'
                        r'pure|natural|original|classic|real|100%|not from concentrate|cold[- ]pressed|chilled)\s+)+')

def base_form(name):
    return VARIETY_RE.sub('', norm(name))

def canon(name):
    """Any spelling of an ingredient -> its canonical id (never guesses at typos)."""
    return resolve(name)[0]

def stub(n):
    return {'name': n[:1].upper() + n[1:], 'type': 'other', 'category': 'other', 'where': 'bar', 'shelf_days': None, 'aka': [], 'homemade': None, 'auto': True}

def prep_drink(d, mine=False):
    d = dict(d)
    d['id'] = slug(d.get('id') or d.get('name'))
    d['mine'] = mine
    d['family'] = d.get('family') if d.get('family') in FAMILIES else 'other'
    d['glass'] = d.get('glass') if d.get('glass') in GLASSES else 'rocks'
    d['method'] = d.get('method') if d.get('method') in METHODS else 'build'
    d['ice'] = d.get('ice') if d.get('ice') in ICES else 'none'
    d['strength'] = d.get('strength') if d.get('strength') in ('light', 'medium', 'strong', 'none') else 'medium'
    if not re.fullmatch(r'#[0-9a-fA-F]{6}', d.get('color') or ''):
        d['color'] = '#D9A441'
    ings = []
    for i in d.get('ingredients') or []:
        if not isinstance(i, dict) or not i.get('item'):
            continue
        i = dict(i)
        i['id'] = canon(i['item'])
        if i['id'] not in ING:
            ING[i['id']] = stub(i['id'])
        i['unit'] = i.get('unit') or 'piece'
        if not isinstance(i.get('amount'), (int, float)):
            i['amount'] = None
        ings.append(i)
    d['ingredients'] = ings
    d['base'] = [canon(b) for b in d.get('base') or []]
    d['steps'] = [s for s in d.get('steps') or [] if s]
    d['tags'] = [norm(t) for t in d.get('tags') or []]
    # Punches and other bowl-sized recipes make many servings. Use "serves" if given, else read it from the
    # description, else guess from the volume.
    vol = sum(ing_ml(i, d['glass']) for i in ings)
    m = re.search(r'\b(?:serves|makes)(?: about| around| roughly)? (\d+)', (d.get('description') or '').lower())
    sv = d.get('serves') if isinstance(d.get('serves'), int) and d.get('serves') > 0 else int(m.group(1)) if m else (round(vol / 150) if vol > 450 else 1)
    d['serves'] = max(1, min(60, sv))
    return d

def load():
    global ING, ALIAS, FOLD, D, SY, SUBS
    sync_seed()
    ING = {norm(k): dict(v) for k, v in {**(jload(f'{LIB}/ingredients.json', {}) or {}), **(jload(f'{USER}/ingredients.json', {}) or {})}.items()}
    ALIAS = {}
    for k, v in ING.items():
        v.setdefault('name', k.title()); v.setdefault('type', 'other'); v.setdefault('where', 'bar'); v.setdefault('aka', []); v.setdefault('homemade', None)
        v.setdefault('shelf_days', None); v.setdefault('category', v['type'])
        for a in [v['name']] + list(v.get('aka') or []):
            ALIAS.setdefault(norm(a), k)
    ALIAS = {a: k for a, k in ALIAS.items() if a not in ING}
    FOLD = {}
    for k in ING:
        FOLD[fold(k)] = k
    for a, k in ALIAS.items():
        FOLD.setdefault(fold(a), k)
    SY = {}
    for src, mine in ((f'{LIB}/syrups.json', False), (f'{USER}/syrups.json', True)):
        for s in jload(src, []) or []:
            if s.get('name'):
                s = dict(s, id=slug(s.get('id') or s['name']), mine=mine)
                s['ingredients'] = [dict(i, id=canon(i.get('item')), unit=i.get('unit') or 'piece') for i in s.get('ingredients') or [] if i.get('item')]
                for i in s['ingredients']:
                    ING.setdefault(i['id'], stub(i['id']))
                SY[s['id']] = s
    out = {}
    for src, mine in ((f'{LIB}/cocktails.json', False), (f'{USER}/cocktails.json', True)):
        for d in jload(src, []) or []:
            try:
                if d.get('name'):
                    d = prep_drink(d, mine)
                    out[d['id']] = d
            except Exception as e:
                print('skipped a drink that could not be read:', d.get('id'), e)
    D = out
    SUBS = {}
    rank = {'same': 0, 'good': 1, 'ok': 2}
    for s in jload(f'{LIB}/substitutes.json', []) or []:
        n, u, q = canon(s.get('need')), canon(s.get('use')), s.get('quality') if s.get('quality') in rank else 'ok'
        if not n or not u or n == u:
            continue
        SUBS.setdefault(n, []).append({'use': u, 'quality': q, 'note': s.get('note') or ''})
        if q == 'same' and not any(x['use'] == n for x in SUBS.get(u, [])):
            SUBS.setdefault(u, []).append({'use': n, 'quality': 'same', 'note': s.get('note') or ''})
    for v in SUBS.values():
        v.sort(key=lambda x: rank[x['quality']])
    # A syrup recipe and the ingredient it makes point at each other.
    for sid, s in SY.items():
        tgt = next((k for k, v in ING.items() if v.get('homemade') == sid), None) or canon(s['name'])
        s['makes_item'] = tgt
        if tgt in ING and not ING[tgt].get('homemade'):
            ING[tgt]['homemade'] = sid

def iname(i):
    return (ING.get(i) or {}).get('name') or i

def db():
    c = sqlite3.connect(f'{DATA}/state.db', timeout=10)
    c.row_factory = sqlite3.Row
    return c

def init_db():
    with db() as c:
        c.executescript('''
        create table if not exists bar(item text primary key, place text default 'Bar shelf', opened text, keeps int, added text);
        create table if not exists party(drink_id text primary key, count int, ord int, added text);
        create table if not exists checked(item text primary key);
        create table if not exists extras(item text primary key, amount text, checked int default 0);
        create table if not exists made(id integer primary key autoincrement, drink_id text, date text, rating int default 0, who text, note text);
        create table if not exists fav(drink_id text primary key, added text);
        create table if not exists settings(key text primary key, value text);''')

def setting(k, v=None):
    with db() as c:
        if v is not None:
            c.execute('insert or replace into settings values(?,?)', (k, v))
            return v
        r = c.execute('select value from settings where key=?', (k,)).fetchone()
        return r[0] if r else None

def touch():
    setting('stamp', f'{time.time():.3f}')

def today():
    return datetime.date.today().isoformat()

# ---------- the bar ----------
def shelf_days(item, keeps=None):
    return keeps if keeps else (ING.get(item) or {}).get('shelf_days')

def bar():
    with db() as c:
        rows = [dict(x) for x in c.execute('select * from bar order by item')]
    t = datetime.date.today()
    for r in rows:
        e = ING.get(r['item']) or stub(r['item'])
        r.update(name=e['name'], type=e['type'], category=e.get('category') or e['type'], homemade=e.get('homemade'))
        sd = shelf_days(r['item'], r.get('keeps'))
        r['shelf_days'] = sd
        r['use_by'] = r['left'] = None
        if sd and r.get('opened'):
            try:
                ub = datetime.date.fromisoformat(r['opened']) + datetime.timedelta(days=int(sd))
                r['use_by'], r['left'] = ub.isoformat(), (ub - t).days
            except Exception:
                pass
        r['state'] = 'ok' if r['left'] is None else 'past' if r['left'] < 0 else 'soon' if r['left'] <= max(1, min(5, int(sd * 0.2))) else 'ok'
    return rows

def have_set():
    with db() as c:
        h = {r[0] for r in c.execute('select item from bar')}
    for x in list(h):  # a lime on the counter is lime juice waiting to happen
        if x + ' juice' in ING:
            h.add(x + ' juice')
    return h

def bar_update(add=(), remove=(), place=None, opened=None, keeps=None, suggest=None, exact=False):
    """Add or remove bar items. Names are matched to known ingredients; each goes to its usual place unless one is given."""
    added = []
    with LOCK, db() as c:
        for n in add or []:
            i, how = resolve(n, fuzzy=not exact)
            if how in ('new', 'close') and base_form(n) != norm(n):  # "large limes" -> lime, before guessing at typos
                j, how2 = resolve(base_form(n), fuzzy=not exact)
                if how2 not in ('new', 'close'):
                    i, how = j, how2
            if not i:
                continue
            if how == 'close':
                if suggest is not None:
                    suggest.append({'typed': str(n).strip(), 'id': i, 'name': iname(i)})
                    continue
                i = norm(n)
            e = ING.get(i)
            if not e:
                e = ING[i] = stub(i)
                FOLD.setdefault(fold(i), i)
                mine = jload(f'{USER}/ingredients.json', {}) or {}
                mine[i] = {k: v for k, v in e.items() if k != 'auto'}
                jsave(f'{USER}/ingredients.json', mine)
            pl = place if place in PLACES else WHERE.get(e.get('where'), 'Bar shelf')
            op = opened if opened is not None else (today() if shelf_days(i, keeps) else None)
            c.execute('insert into bar(item, place, opened, keeps, added) values(?,?,?,?,?) on conflict(item) do update set place=excluded.place, '
                      'opened=coalesce(excluded.opened, opened), keeps=coalesce(excluded.keeps, keeps)', (i, pl, op or None, keeps, time.strftime('%Y-%m-%dT%H:%M:%S')))
            added.append(i)
        for n in remove or []:
            c.execute('delete from bar where item=?', (canon(n),))
    touch()
    return added

def optional(i):
    e = ING.get(i['id']) or {}
    return e.get('type') == 'garnish' or bool(re.search(r'optional|to garnish|for garnish|for the rim', (i.get('note') or '').lower()))

def makeable(item, have):
    s = SY.get((ING.get(item) or {}).get('homemade') or '')
    return s if s and s['ingredients'] and all(i['id'] in have or i['id'] in ASSUMED for i in s['ingredients']) else None

def status(item, have):
    """How one needed ingredient stands against the bar: have, same (an interchangeable bottle),
    swap (a good or ok substitute you own), make (a house syrup you can make right now) or missing."""
    if item in ASSUMED:
        return 'assumed', None
    if item in have:
        return 'have', None
    for s in SUBS.get(item, []):
        if s['use'] in have:
            return ('same' if s['quality'] == 'same' else 'swap'), dict(s, name=iname(s['use']))
    s = makeable(item, have)
    if s:
        return 'make', {'syrup': s['id'], 'name': s['name']}
    return 'missing', None

def evaluate(d, have):
    rows, total, got, swaps, missing = [], 0, 0, [], []
    for i in d['ingredients']:
        st, sub = status(i['id'], have)
        opt = optional(i)
        if st == 'missing' and opt:
            st = 'optional'
        rows.append((i, st, sub))
        if st in ('assumed', 'optional'):
            continue
        total += 1
        if st in ('have', 'same'):
            got += 1
        elif st in ('swap', 'make'):
            swaps.append({'need': i['id'], 'need_name': iname(i['id']), 'kind': st, **(sub or {})})
        else:
            missing.append(i['id'])
    missing = list(dict.fromkeys(missing))
    tier = 0 if not missing and not swaps else 1 if not missing else 2 if len(missing) == 1 else 3
    return {'rows': rows, 'total': total, 'have': got, 'swaps': swaps, 'missing': missing, 'tier': tier}

def img_url(d):
    p = d.get('image')
    if not p:
        return None
    if d.get('mine'):
        return '/img/user/' + os.path.basename(p) if os.path.isfile(f'{UIMG}/{os.path.basename(p)}') else None
    return '/img/lib/' + p.split('images/', 1)[-1] if os.path.isfile(f'{LIB}/{p}') else None

def made_stats():
    with db() as c:
        return {r[0]: {'n': r[1], 'score': r[2] or 0} for r in c.execute('select drink_id, count(*), sum(rating) from made group by drink_id')}

def favs():
    with db() as c:
        return {r[0] for r in c.execute('select drink_id from fav')}

def looks(d):
    """Hints for the drawn illustration."""
    ids = {i['id'] for i in d['ingredients']}
    txt = ' '.join(ids)
    return {'foam': bool(re.search(r'egg white|aquafaba|whole egg|\begg\b', txt)) or (d['method'] == 'shake' and bool(re.search(r'espresso|pineapple juice', txt))),
            'cream': bool(re.search(r'cream', txt)) and d['method'] in ('build', 'layer'),
            'fizz': any(i['unit'] == 'top' for i in d['ingredients']) or bool(re.search(r'soda|tonic|sparkling|champagne|prosecco|ginger beer|ginger ale|cola|beer', txt))}

def card(d, have=None, stats=None, fv=None):
    have = have_set() if have is None else have
    ev = evaluate(d, have)
    st = (stats if stats is not None else made_stats()).get(d['id'], {})
    return {'id': d['id'], 'name': d['name'], 'aka': d.get('aka') or [], 'family': d['family'], 'base': d['base'], 'glass': d['glass'], 'method': d['method'],
            'ice': d['ice'], 'strength': d['strength'], 'color': d['color'], 'image': img_url(d), 'garnish': d.get('garnish') or '', 'tags': d['tags'],
            'description': d.get('description') or '', 'mine': d['mine'], 'needs': [i['id'] for i in d['ingredients']],
            'total': ev['total'], 'have': ev['have'], 'tier': ev['tier'], 'missing': [iname(m) for m in ev['missing']],
            'swaps': [{'need': s['need_name'], 'use': s.get('name'), 'kind': s['kind']} for s in ev['swaps']],
            'serves': d.get('serves') or 1, 'fav': d['id'] in (fv if fv is not None else favs()), 'made': st.get('n', 0), 'score': st.get('score', 0), **looks(d)}

def rank_key(c):
    return (c['tier'], len(c['missing']), len(c['swaps']), c['name'].lower())

def cards(query='', family='', base='', strength='', max_missing=None, include_swaps=True, limit=0):
    have, stats, fv = have_set(), made_stats(), favs()
    q = norm(query)
    out = []
    for d in D.values():
        if family and d['family'] != family:
            continue
        if base and canon(base) not in d['base']:
            continue
        if strength and d['strength'] != strength:
            continue
        if q:
            hay = ' '.join([d['name'], ' '.join(d.get('aka') or []), d['family'], ' '.join(d['tags']), d.get('description') or '', d.get('garnish') or '',
                            ' '.join(i['id'] + ' ' + iname(i['id']) for i in d['ingredients'])]).lower()
            if not all(w in hay for w in q.split()):
                continue
        c = card(d, have, stats, fv)
        if max_missing is not None and (len(c['missing']) > max_missing or (c['swaps'] and not include_swaps)):
            continue
        out.append(c)
    out.sort(key=rank_key)
    return out[:limit] if limit else out

def abv_of(item):
    e = ING.get(item) or {}
    if isinstance(e.get('abv'), (int, float)):
        return float(e['abv'])
    t = e.get('type')
    if t not in ABV_TYPE:
        return 0.0
    n = f"{item} {e.get('name', '')} {e.get('category', '')}".lower()
    if re.search(r'non-alcoholic|alcohol-free|zero[- ]proof|0%', n):
        return 0.0
    for pat, v in ABV_HINT:
        if re.search(pat, n):
            return float(v)
    return float(ABV_TYPE[t])

def top_ml(glass):
    return 120.0 if glass in ('highball', 'collins', 'copper-mug', 'hurricane', 'tiki', 'mug') else 90.0 if glass in ('flute', 'wine') else 60.0

def ing_ml(i, glass='rocks'):
    """Rough volume of one ingredient line in ml; 0 for things you count (leaves, wedges)."""
    if i.get('unit') == 'top':
        return top_ml(glass)
    if i.get('amount') is None:
        return 0.0
    if i.get('unit') == 'piece' and re.search(r'egg white', i.get('id') or ''):
        return 30.0 * i['amount']
    if i.get('unit') == 'piece' and re.search(r'\begg\b', i.get('id') or ''):
        return 50.0 * i['amount']
    return ML.get(i.get('unit'), 0.0) * i['amount']

def strength_of(d):
    """Estimated volume and strength in the glass after mixing."""
    mixed = sum(ing_ml(i, d['glass']) for i in d['ingredients'] if i['unit'] != 'top')
    top = sum(ing_ml(i, d['glass']) for i in d['ingredients'] if i['unit'] == 'top')
    alc = sum(ing_ml(i, d['glass']) * abv_of(i['id']) / 100 for i in d['ingredients'])
    water = mixed * DILUTION.get(d['method'], 0.2)
    vol = mixed + top + water
    sv = d.get('serves') or 1
    if sv > 1:
        return {'mixed_ml': round(mixed, 1), 'top_ml': round(top, 1), 'water_ml': 0.0, 'volume_ml': round((mixed + top) / sv, 1), 'serves': sv,
                'abv': round(100 * alc / (mixed + top), 1) if mixed + top else 0.0, 'alcohol_ml': round(alc / sv, 1), 'standard_drinks': round(alc / sv / 17.7, 1), 'dilution': 0.0}
    return {'serves': 1, 'mixed_ml': round(mixed, 1), 'top_ml': round(top, 1), 'water_ml': round(water, 1), 'volume_ml': round(vol, 1),
            'abv': round(100 * alc / vol, 1) if vol else 0.0, 'alcohol_ml': round(alc, 1), 'standard_drinks': round(alc / 17.7, 1),
            'dilution': DILUTION.get(d['method'], 0.2)}

def drink_full(d):
    have = have_set()
    ev = evaluate(d, have)
    c = card(d, have)
    rows = []
    for i, st, sub in ev['rows']:
        e = ING.get(i['id']) or {}
        rows.append({'id': i['id'], 'name': e.get('name') or i['item'], 'amount': i['amount'], 'unit': i['unit'], 'note': i.get('note') or '', 'status': st,
                     'sub': sub, 'homemade': e.get('homemade') if e.get('homemade') in SY else None, 'type': e.get('type'), 'ml': round(ing_ml(i, d['glass']), 2),
                     'abv': abv_of(i['id']), 'others': [dict(s, name=iname(s['use'])) for s in SUBS.get(i['id'], [])][:4]})
    with db() as cn:
        log = [dict(r) for r in cn.execute('select date, rating, who, note from made where drink_id=? order by id desc limit 8', (d['id'],))]
        inparty = cn.execute('select 1 from party where drink_id=?', (d['id'],)).fetchone() is not None
    sim = [x for x in cards(family=d['family']) if x['id'] != d['id']][:6]
    return {**c, 'ingredients': rows, 'steps': d['steps'], 'sources': d.get('sources') or [], 'stats': strength_of(d), 'log': log, 'in_party': inparty,
            'similar': [{k: x[k] for k in ('id', 'name', 'tier', 'missing', 'color', 'glass', 'family')} for x in sim]}

def next_bottles(n=8):
    """Which single purchase unlocks the most drinks."""
    have = have_set()
    solo, near = {}, {}
    for d in D.values():
        ev = evaluate(d, have)
        if len(ev['missing']) == 1:
            solo.setdefault(ev['missing'][0], []).append(d)
        for m in ev['missing'] if 1 < len(ev['missing']) <= 3 else []:
            near[m] = near.get(m, 0) + 1
    out = [{'item': k, 'name': iname(k), 'type': (ING.get(k) or {}).get('type'), 'unlocks': len(v), 'closer': near.get(k, 0),
            'drinks': [{'id': d['id'], 'name': d['name']} for d in sorted(v, key=lambda x: x['name'])[:6]]} for k, v in solo.items()]
    out.sort(key=lambda x: (-x['unlocks'], -x['closer'], x['name']))
    return out[:n]

def substitutes_for(name):
    i = canon(name)
    have = have_set()
    return {'ingredient': iname(i), 'id': i, 'in_bar': i in have,
            'substitutes': [{'use': iname(s['use']), 'quality': s['quality'], 'note': s['note'], 'in_bar': s['use'] in have} for s in SUBS.get(i, [])],
            'house_recipe': (ING.get(i) or {}).get('homemade')}

# ---------- party list ----------
def get_guests():
    try:
        return max(1, min(200, int(setting('guests') or 6)))
    except Exception:
        return 6

def fmt_oz(ml):
    oz = ml / 30.0
    return f'{round(oz * 4) / 4:g} oz' if oz < 10 else f'{round(oz):g} oz'

def fmt_ml(ml):
    return f'{round(ml / 1000, 2):g} l' if ml >= 1000 else f'{int(round(ml / 5.0) * 5) or round(ml, 1):g} ml'

def fmt_vol(ml, units=None):
    u = units or setting('units') or 'oz'
    return fmt_oz(ml) if u == 'oz' else f'{round(ml / 10, 1):g} cl' if u == 'cl' and ml < 1000 else fmt_ml(ml)

CITRUS = {'lime juice': ('lime', 30.0), 'lemon juice': ('lemon', 45.0), 'orange juice': ('orange', 75.0), 'grapefruit juice': ('grapefruit', 180.0), 'blood orange juice': ('blood orange', 60.0)}
GROUPS = ['Fresh', 'Spirits & bottles', 'Mixers & juices', 'Syrups', 'Pantry & other']

def group_of(t, item):
    if item in CITRUS or t in ('fruit', 'herb', 'egg', 'dairy'):
        return 'Fresh'
    if t in ('spirit', 'liqueur', 'fortified-wine', 'wine', 'beer', 'bitters'):
        return 'Spirits & bottles'
    if t in ('mixer', 'juice'):
        return 'Mixers & juices'
    return 'Syrups' if t == 'syrup' else 'Pantry & other'

def plural(n, w):
    return f'{n} {w}' if n == 1 else f'{n} {w}es' if w.endswith(('s', 'x', 'ch', 'sh')) else f'{n} {w[:-1]}ies' if w.endswith('y') and w[-2:-1] not in 'aeiou' else f'{n} {w}s'

def buy_text(item, t, ml, count, units):
    if item in CITRUS:
        fruit, per = CITRUS[item]
        n = max(1, math.ceil(ml / per))
        return plural(n, fruit), f'for about {fmt_vol(ml, units)} of juice'
    if t in ('spirit', 'liqueur', 'fortified-wine', 'wine'):
        n = max(1, math.ceil(ml / 750.0))
        return plural(n, 'bottle') + ' (750 ml)', f'{fmt_vol(ml, units)} needed'
    if t == 'bitters':
        return '1 bottle', f'{fmt_vol(ml, units)} needed'
    if t == 'beer':
        return plural(max(1, math.ceil(ml / 355.0)), 'can') + ' or bottles', f'{fmt_vol(ml, units)} needed'
    if t == 'mixer':
        return f'about {fmt_vol(ml, units)}', plural(max(1, math.ceil(ml / 355.0)), 'can') + ' (12 oz) or the same in bottles'
    if t == 'egg' and ml:
        return plural(max(1, math.ceil(ml / 30.0)), 'egg'), f'for about {fmt_vol(ml, units)}'
    if t == 'herb':
        return ('1 bunch' if (count or 0) <= 40 else plural(math.ceil(count / 40), 'bunch')), (f'{int(count)} leaves or sprigs' if count else '')
    if ml:
        return f'about {fmt_vol(ml, units)}', ''
    if count and t in ('fruit', 'egg', 'garnish'):
        return f'{math.ceil(count)}', ''
    return 'a little', ''

def party_view(drink_ids=None, guests=None, units=None):
    """The party plan and its one shopping list. With drink_ids it works out a list without saving anything."""
    g = guests or get_guests()
    units = units or setting('units') or 'oz'
    have = have_set()
    with db() as c:
        if drink_ids is None:
            rows = [dict(r) for r in c.execute('select * from party order by ord, added')]
        else:
            rows = [{'drink_id': slug(i), 'count': None} for i in drink_ids]
        checked = {r[0] for r in c.execute('select item from checked')}
        extras = [dict(r) for r in c.execute('select * from extras order by item')] if drink_ids is None else []
    drinks, need, ice_lb, glasses, garn, total = [], {}, 0.0, {}, {}, 0
    for r in rows:
        d = D.get(r['drink_id'])
        if not d:
            continue
        n = r['count'] if r.get('count') else g
        total += n
        ev = evaluate(d, have)
        sv = d.get('serves') or 1
        drinks.append({'id': d['id'], 'name': d['name'], 'count': n, 'serves': sv, 'per_guest': not r.get('count'), 'color': d['color'], 'glass': d['glass'], 'ice': d['ice'], 'family': d['family'],
                       'image': img_url(d), 'tier': ev['tier'], 'missing': [iname(m) for m in ev['missing']], 'method': d['method'], 'strength': d['strength'],
                       'garnish': d.get('garnish') or '', **looks(d)})
        glasses[d['glass']] = glasses.get(d['glass'], 0) + n
        if d.get('garnish'):
            for gname in [x.strip() for x in re.split(r',| and ', d['garnish']) if x.strip()]:
                garn[gname.lower()] = garn.get(gname.lower(), 0) + n
        ice_lb += n * (0 if sv > 1 else {'shake': 0.5, 'muddle-shake': 0.5, 'stir': 0.5, 'throw': 0.5, 'swizzle': 0.2, 'build': 0.1, 'blend': 0.6}
                       .get(d['method'], 0)) + n * {'cubes': 0.35, 'large cube': 0.25, 'crushed': 0.6, 'pebble': 0.6}.get(d['ice'], 0)
        for i, st, sub in ev['rows']:
            if st == 'assumed':
                continue
            x = need.setdefault(i['id'], {'ml': 0.0, 'count': 0.0, 'drinks': [], 'optional': True})
            x['ml'] += ing_ml(i, d['glass']) * n / sv
            if i['unit'] in ('piece', 'leaf', 'sprig', 'slice', 'wedge') and i['amount']:
                x['count'] += i['amount'] * n / sv
            elif i['unit'] in ('piece', 'leaf', 'sprig', 'slice', 'wedge'):
                x['count'] += n / sv
            x['optional'] = x['optional'] and optional(i)
            if d['name'] not in x['drinks']:
                x['drinks'].append(d['name'])
    items = []
    for item, x in need.items():
        e = ING.get(item) or stub(item)
        st, sub = status(item, have)
        buy, why = buy_text(item, e['type'], x['ml'], x['count'], units)
        items.append({'item': item, 'name': e['name'], 'type': e['type'], 'group': group_of(e['type'], item), 'buy': buy, 'why': why, 'drinks': x['drinks'],
                      'status': st, 'sub': sub, 'optional': x['optional'], 'homemade': e.get('homemade') if e.get('homemade') in SY else None,
                      'ml': round(x['ml'], 1), 'checked': item in checked})
    order = {g2: k for k, g2 in enumerate(GROUPS)}
    items.sort(key=lambda i: (order[i['group']], i['name'].lower()))
    to_buy = [i for i in items if i['status'] in ('missing', 'swap', 'make')]
    have_items = [i for i in items if i['status'] in ('have', 'same')]
    bags = max(1, math.ceil(ice_lb / 5.0)) if ice_lb else 0
    return {'guests': g, 'drinks': drinks, 'total_drinks': total, 'to_buy': to_buy, 'have': have_items,
            'ice': {'lb': round(ice_lb, 1), 'kg': round(ice_lb * 0.4536, 1), 'bags': bags, 'checked': 'ice' in checked} if ice_lb else None,
            'glasses': [{'glass': k, 'count': v} for k, v in sorted(glasses.items(), key=lambda kv: -kv[1])],
            'garnishes': [{'name': k, 'count': v} for k, v in sorted(garn.items())],
            'extras': extras, 'updated': setting('stamp'), 'next': next_bottles(5) if not drinks else []}

def party_text(p=None):
    p = p or party_view()
    L = [f"shAIker party list: {p['total_drinks']} drinks for {p['guests']} guests", '']
    L += ['Drinks'] + [f"- {d['name']} x{d['count']}" for d in p['drinks']] + ['']
    cur = None
    for i in p['to_buy']:
        if i['group'] != cur:
            cur = i['group']; L += [cur]
        sub = f" (or use your {i['sub']['name']})" if i['status'] == 'swap' and i.get('sub') else ' (or make it)' if i['status'] == 'make' else ''
        L.append(f"[{'x' if i['checked'] else ' '}] {i['name']}: {i['buy']}{sub}")
    if p['ice']:
        L += ['', f"[{'x' if p['ice']['checked'] else ' '}] Ice: about {p['ice']['lb']:g} lb ({p['ice']['kg']:g} kg)"]
    if p['extras']:
        L += ['', 'Also'] + [f"[{'x' if e['checked'] else ' '}] {e['item']}{(' ' + e['amount']) if e['amount'] else ''}" for e in p['extras']]
    return '\n'.join(L)

def party_set(ids, guests=None):
    with LOCK, db() as c:
        c.execute('delete from party'); c.execute('delete from checked')
        for k, i in enumerate(dict.fromkeys(slug(x) for x in ids)):
            if i in D:
                c.execute('insert into party(drink_id, ord, added) values(?,?,?)', (i, k, time.strftime('%Y-%m-%dT%H:%M:%S')))
    if guests:
        setting('guests', str(int(guests)))
    touch()
    return party_view()

def party_add(did, on=True, count=None):
    did = slug(did)
    if did not in D:
        return {'error': 'not found'}
    with LOCK, db() as c:
        if on:
            o = c.execute('select coalesce(max(ord), 0) + 1 from party').fetchone()[0]
            c.execute('insert into party(drink_id, count, ord, added) values(?,?,?,?) on conflict(drink_id) do update set count=excluded.count',
                      (did, count or None, o, time.strftime('%Y-%m-%dT%H:%M:%S')))
        else:
            c.execute('delete from party where drink_id=?', (did,))
    touch()
    return {'ok': True}

def log_made(did, rating=0, who='', note='', date=''):
    did = slug(did)
    if did not in D:
        return {'error': 'not found'}
    with LOCK, db() as c:
        c.execute('insert into made(drink_id, date, rating, who, note) values(?,?,?,?,?)', (did, date or today(), int(rating or 0), who or '', note or ''))
    touch()
    return {'ok': True, 'drink': D[did]['name']}

def set_fav(did, on=True):
    with LOCK, db() as c:
        if on:
            c.execute('insert or ignore into fav values(?,?)', (did, today()))
        else:
            c.execute('delete from fav where drink_id=?', (did,))
    touch()
    return {'ok': True, 'fav': bool(on)}

# ---------- adding your own ----------
FRAC = {'½': .5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': .25, '¾': .75, '⅛': .125, '⅜': .375, '⅝': .625, '⅞': .875}
UNIT_WORDS = {'oz': 'oz', 'ounce': 'oz', 'ounces': 'oz', 'ml': 'ml', 'cl': 'cl', 'dash': 'dash', 'dashes': 'dash', 'barspoon': 'barspoon', 'barspoons': 'barspoon',
              'bsp': 'barspoon', 'tsp': 'tsp', 'teaspoon': 'tsp', 'teaspoons': 'tsp', 'tbsp': 'tbsp', 'tablespoon': 'tbsp', 'tablespoons': 'tbsp', 'drop': 'drop',
              'drops': 'drop', 'cup': 'cup', 'cups': 'cup', 'splash': 'splash', 'splashes': 'splash', 'sprig': 'sprig', 'sprigs': 'sprig', 'leaf': 'leaf', 'leaves': 'leaf',
              'slice': 'slice', 'slices': 'slice', 'wedge': 'wedge', 'wedges': 'wedge', 'piece': 'piece', 'pieces': 'piece', 'scoop': 'scoop', 'scoops': 'scoop',
              'part': 'oz', 'parts': 'oz', 'shot': 'oz', 'shots': 'oz'}

def _num(t):
    t = t.strip()
    for k, v in FRAC.items():
        t = t.replace(k, f' {v}')
    tot = 0.0
    for p in t.split():
        tot += (float(p.split('/')[0]) / float(p.split('/')[1])) if '/' in p else float(p)
    return round(tot, 3)

def parse_line(line):
    """'3/4 oz fresh lime juice' -> amount, unit, canonical item. 'Top with soda water' -> unit top."""
    raw = line.strip().lstrip('-•* ').strip()
    note = ''
    m = re.match(r'^(.*?)[,(]\s*(.+?)\)?$', raw)
    body = raw
    if m and m.group(1).strip():
        body, note = m.group(1).strip(), m.group(2).strip()
    low = body.lower()
    m = re.match(r'^(?:top(?: up)?(?: with)?|fill with)\s+(.+)$', low) or re.match(r'^(.+?)\s*,?\s+to top$', low)
    if m:
        return {'raw': raw, 'item': canon(m.group(1)), 'amount': None, 'unit': 'top', 'note': note}
    m = re.match(r'^((?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)?\s*[½⅓⅔¼¾⅛⅜⅝⅞]?)\s*(.*)$', low)
    amt = None
    rest = low
    if m and m.group(1).strip():
        try:
            amt, rest = _num(m.group(1)), m.group(2).strip()
        except Exception:
            amt, rest = None, low
    unit = 'piece'
    w = rest.split(' ', 1)
    if w and w[0].rstrip('.') in UNIT_WORDS and len(w) > 1:
        unit, rest = UNIT_WORDS[w[0].rstrip('.')], re.sub(r'^of\s+', '', w[1].strip())
    if unit == 'cl' and amt is not None:
        amt, unit = round(amt * 10, 2), 'ml'
    if amt is None and unit == 'piece':
        amt = None
    return {'raw': raw, 'item': canon(rest), 'amount': amt, 'unit': unit, 'note': note}

def lines(t):
    return [l.strip() for l in (t or '').split('\n') if l.strip()]

def save_photo(did, data_url):
    import base64
    m = re.match(r'^data:image/(png|jpe?g|webp);base64,(.+)$', data_url or '', re.S)
    if not m:
        return None
    raw = base64.b64decode(m.group(2))
    if len(raw) > 8 * 1024 * 1024:
        return None
    os.makedirs(UIMG, exist_ok=True)
    fn = f"{did}.{'jpg' if m.group(1).startswith('jp') else m.group(1)}"
    with open(f'{UIMG}/{fn}', 'wb') as f:
        f.write(raw)
    return 'images/' + fn

def drink_from_form(b):
    ings = [parse_line(l) for l in lines(b.get('ingredients'))] if isinstance(b.get('ingredients'), str) else list(b.get('ingredients') or [])
    ings = [{k: i.get(k) for k in ('item', 'amount', 'unit', 'note') if i.get(k) not in (None, '') or k in ('amount',)} for i in ings if i.get('item')]
    base = b.get('base')
    if isinstance(base, str):
        base = [canon(x) for x in base.split(',') if x.strip()]
    if not base:
        base = [i['item'] for i in ings if (ING.get(canon(i['item'])) or {}).get('type') == 'spirit'][:2]
    steps = lines(b.get('steps')) if isinstance(b.get('steps'), str) else list(b.get('steps') or [])
    tags = [norm(t) for t in b['tags'].split(',') if t.strip()] if isinstance(b.get('tags'), str) else list(b.get('tags') or [])
    strength = b.get('strength') or ('none' if b.get('family') == 'mocktail' else 'medium')
    return {'id': slug(b.get('id') or b.get('name')), 'name': (b.get('name') or '').strip(), 'family': b.get('family') or 'other', 'base': base or [],
            'glass': b.get('glass') or 'rocks', 'method': b.get('method') or 'shake', 'ice': b.get('ice') or 'none', 'ingredients': ings,
            'garnish': (b.get('garnish') or '').strip(), 'steps': steps, 'description': (b.get('description') or '').strip(), 'tags': tags,
            'strength': strength, 'color': b.get('color') or '#D9A441', 'sources': [s for s in [b.get('source')] if s] or list(b.get('sources') or [])}

def add_drink(b, photo=None):
    d = drink_from_form(b)
    if not d['name'] or not d['id']:
        return {'error': 'A drink needs a name.'}
    if not d['ingredients']:
        return {'error': 'Add at least one ingredient.'}
    with LOCK:
        mine = jload(f'{USER}/cocktails.json', []) or []
        if d['id'] in D and not D[d['id']].get('mine'):
            d['id'] += '-house'
        img = save_photo(d['id'], photo) if photo else next((x.get('image') for x in mine if x.get('id') == d['id']), None)
        if img:
            d['image'] = img
        mine = [x for x in mine if x.get('id') != d['id']] + [d]
        jsave(f'{USER}/cocktails.json', mine)
        load()
    touch()
    return {'ok': True, 'id': d['id'], 'name': d['name']}

def add_syrup(b):
    name = (b.get('name') or '').strip()
    if not name:
        return {'error': 'A syrup needs a name.'}
    ings = [parse_line(l) for l in lines(b.get('ingredients'))] if isinstance(b.get('ingredients'), str) else list(b.get('ingredients') or [])
    s = {'id': slug(b.get('id') or name), 'name': name, 'makes': (b.get('makes') or '').strip(), 'keeps_days': int(b.get('keeps_days') or 14),
         'ingredients': [{k: i.get(k) for k in ('item', 'amount', 'unit', 'note') if i.get(k) not in (None, '') or k == 'amount'} for i in ings if i.get('item')],
         'steps': lines(b.get('steps')) if isinstance(b.get('steps'), str) else list(b.get('steps') or [])}
    if not s['ingredients']:
        return {'error': 'Add at least one ingredient.'}
    with LOCK:
        mine = jload(f'{USER}/syrups.json', []) or []
        if s['id'] in SY and not SY[s['id']].get('mine'):
            s['id'] += '-house'
        jsave(f'{USER}/syrups.json', [x for x in mine if x.get('id') != s['id']] + [s])
        ui = jload(f'{USER}/ingredients.json', {}) or {}
        key = canon(name)
        if key not in ING or ING[key].get('auto'):
            ui[key] = {'name': name, 'type': 'syrup', 'category': 'house syrup', 'where': 'fridge', 'shelf_days': s['keeps_days'], 'aka': [], 'homemade': s['id']}
            jsave(f'{USER}/ingredients.json', ui)
        load()
    touch()
    return {'ok': True, 'id': s['id'], 'name': name, 'syrup': True}

def delete_mine(kind, xid):
    f = f'{USER}/{kind}.json'
    with LOCK:
        mine = jload(f, []) or []
        keep = [x for x in mine if slug(x.get('id') or x.get('name')) != xid]
        if len(keep) == len(mine):
            return {'ok': False, 'error': 'Only drinks and syrups you added can be deleted.'}
        jsave(f, keep)
        with db() as c:
            if kind == 'cocktails':
                for t in ('party', 'fav'):
                    c.execute(f'delete from {t} where drink_id=?', (xid,))
        load()
    touch()
    return {'ok': True}

def syrup_view(s, have=None):
    have = have_set() if have is None else have
    used = sorted(d['name'] for d in D.values() if any(i['id'] == s['makes_item'] for i in d['ingredients']))
    used_ids = [{'id': d['id'], 'name': d['name']} for d in sorted(D.values(), key=lambda x: x['name']) if any(i['id'] == s['makes_item'] for i in d['ingredients'])]
    b = next((r for r in bar() if r['item'] == s['makes_item']), None)
    return {'id': s['id'], 'name': s['name'], 'makes': s.get('makes') or '', 'keeps_days': s.get('keeps_days'), 'mine': s.get('mine', False), 'steps': s.get('steps') or [],
            'makes_item': s['makes_item'], 'used_in': used_ids, 'uses': len(used), 'in_bar': b,
            'ingredients': [{'id': i['id'], 'name': iname(i['id']), 'amount': i.get('amount'), 'unit': i['unit'], 'note': i.get('note') or '',
                             'status': 'assumed' if i['id'] in ASSUMED else 'have' if i['id'] in have else 'missing'} for i in s['ingredients']],
            'can_make': all(i['id'] in have or i['id'] in ASSUMED for i in s['ingredients'])}

def syrup_made(sid):
    s = SY.get(sid)
    if not s:
        return {'error': 'not found'}
    bar_update([s['makes_item']], place='Fridge', opened=today(), keeps=s.get('keeps_days') or None)
    return {'ok': True, 'item': s['makes_item'], 'keeps_days': s.get('keeps_days')}

# ---------- REST ----------
def J(x, code=200):
    return JSONResponse(x, status_code=code, headers={'Cache-Control': 'no-store'})

def qp(req, k, d=''):
    return req.query_params.get(k, d)

@mcp.custom_route('/api/stamp', methods=['GET'])
async def a_stamp(req):
    with db() as c:
        n = c.execute('select count(*) from party').fetchone()[0]
    return J({'stamp': setting('stamp') or '0', 'drinks': len(D), 'party': n})

@mcp.custom_route('/api/health', methods=['GET'])
async def a_health(req):
    return J({'ok': True, 'drinks': len(D), 'version': VERSION})

@mcp.custom_route('/api/drinks', methods=['GET'])
async def a_drinks(req):
    cs = cards()
    with db() as c:
        party = [r[0] for r in c.execute('select drink_id from party')]
        nbar = c.execute('select count(*) from bar').fetchone()[0]
    bases = {}
    for d in D.values():
        for b in d['base']:
            bases[b] = bases.get(b, 0) + 1
    fams = {}
    for d in D.values():
        fams[d['family']] = fams.get(d['family'], 0) + 1
    return J({'drinks': cs, 'party': party, 'bar_count': nbar,
              'bases': [{'id': k, 'name': iname(k), 'n': v} for k, v in sorted(bases.items(), key=lambda kv: (-kv[1], kv[0]))],
              'families': [{'id': f, 'n': fams[f]} for f in FAMILIES if f in fams]})

@mcp.custom_route('/api/drink/{did}', methods=['GET'])
async def a_drink(req):
    d = D.get(req.path_params['did'])
    return J(drink_full(d)) if d else J({'error': 'not found'}, 404)

@mcp.custom_route('/api/drink/{did}/delete', methods=['POST'])
async def a_drink_del(req):
    return J(delete_mine('cocktails', req.path_params['did']))

@mcp.custom_route('/api/meta', methods=['GET'])
async def a_meta(req):
    used = {}
    for d in D.values():
        for i in d['ingredients']:
            used[i['id']] = used.get(i['id'], 0) + 1
    return J({'version': VERSION, 'families': FAMILIES, 'glasses': GLASSES, 'methods': METHODS, 'ices': ICES, 'units': UNITS, 'dilution': DILUTION, 'ml': ML,
              'ingredients': [{'id': k, 'name': v['name'], 'type': v['type'], 'abv': abv_of(k), 'uses': used.get(k, 0)}
                              for k, v in sorted(ING.items(), key=lambda kv: kv[1]['name'].lower()) if not v.get('auto') or used.get(k)],
              'counts': {'drinks': len(D), 'ingredients': len(ING), 'substitutes': sum(len(v) for v in SUBS.values()), 'syrups': len(SY),
                         'photos': sum(1 for d in D.values() if img_url(d))}})

@mcp.custom_route('/api/bar', methods=['GET', 'POST'])
async def a_bar(req):
    out = {}
    if req.method == 'POST':
        b = await req.json()
        if b.get('add') or b.get('remove'):
            sug = []
            out['added'] = [iname(i) for i in bar_update(b.get('add', []), b.get('remove', []), b.get('place'), b.get('opened'), suggest=sug, exact=bool(b.get('exact')))]
            out['suggest'] = sug
        if 'set_opened' in b:
            with LOCK, db() as c:
                c.execute('update bar set opened=? where item=?', (b.get('opened') or None, canon(b['set_opened'])))
            touch()
        if 'set_place' in b and b.get('place') in PLACES:
            with LOCK, db() as c:
                c.execute('update bar set place=? where item=?', (b['place'], canon(b['set_place'])))
            touch()
    used = {}
    for d in D.values():
        for i in {x['id'] for x in d['ingredients']}:
            used[i] = used.get(i, 0) + 1
    ids = [{x['id'] for x in d['ingredients']} for d in D.values()]
    items = [dict(r, uses=sum(1 for s in ids if r['item'] in s or r['item'] + ' juice' in s)) for r in bar()]  # limes count for lime-juice drinks
    have = have_set()
    cs = cards()
    common = lambda types, n: [{'id': k, 'name': iname(k)} for k, _ in sorted(((k, v) for k, v in used.items() if k not in have and k not in ASSUMED
                               and (ING.get(k) or {}).get('type') in types), key=lambda kv: (-kv[1], kv[0]))[:n]]
    return J({**out, 'updated': setting('stamp'), 'items': items, 'places': PLACES,
              'now': [{'id': c['id'], 'name': c['name'], 'color': c['color'], 'glass': c['glass']} for c in cs if c['tier'] == 0][:6],
              'counts': {t: sum(1 for c in cs if c['tier'] == t) for t in (0, 1, 2)},
              'next': next_bottles(6),
              'quick': {'Bottles': common(('spirit', 'liqueur', 'fortified-wine', 'wine', 'bitters', 'beer'), 16),
                        'Fresh & mixers': common(('juice', 'mixer', 'fruit', 'herb', 'egg', 'dairy'), 10),
                        'Syrups & pantry': common(('syrup', 'sweetener', 'spice', 'other', 'garnish'), 8)},
              'all': [{'id': k, 'name': v['name'], 'aka': v.get('aka') or []} for k, v in sorted(ING.items(), key=lambda kv: kv[1]['name'].lower()) if k not in ASSUMED]})

@mcp.custom_route('/api/subs', methods=['GET'])
async def a_subs(req):
    return J(substitutes_for(qp(req, 'for')))

@mcp.custom_route('/api/syrups', methods=['GET'])
async def a_syrups(req):
    have = have_set()
    return J([syrup_view(s, have) for s in sorted(SY.values(), key=lambda x: x['name'].lower())])

@mcp.custom_route('/api/syrup/{sid}', methods=['GET'])
async def a_syrup(req):
    s = SY.get(req.path_params['sid'])
    return J(syrup_view(s)) if s else J({'error': 'not found'}, 404)

@mcp.custom_route('/api/syrup/{sid}/made', methods=['POST'])
async def a_syrup_made(req):
    return J(syrup_made(req.path_params['sid']))

@mcp.custom_route('/api/syrup/{sid}/delete', methods=['POST'])
async def a_syrup_del(req):
    return J(delete_mine('syrups', req.path_params['sid']))

UNDO_TABLES = ('bar', 'party', 'checked', 'made', 'extras', 'fav')
UNDO = {}

def snapshot():
    """Copy the household tables so the next one-tap change can be undone. Keeps the last 20."""
    tok = f'{time.time():.6f}'
    with db() as c:
        UNDO[tok] = {t: [dict(r) for r in c.execute(f'select * from {t}')] for t in UNDO_TABLES}
    for k in sorted(UNDO)[:-20]:
        UNDO.pop(k, None)
    return tok

def undo(tok):
    snap = UNDO.pop(tok, None)
    if not snap:
        return {'ok': False, 'error': 'That change can no longer be undone.'}
    with LOCK, db() as c:
        for t, rows in snap.items():
            c.execute(f'delete from {t}')
            for row in rows:
                c.execute(f"insert into {t}({','.join(row)}) values({','.join('?' * len(row))})", list(row.values()))
    touch()
    return {'ok': True}

@mcp.custom_route('/api/snap', methods=['POST'])
async def a_snap(req):
    return J({'token': snapshot()})

@mcp.custom_route('/api/undo', methods=['POST'])
async def a_undo(req):
    b = await req.json()
    return J(undo(b.get('token', '')))

@mcp.custom_route('/api/party', methods=['GET', 'POST'])
async def a_party(req):
    if req.method == 'POST':
        b = await req.json()
        if 'guests' in b:
            setting('guests', str(max(1, min(200, int(b['guests'] or 1))))); touch()
        if 'add' in b:
            party_add(b['add'], True, b.get('count'))
        if 'remove' in b:
            party_add(b['remove'], False)
        if 'set_count' in b:
            with LOCK, db() as c:
                c.execute('update party set count=? where drink_id=?', (int(b['count']) if b.get('count') else None, b['set_count']))
            touch()
        if 'check' in b:
            with LOCK, db() as c:
                if b.get('on', True):
                    c.execute('insert or ignore into checked values(?)', (b['check'],))
                else:
                    c.execute('delete from checked where item=?', (b['check'],))
            touch()
        if 'extra_add' in b and str(b['extra_add']).strip():
            with LOCK, db() as c:
                c.execute('insert or replace into extras(item, amount, checked) values(?,?,0)', (str(b['extra_add']).strip()[:80], str(b.get('amount') or '')[:40]))
            touch()
        if 'extra_check' in b:
            with LOCK, db() as c:
                c.execute('update extras set checked=? where item=?', (1 if b.get('on', True) else 0, b['extra_check']))
            touch()
        if 'extra_remove' in b:
            with LOCK, db() as c:
                c.execute('delete from extras where item=?', (b['extra_remove'],))
            touch()
        if b.get('clear'):
            with LOCK, db() as c:
                c.execute('delete from party'); c.execute('delete from checked'); c.execute('delete from extras')
            touch()
        if b.get('bought'):
            # Back from the shop: everything ticked goes into the bar.
            p = party_view()
            got = [i['item'] for i in p['to_buy'] if i['checked']]
            if got:
                bar_update(got)
            with LOCK, db() as c:
                c.execute('delete from checked')
            touch()
            return J({**party_view(), 'moved': [iname(i) for i in got]})
    p = party_view()
    p['text'] = party_text(p)
    return J(p)

@mcp.custom_route('/api/made', methods=['GET', 'POST'])
async def a_made(req):
    if req.method == 'POST':
        b = await req.json()
        return J(log_made(b['drink_id'], b.get('rating', 0), b.get('who', ''), b.get('note', ''), b.get('date', '')))
    with db() as c:
        return J([dict(r, name=D[r['drink_id']]['name']) for r in c.execute('select * from made order by id desc limit 100') if r['drink_id'] in D])

@mcp.custom_route('/api/fav', methods=['POST'])
async def a_fav(req):
    b = await req.json()
    return J(set_fav(b['id'], b.get('on', True)))

@mcp.custom_route('/api/add', methods=['POST'])
async def a_add(req):
    b = await req.json()
    if b.get('preview'):
        ings = [parse_line(l) for l in lines(b.get('ingredients'))]
        return J({'ingredients': [dict(i, name=iname(i['item']), known=i['item'] in ING and not ING[i['item']].get('auto')) for i in ings], 'steps': lines(b.get('steps'))})
    return J(add_syrup(b) if b.get('kind') == 'syrup' else add_drink(b, b.get('photo')))

@mcp.custom_route('/api/credits', methods=['GET'])
async def a_credits(req):
    try:
        with open(f'{LIB}/ATTRIBUTION.md', encoding='utf-8') as f:
            md = f.read()
    except Exception:
        md = ''
    return J({'markdown': md, 'photos': sum(1 for d in D.values() if img_url(d) and not d['mine']), 'drinks': len(D)})

@mcp.custom_route('/img/{path:path}', methods=['GET'])
async def a_img(req):
    kind, _, rest = req.path_params['path'].partition('/')
    root = os.path.realpath(f'{LIB}/images' if kind == 'lib' else UIMG)
    p = os.path.realpath(os.path.join(root, rest))
    if kind not in ('lib', 'user') or not p.startswith(root + os.sep) or not os.path.isfile(p):
        return Response(status_code=404)
    return FileResponse(p, headers={'Cache-Control': 'max-age=86400'})

# ---------- Ask (any OpenAI-compatible or Anthropic model server; set in Settings or by environment) ----------
import urllib.request
LLM_URL = os.environ.get('LLM_URL', '').rstrip('/')
LLM_KEY = os.environ.get('LLM_API_KEY', '')
LLM_MODEL = os.environ.get('LLM_MODEL', '')

def llm_cfg():
    """Ask settings: saved settings win, environment variables are the fallback."""
    return {'provider': setting('llm_provider') or 'openai',
            'url': (setting('llm_url') or LLM_URL).rstrip('/'),
            'key': setting('llm_key') or LLM_KEY,
            'model': setting('llm_model') or LLM_MODEL,
            'no_think': (setting('llm_no_think') or '1') == '1'}

def _http(url, body=None, headers=None, timeout=240):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None,
                                 method='POST' if body is not None else 'GET', headers=dict({'Content-Type': 'application/json'}, **(headers or {})))
    return json.load(urllib.request.urlopen(req, timeout=timeout))

def _auth(cfg):
    if cfg['provider'] == 'anthropic':
        return {'x-api-key': cfg['key'], 'anthropic-version': '2023-06-01'} if cfg['key'] else {'anthropic-version': '2023-06-01'}
    return {'Authorization': 'Bearer ' + cfg['key']} if cfg['key'] else {}

def list_models(cfg=None):
    cfg = cfg or llm_cfg()
    d = _http(cfg['url'] + '/models', headers=_auth(cfg), timeout=10)
    return [m.get('id') for m in d.get('data', []) if m.get('id')]

def _model():
    cfg = llm_cfg()
    if cfg['model']:
        return cfg['model']
    ms = list_models(cfg)
    return ms[0] if ms else ''

def _slim(x, n=14):
    if isinstance(x, list):
        return [_slim(i, n) for i in x[:n]]
    if isinstance(x, dict):
        return {k: _slim(v, n) for k, v in x.items() if k not in ('image', 'color', 'needs', 'foam', 'cream', 'fizz', 'similar', 'log', 'others', 'sources', 'mine', 'score', 'ml', 'abv')}
    return x

def find_drinks(term):
    """Find drinks by name, ingredient, family or tag, with the full spec for the closest matches."""
    hits = cards(query=term)[:8]
    return {'matches': [{'id': c['id'], 'name': c['name'], 'family': c['family'], 'can_make': ['now', 'with a swap', 'one bottle away', 'not yet'][c['tier']],
                         'missing': c['missing'], 'swaps': c['swaps']} for c in hits],
            'top': tool_drink(hits[0]['id']) if hits else None, 'syrups': [{'id': s['id'], 'name': s['name']} for s in SY.values() if norm(term) in s['name'].lower()][:5]}

def tool_drink(did):
    d = D.get(slug(did))
    if not d:
        return {'error': 'No drink with that id. Use find_drinks first.'}
    f = drink_full(d)
    return {'id': f['id'], 'name': f['name'], 'family': f['family'], 'glass': f['glass'], 'method': f['method'], 'ice': f['ice'], 'garnish': f['garnish'],
            'strength': f['strength'], 'estimated_abv': f['stats']['abv'], 'description': f['description'],
            'ingredients': [{'item': i['name'], 'amount': i['amount'], 'unit': i['unit'], 'note': i['note'], 'status': i['status'],
                             'swap': (i['sub'] or {}).get('name'), 'swap_note': (i['sub'] or {}).get('note')} for i in f['ingredients']],
            'steps': f['steps'], 'can_make': ['now', 'with a swap', 'one bottle away', 'not yet'][f['tier']], 'missing': f['missing']}

def tool_syrup(sid):
    s = SY.get(slug(sid)) or next((x for x in SY.values() if norm(sid) in x['name'].lower()), None)
    return syrup_view(s) if s else {'error': 'No house recipe with that name.'}

def tool_can_make(max_missing=0, include_swaps=True):
    return [{'id': c['id'], 'name': c['name'], 'family': c['family'], 'strength': c['strength'], 'missing': c['missing'], 'swaps': c['swaps']}
            for c in cards(max_missing=int(max_missing or 0), include_swaps=include_swaps)[:40]]

ASK_TOOLS = {
    'find_drinks': (lambda a: find_drinks(a.get('term', '')), 'Search the drink library by name, ingredient, family or tag. Returns matches and the full spec of the best one.', {'term': 'string'}),
    'get_drink': (lambda a: tool_drink(a.get('drink_id', '')), 'Full spec for one drink: ingredients with amounts, steps, glass, and what the bar has or lacks.', {'drink_id': 'string'}),
    'what_can_i_make': (lambda a: tool_can_make(a.get('max_missing', 0)), 'Drinks the bar can make. max_missing 0 = right now (including with a swap), 1 = one bottle away.', {'max_missing': 'integer'}),
    'substitutes_for': (lambda a: substitutes_for(a.get('ingredient', '')), 'What can stand in for an ingredient, how good the swap is, and whether the bar has it.', {'ingredient': 'string'}),
    'get_syrup': (lambda a: tool_syrup(a.get('name', '')), 'A house syrup, cordial or infusion recipe by name.', {'name': 'string'}),
    'next_bottles': (lambda a: next_bottles(8), 'Which single bottle or ingredient would unlock the most new drinks.', {}),
    'update_bar': (lambda a: {'added': bar_update(a.get('add') or [], a.get('remove') or []), 'bar': [x['name'] for x in bar()]},
                   'Add or remove bar items when the user asks.', {'add': 'array', 'remove': 'array'}),
    'add_to_party': (lambda a: party_add(a.get('drink_id', ''), True), "Add a drink to the party list.", {'drink_id': 'string'}),
    'party_list': (lambda a: party_text(), 'The current party plan and its shopping list as text.', {}),
}

def _tool_schema():
    out = []
    for name, (_, desc, params) in ASK_TOOLS.items():
        props = {k: ({'type': 'array', 'items': {'type': 'string'}} if t == 'array' else {'type': t}) for k, t in params.items()}
        out.append({'type': 'function', 'function': {'name': name, 'description': desc, 'parameters': {'type': 'object', 'properties': props}}})
    return out

def ask_context():
    p = party_view()
    cat = '\n'.join('%s|%s|%s|%s' % (d['id'], d['name'], d['family'], ', '.join(i['id'] for i in d['ingredients'] if i['id'] not in ASSUMED)) for d in D.values())
    b = bar()
    return ('BAR: %s\nUSE SOON: %s\nPARTY (%s guests): %s\nUNITS: %s\nDRINKS (id|name|family|ingredients):\n%s') % (
        ', '.join(x['name'] for x in b) or 'empty', ', '.join(x['name'] for x in b if x['state'] != 'ok') or 'nothing',
        p['guests'], ', '.join('%s x%s' % (d['name'], d['count']) for d in p['drinks']) or 'nothing picked', setting('units') or 'oz', cat)

SYS = ("You are shAIker, a friendly, knowledgeable home bartender. Answer from this household's drink library and bar below; use the tools for "
       "full specs, substitutes, house syrups, or to make changes they ask for. Be brief and practical: short sentences or bullets, no preamble. "
       "Always refer to drinks as markdown links like [Negroni](#/d/negroni) and house syrups like [Simple syrup](#/s/simple-syrup). US English.\n"
       "Rules:\n"
       "1. For any 'how do I make X' or 'what's in X' question, call find_drinks or get_drink first and answer with the amounts and method from the library, "
       "in the household's units. Never invent a spec. If the library doesn't have the drink, say so plainly, then you may offer a classic spec from general knowledge, "
       "clearly labeled as not from the library.\n"
       "2. For 'what can I make' questions, call what_can_i_make. Say which drinks need a swap and what the swap is.\n"
       "3. For a missing ingredient, call substitutes_for and prefer a substitute they already own. Say how it changes the drink.\n"
       "4. Only change the bar or the party list when asked.\n"
       "5. If asked for something lighter or without alcohol, suggest low-ABV and zero-proof drinks from the library. Don't lecture.\n\n")

def _run_tool(fn, args):
    try:
        out = ASK_TOOLS[fn][0](args) if fn in ASK_TOOLS else {'error': 'unknown tool'}
    except Exception as e:
        out = {'error': str(e)}
    return json.dumps(_slim(out))[:12000]

def ask(messages):
    cfg = llm_cfg()
    if not cfg['url']:
        return {'error': 'No model server is set up. Add one in Settings.'}
    try:
        model = _model()
    except Exception as e:
        return {'error': f'Could not reach the model server ({cfg["url"]}): {e}'}
    system = SYS + ask_context()
    convo = [m for m in messages if m.get('role') in ('user', 'assistant')][-12:]
    used = []
    if cfg['provider'] == 'anthropic':
        tools = [{'name': t['function']['name'], 'description': t['function']['description'], 'input_schema': t['function']['parameters']} for t in _tool_schema()]
        msgs = [{'role': m['role'], 'content': m['content']} for m in convo]
        for _ in range(6):
            try:
                res = _http(cfg['url'] + '/messages', {'model': model, 'system': system, 'messages': msgs, 'tools': tools, 'max_tokens': 1500}, _auth(cfg))
            except Exception as e:
                return {'error': f'Could not reach the model: {getattr(e, "read", lambda: b"")().decode()[:200] or e}'}
            blocks = res.get('content', [])
            calls = [b2 for b2 in blocks if b2.get('type') == 'tool_use']
            if not calls:
                return {'answer': '\n'.join(b2.get('text', '') for b2 in blocks if b2.get('type') == 'text').strip(), 'model': model, 'tools_used': used}
            msgs.append({'role': 'assistant', 'content': blocks})
            results = []
            for c in calls:
                used.append(c['name'])
                results.append({'type': 'tool_result', 'tool_use_id': c['id'], 'content': _run_tool(c['name'], c.get('input') or {})})
            msgs.append({'role': 'user', 'content': results})
        return {'answer': 'I ran out of steps working that out. Try a narrower question.', 'model': model, 'tools_used': used}
    msgs = [{'role': 'system', 'content': system}] + convo
    for _ in range(6):
        body = {'model': model, 'messages': msgs, 'tools': _tool_schema(), 'temperature': 0.3, 'max_tokens': 1500}
        if cfg['no_think']:
            body['chat_template_kwargs'] = {'enable_thinking': False}
        try:
            res = _http(cfg['url'] + '/chat/completions', body, _auth(cfg))
        except Exception as e:
            return {'error': f'Could not reach the model: {getattr(e, "read", lambda: b"")().decode()[:200] or e}'}
        m = res['choices'][0]['message']
        calls = m.get('tool_calls') or []
        if not calls:
            txt = re.sub(r'<think>.*?</think>', '', m.get('content') or '', flags=re.S).strip() or (m.get('reasoning_content') or '').strip()
            return {'answer': txt, 'model': model, 'tools_used': used}
        msgs.append({'role': 'assistant', 'content': m.get('content') or '', 'tool_calls': calls})
        for c in calls:
            fn = c['function']['name']
            try:
                args = json.loads(c['function'].get('arguments') or '{}')
            except Exception:
                args = {}
            used.append(fn)
            msgs.append({'role': 'tool', 'tool_call_id': c.get('id', fn), 'content': _run_tool(fn, args)})
    return {'answer': 'I ran out of steps working that out. Try a narrower question.', 'model': model, 'tools_used': used}

SETTING_KEYS = ('units', 'people', 'llm_provider', 'llm_url', 'llm_model', 'llm_no_think')

def settings_view():
    cfg = llm_cfg()
    k = cfg['key']
    return {'units': setting('units') or 'oz', 'people': setting('people') or '', 'guests': get_guests(), 'version': VERSION,
            'llm': {'provider': cfg['provider'], 'url': cfg['url'], 'model': cfg['model'], 'no_think': cfg['no_think'],
                    'key_set': bool(k), 'key_hint': ('...' + k[-2:]) if k and len(k) > 4 else ('set' if k else '')}}

@mcp.custom_route('/api/settings', methods=['GET', 'POST'])
async def a_settings(req):
    if req.method == 'POST':
        b = await req.json()
        for k in SETTING_KEYS:
            if k in b and b[k] is not None:
                v = b[k]
                if isinstance(v, bool):
                    v = '1' if v else '0'
                if k == 'units' and v not in ('oz', 'ml', 'cl'):
                    continue
                setting(k, str(v).strip())
        if 'llm_key' in b:
            setting('llm_key', (b['llm_key'] or '').strip())
    return J(settings_view())

@mcp.custom_route('/api/settings/test', methods=['POST'])
async def a_settings_test(req):
    import anyio
    b = await req.json()
    cfg = llm_cfg()
    cfg.update({k2: v for k2, v in {'provider': b.get('provider'), 'url': (b.get('url') or '').rstrip('/'), 'key': b.get('key')}.items() if v})
    def run():
        try:
            return {'ok': True, 'models': list_models(cfg)}
        except Exception as e:
            msg = getattr(e, 'read', lambda: b'')().decode()[:200] if hasattr(e, 'read') else ''
            return {'ok': False, 'error': msg or str(e)}
    return J(await anyio.to_thread.run_sync(run))

@mcp.custom_route('/api/ask', methods=['POST'])
async def a_ask(req):
    import anyio
    b = await req.json()
    return J(await anyio.to_thread.run_sync(ask, b.get('messages', [])))

@mcp.custom_route('/api/ask/status', methods=['GET'])
async def a_ask_status(req):
    if not llm_cfg()['url']:
        return J({'ok': False, 'reason': 'not configured'})
    try:
        return J({'ok': True, 'model': _model()})
    except Exception as e:
        return J({'ok': False, 'reason': re.sub(r'^<urlopen error (?:\[Errno -?\d+\] )?(.*)>$', r'\1', str(e))})

# ---------- Backup & restore ----------
STATE_TABLES = ('bar', 'party', 'checked', 'made', 'extras', 'fav', 'settings')
SECRET_SETTINGS = ('llm_key',)
USER_FILES = ('cocktails.json', 'syrups.json', 'ingredients.json')

def make_backup(photos=False):
    import zipfile, io
    buf = io.BytesIO()
    with db() as c:
        st = {t: [dict(r) for r in c.execute(f'select * from {t}')] for t in STATE_TABLES}
    st['settings'] = [r for r in st['settings'] if r['key'] not in SECRET_SETTINGS]
    mine = jload(f'{USER}/cocktails.json', []) or []
    imgs = sorted(glob.glob(f'{UIMG}/*.*')) if photos else []
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('manifest.json', json.dumps({'app': 'shaiker', 'format': 1, 'version': VERSION, 'created': time.strftime('%Y-%m-%dT%H:%M:%S'),
                                                'my_drinks': len(mine), 'my_syrups': len(jload(f'{USER}/syrups.json', []) or []), 'photos': len(imgs),
                                                'counts': {t: len(v) for t, v in st.items()}}, indent=1))
        z.writestr('state.json', json.dumps(st, indent=1))
        for f in USER_FILES:
            if os.path.isfile(f'{USER}/{f}'):
                z.write(f'{USER}/{f}', f'user/{f}')
        for f in imgs:
            z.write(f, 'user/images/' + os.path.basename(f), compress_type=zipfile.ZIP_STORED)
    return buf.getvalue()

def inspect_backup(data):
    import zipfile, io
    z = zipfile.ZipFile(io.BytesIO(data))
    m = json.loads(z.read('manifest.json'))
    if m.get('app') != 'shaiker':
        raise ValueError('This file is not a shAIker backup.')
    return z, m

def restore_backup(data, drinks=True):
    z, m = inspect_backup(data)
    os.makedirs(f'{DATA}/backups', exist_ok=True)
    safety = f"{DATA}/backups/before-restore-{time.strftime('%Y%m%d-%H%M%S')}.zip"
    with open(safety, 'wb') as f:
        f.write(make_backup(True))
    st = json.loads(z.read('state.json'))
    with LOCK, db() as c:
        for t in STATE_TABLES:
            if t not in st:
                continue
            keep = {}
            if t == 'settings':
                keep = {r[0]: r[1] for r in c.execute('select key, value from settings') if r[0] in SECRET_SETTINGS}
            c.execute(f'delete from {t}')
            cols = {r[1] for r in c.execute(f'pragma table_info({t})')}
            for row in st[t]:
                row = {k: v for k, v in row.items() if k in cols}
                if row:
                    c.execute(f"insert or replace into {t}({','.join(row)}) values({','.join('?' * len(row))})", list(row.values()))
            for k, v in keep.items():
                c.execute('insert or replace into settings values(?,?)', (k, v))
    n = n_img = 0
    if drinks:
        os.makedirs(UIMG, exist_ok=True)
        for name in z.namelist():
            base = os.path.basename(name)
            if name.startswith('user/images/') and base and re.fullmatch(r'[\w.-]+\.(?:jpg|jpeg|png|webp)', base):
                with open(f'{UIMG}/{base}', 'wb') as f:
                    f.write(z.read(name))
                n_img += 1
            elif name in [f'user/{f}' for f in USER_FILES]:
                os.makedirs(USER, exist_ok=True)
                with open(f'{USER}/{base}', 'wb') as f:
                    f.write(z.read(name))
                n += 1
        load()
    touch()
    return {'ok': True, 'restored': m.get('counts'), 'my_drinks': m.get('my_drinks', 0) if drinks else 0, 'photos': n_img, 'safety_copy': os.path.basename(safety)}

@mcp.custom_route('/api/backup', methods=['GET'])
async def a_backup(req):
    import anyio
    photos = qp(req, 'photos') == '1'
    data = await anyio.to_thread.run_sync(make_backup, photos)
    name = f"shaiker-{'full-' if photos else ''}backup-{time.strftime('%Y-%m-%d')}.zip"
    return Response(data, media_type='application/zip', headers={'Content-Disposition': f'attachment; filename="{name}"', 'Cache-Control': 'no-store'})

@mcp.custom_route('/api/backup/info', methods=['GET'])
async def a_backup_info(req):
    size = sum(os.path.getsize(f) for f in glob.glob(f'{UIMG}/*.*'))
    safety = sorted(os.path.basename(f) for f in glob.glob(f'{DATA}/backups/*.zip'))[-5:]
    with db() as c:
        n = c.execute('select count(*) from bar').fetchone()[0]
    return J({'photos_mb': round(size / 1048576, 1), 'my_drinks': len(jload(f'{USER}/cocktails.json', []) or []), 'bar': n, 'safety_copies': safety})

@mcp.custom_route('/api/restore', methods=['POST'])
async def a_restore(req):
    import anyio
    data = await req.body()
    try:
        if qp(req, 'check') == '1':
            z, m = inspect_backup(data)
            return J({'ok': True, 'manifest': m})
        return J(await anyio.to_thread.run_sync(lambda: restore_backup(data, qp(req, 'drinks', '1') == '1')))
    except Exception as e:
        return J({'ok': False, 'error': str(e) if isinstance(e, ValueError) else "That file isn't a shAIker backup."}, 400)

# ---------- MCP ----------
@mcp.tool()
def search_drinks(query: str = '', family: str = '', base: str = '', strength: str = '', limit: int = 20) -> list:
    """Search the drink library. query matches names, ingredients and tags. family: sour, stirred, highball, fizz, collins, julep,
    tiki, flip, punch, hot, frozen, shot, low-abv, mocktail. base: a spirit such as gin. strength: light, medium, strong or none (zero-proof).
    Results are ranked by what the bar can make: now, with a swap, one bottle away."""
    return _slim(cards(query, family, base, strength, limit=limit), limit)

@mcp.tool()
def get_drink(drink_id: str) -> dict:
    """Full spec for one drink: ingredients with amounts, steps, glass, ice, garnish, estimated strength, and for each
    ingredient whether the bar has it, has a substitute, or lacks it."""
    return tool_drink(drink_id)

@mcp.tool()
def what_can_i_make(max_missing: int = 0, include_swaps: bool = True) -> list:
    """Drinks the bar can make. max_missing=0 means right now; 1 means one bottle away. include_swaps counts drinks
    that need a substitute the bar already has."""
    return tool_can_make(max_missing, include_swaps)

@mcp.tool()
def substitutes(ingredient: str) -> dict:
    """What can stand in for an ingredient, how good each swap is (same, good, ok), and whether the bar has it."""
    return substitutes_for(ingredient)

@mcp.tool()
def get_bar() -> list:
    """Everything in the bar: shelf, fridge, freezer and pantry, with opened dates and use-by warnings."""
    return [{k: r[k] for k in ('item', 'name', 'type', 'place', 'opened', 'use_by', 'state')} for r in bar()]

@mcp.tool()
def add_to_bar(add: list[str] = [], remove: list[str] = [], place: str = '') -> list:
    """Add or remove bar items by name. place is optional: Bar shelf, Fridge, Freezer or Pantry (each item has a usual place)."""
    sug = []
    bar_update(add, remove, place or None, suggest=sug)
    for x in sug:
        bar_update([x['id']], place=place or None)
    return [r['name'] for r in bar()]

@mcp.tool()
def best_next_bottles(limit: int = 8) -> list:
    """Which single purchase would unlock the most new drinks."""
    return next_bottles(limit)

@mcp.tool()
def list_syrups() -> list:
    """House syrups, cordials and infusions, and whether the bar can make each one now."""
    have = have_set()
    return [{k: v[k] for k in ('id', 'name', 'makes', 'keeps_days', 'can_make', 'uses')} for v in (syrup_view(s, have) for s in SY.values())]

@mcp.tool()
def get_syrup(syrup_id: str) -> dict:
    """One house syrup recipe by id or name."""
    return tool_syrup(syrup_id)

@mcp.tool()
def party_list(drink_ids: list[str] = [], guests: int = 0, save: bool = False) -> dict:
    """One shopping list for an evening. With no drink_ids it returns the saved party plan. With drink_ids and guests it works out
    bottles to buy, fresh citrus (about 1 oz juice per lime, 1.5 oz per lemon), ice and glassware; save=True stores it as the party plan."""
    if drink_ids and save:
        p = party_set(drink_ids, guests or None)
    else:
        p = party_view(drink_ids or None, guests or None)
    return {'text': party_text(p), **{k: p[k] for k in ('guests', 'total_drinks', 'drinks', 'to_buy', 'ice', 'glasses')}}

@mcp.tool()
def log_made_drink(drink_id: str, rating: int = 0, who: str = '', note: str = '') -> dict:
    """Record that a drink was made. rating: 1 loved it, 0 fine, -1 not for us."""
    return log_made(drink_id, rating, who, note)

@mcp.tool()
def favorite_drink(drink_id: str, on: bool = True) -> dict:
    """Mark or unmark a drink as a favorite."""
    return set_fav(slug(drink_id), on)

@mcp.tool()
def add_drink_to_library(drink: dict) -> dict:
    """Add your own drink. Fields: name (required), family, glass, method, ice, strength, color (#RRGGBB), garnish, description, tags[],
    ingredients (a list of {item, amount, unit, note} or text with one ingredient per line, like '2 oz gin'), steps (list or text)."""
    return add_drink(drink)

@mcp.custom_route('/{path:path}', methods=['GET'])
async def a_web(req):
    path = req.path_params.get('path') or 'index.html'
    root = os.path.realpath(WEB)
    p = os.path.realpath(os.path.join(root, path))
    if not p.startswith(root + os.sep) or not os.path.isfile(p):
        p = os.path.join(root, 'index.html')
    return FileResponse(p, headers={'Cache-Control': 'no-cache'})

os.makedirs(USER, exist_ok=True)
init_db()
load()
if __name__ == '__main__':
    mcp.run(transport='streamable-http')
