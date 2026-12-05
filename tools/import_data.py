#!/usr/bin/env python3
"""Check a folder of drink data and install it as shAIker's library.

The folder holds cocktails.json, ingredients.json, substitutes.json, syrups.json and, optionally,
images/ and ATTRIBUTION.md (see docs/wiki/Data-format.md for the fields).

  python3 tools/import_data.py my-data --check          # only check, change nothing
  python3 tools/import_data.py my-data                  # install as the library that ships with the app (app/data-seed)
  python3 tools/import_data.py my-data --data ./data    # install into a running copy's data folder

With --data the library is marked as your own, so app updates leave it alone. Restart shAIker afterwards.
Your bar, party list and the drinks you added in the app are never touched."""
import argparse, json, os, re, shutil, sys, time

FAMILIES = ['sour', 'stirred', 'highball', 'fizz', 'collins', 'julep', 'tiki', 'flip', 'punch', 'hot', 'frozen', 'shot', 'low-abv', 'mocktail', 'other']
GLASSES = ['coupe', 'martini', 'rocks', 'double-rocks', 'highball', 'collins', 'nick-and-nora', 'copper-mug', 'hurricane', 'tiki', 'wine', 'flute', 'mug', 'julep-cup', 'shot']
METHODS = ['shake', 'stir', 'build', 'blend', 'swizzle', 'throw', 'muddle-shake', 'layer']
ICES = ['none', 'cubes', 'large cube', 'crushed', 'pebble']
UNITS = ['oz', 'ml', 'dash', 'barspoon', 'tsp', 'tbsp', 'drop', 'piece', 'leaf', 'sprig', 'slice', 'wedge', 'top', 'splash', 'cup', 'scoop']
TYPES = ['spirit', 'liqueur', 'fortified-wine', 'wine', 'beer', 'bitters', 'syrup', 'juice', 'mixer', 'dairy', 'egg', 'fruit', 'herb', 'spice', 'sweetener', 'garnish', 'other']
ASSUMED = {'water', 'ice', 'hot water', 'boiling water', 'cold water', 'crushed ice', 'ice cubes'}

def norm(s):
    import unicodedata
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().strip().lower())

def check(folder):
    """Returns (errors, warnings, counts). Errors stop an import; warnings don't."""
    E, W = [], []
    def load(name, kind):
        p = os.path.join(folder, name)
        if not os.path.isfile(p):
            E.append(f'{name} is missing'); return kind()
        try:
            x = json.load(open(p, encoding='utf-8'))
        except Exception as e:
            E.append(f'{name} is not valid JSON: {e}'); return kind()
        if not isinstance(x, kind):
            E.append(f'{name} should be a JSON {"array" if kind is list else "object"}'); return kind()
        return x
    drinks, ings, subs, syrups = load('cocktails.json', list), load('ingredients.json', dict), load('substitutes.json', list), load('syrups.json', list)
    names = {}
    for k, v in ings.items():
        if k != re.sub(r'\s+', ' ', k.strip().lower()):
            W.append(f'ingredient "{k}": ids should be lowercase with single spaces')
        if not isinstance(v, dict):
            E.append(f'ingredient "{k}" should be an object'); continue
        if not v.get('name'):
            E.append(f'ingredient "{k}" has no name')
        if v.get('type') not in TYPES:
            E.append(f'ingredient "{k}": type "{v.get("type")}" is not one of {", ".join(TYPES)}')
        if v.get('where') not in ('bar', 'fridge', 'freezer', 'pantry'):
            E.append(f'ingredient "{k}": where should be bar, fridge, freezer or pantry')
        if v.get('shelf_days') is not None and not (isinstance(v['shelf_days'], (int, float)) and v['shelf_days'] > 0):
            E.append(f'ingredient "{k}": shelf_days should be a positive number or null')
        for a in [k] + list(v.get('aka') or []):
            if norm(a) in names and names[norm(a)] != k and norm(a) not in ings:
                W.append(f'"{a}" is another name for both "{names[norm(a)]}" and "{k}"')
            names.setdefault(norm(a), k)
    known = lambda i: norm(i) in names or norm(i) in ASSUMED
    sy_ids = set()
    for s in syrups:
        sid = s.get('id') or '?'
        if not s.get('id') or not s.get('name'):
            E.append(f'syrup "{sid}" needs an id and a name')
        if sid in sy_ids:
            E.append(f'syrup id "{sid}" is used twice')
        sy_ids.add(sid)
        if not s.get('ingredients') or not s.get('steps'):
            E.append(f'syrup "{sid}" needs ingredients and steps')
        for i in s.get('ingredients') or []:
            if i.get('unit') not in UNITS + ['g', 'lb', 'kg']:
                W.append(f'syrup "{sid}": unit "{i.get("unit")}" for {i.get("item")} is unusual')
            if not known(i.get('item')):
                W.append(f'syrup "{sid}": "{i.get("item")}" is not in ingredients.json')
    for k, v in ings.items():
        if isinstance(v, dict) and v.get('homemade') and v['homemade'] not in sy_ids:
            E.append(f'ingredient "{k}": homemade points at "{v["homemade"]}", which is not in syrups.json')
    seen, photos = set(), 0
    for d in drinks:
        did = d.get('id') or d.get('name') or '?'
        if not d.get('id') or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', d.get('id') or ''):
            E.append(f'drink "{did}": id should be lowercase words joined by hyphens')
        if did in seen:
            E.append(f'drink id "{did}" is used twice')
        seen.add(did)
        if not d.get('name'):
            E.append(f'drink "{did}" has no name')
        for f, allowed in (('family', FAMILIES), ('glass', GLASSES), ('method', METHODS), ('ice', ICES), ('strength', ['light', 'medium', 'strong', 'none'])):
            if d.get(f) not in allowed:
                E.append(f'drink "{did}": {f} "{d.get(f)}" is not one of {", ".join(allowed)}')
        if not re.fullmatch(r'#[0-9a-fA-F]{6}', d.get('color') or ''):
            E.append(f'drink "{did}": color should look like #B8352B')
        if not d.get('ingredients'):
            E.append(f'drink "{did}" has no ingredients')
        if not d.get('steps'):
            W.append(f'drink "{did}" has no steps')
        for i in d.get('ingredients') or []:
            if not i.get('item'):
                E.append(f'drink "{did}": an ingredient has no item'); continue
            if i.get('unit') not in UNITS:
                E.append(f'drink "{did}": unit "{i.get("unit")}" for {i["item"]} is not one of {", ".join(UNITS)}')
            if i.get('unit') != 'top' and i.get('amount') is not None and not isinstance(i['amount'], (int, float)):
                E.append(f'drink "{did}": amount for {i["item"]} should be a number')
            if not known(i['item']):
                W.append(f'drink "{did}": "{i["item"]}" is not in ingredients.json (it will still work, as its own item)')
        for b in d.get('base') or []:
            if not known(b):
                W.append(f'drink "{did}": base "{b}" is not in ingredients.json')
        if d.get('image'):
            if not os.path.isfile(os.path.join(folder, d['image'])):
                E.append(f'drink "{did}": image {d["image"]} is not in the folder')
            else:
                photos += 1
    for s in subs:
        if s.get('quality') not in ('same', 'good', 'ok'):
            E.append(f'substitute {s.get("need")} -> {s.get("use")}: quality should be same, good or ok')
        for f in ('need', 'use'):
            if not known(s.get(f)):
                W.append(f'substitute {s.get("need")} -> {s.get("use")}: "{s.get(f)}" is not in ingredients.json')
    if photos and not os.path.isfile(os.path.join(folder, 'ATTRIBUTION.md')):
        E.append('there are photos but no ATTRIBUTION.md crediting them')
    return E, W, {'drinks': len(drinks), 'ingredients': len(ings), 'substitutes': len(subs), 'syrups': len(syrups), 'photos': photos}

def install(folder, dest, mark=None):
    tmp = dest.rstrip('/') + '.new'
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(os.path.join(tmp, 'images'))
    for f in ('cocktails.json', 'ingredients.json', 'substitutes.json', 'syrups.json', 'ATTRIBUTION.md'):
        if os.path.isfile(os.path.join(folder, f)):
            shutil.copy2(os.path.join(folder, f), os.path.join(tmp, f))
    used = {os.path.basename(d['image']) for d in json.load(open(os.path.join(folder, 'cocktails.json'), encoding='utf-8')) if d.get('image')}
    for f in sorted(used):
        shutil.copy2(os.path.join(folder, 'images', f), os.path.join(tmp, 'images', f))
    if not os.path.isfile(os.path.join(tmp, 'ATTRIBUTION.md')):
        open(os.path.join(tmp, 'ATTRIBUTION.md'), 'w').write('# Photo credits\n\nThis library has no photos. Every drink is drawn by shAIker from its glass and color.\n')
    if mark:
        json.dump(mark, open(os.path.join(tmp, '.seed'), 'w'))
    shutil.rmtree(dest, ignore_errors=True)
    os.replace(tmp, dest)

def main():
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser(description='Check and install a drink library for shAIker.')
    ap.add_argument('folder')
    ap.add_argument('--check', action='store_true', help='only check the folder')
    ap.add_argument('--data', help="a running copy's data folder; installs to <data>/library")
    ap.add_argument('--quiet', action='store_true', help="don't list warnings")
    a = ap.parse_args()
    E, W, n = check(a.folder)
    if W and not a.quiet:
        print(f'{len(W)} things to look at:')
        for w in W[:60]:
            print('  -', w)
        if len(W) > 60:
            print(f'  ... and {len(W) - 60} more')
    if E:
        print(f'{len(E)} problems to fix first:')
        for e in E[:80]:
            print('  x', e)
        sys.exit(1)
    print(f"OK: {n['drinks']} drinks, {n['ingredients']} ingredients, {n['substitutes']} substitutes, {n['syrups']} syrups, {n['photos']} photos" + (f', {len(W)} warnings' if W else ''))
    if a.check:
        return
    if a.data:
        install(a.folder, os.path.join(a.data, 'library'), {'source': 'import', 'copied': time.strftime('%Y-%m-%dT%H:%M:%S')})
        print(f'Installed into {os.path.join(a.data, "library")}. Restart shAIker to load it.')
    else:
        install(a.folder, os.path.join(here, 'app', 'data-seed'))
        print('Installed into app/data-seed. Rebuild the container (docker compose up -d --build) to ship it.')

if __name__ == '__main__':
    main()
