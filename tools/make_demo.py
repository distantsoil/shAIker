#!/usr/bin/env python3
"""Build an invented home bar for screenshots and for trying shAIker out.

  python3 tools/make_demo.py demo-data
  SHAIKER_DATA=demo-data SHAIKER_PORT=8100 python3 app/server.py

Nothing here is real: the household, the bottles and the party are made up. It works with whatever
drink library is in app/data-seed, and skips anything that library doesn't know."""
import datetime, os, shutil, sys

out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'demo-data')
if os.path.exists(out):
    if not os.path.isfile(os.path.join(out, '.demo')):
        sys.exit(f'{out} exists and is not a demo folder. Pick another name.')
    shutil.rmtree(out)
os.makedirs(out)
open(os.path.join(out, '.demo'), 'w').write('made by tools/make_demo.py\n')
os.environ['SHAIKER_DATA'] = out
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import server as S  # noqa: E402

day = lambda n: (datetime.date.today() - datetime.timedelta(days=n)).isoformat()
BAR = ['gin', 'bourbon', 'rye whiskey', 'white rum', 'aged rum', 'tequila', 'vodka', 'campari', 'triple sec', 'maraschino liqueur', 'coffee liqueur',
       'angostura bitters', 'orange bitters', 'sweet vermouth', 'dry vermouth', 'lime', 'lemon', 'orange', 'mint', 'soda water', 'tonic water',
       'ginger beer', 'egg white', 'simple syrup', 'sugar', 'demerara sugar', 'honey', 'salt', 'espresso', 'heavy cream']
known = [b for b in BAR if S.resolve(b)[1] != 'new']
S.bar_update(known)
# A lived-in fridge: vermouth opened a while ago, mint on its last day, syrup made last week.
with S.db() as c:
    for item, ago in (('sweet vermouth', 26), ('dry vermouth', 9), ('mint', 6), ('simple syrup', 8), ('soda water', 1), ('heavy cream', 3), ('lime', 4), ('lemon', 4)):
        c.execute('update bar set opened=? where item=?', (day(ago), S.canon(item)))
S.setting('people', 'Robin, Jordan')
S.setting('units', 'oz')
S.setting('guests', '8')

S.add_drink({'name': 'Porch Light', 'family': 'highball', 'glass': 'collins', 'method': 'build', 'ice': 'cubes', 'strength': 'light', 'color': '#F2C6A0',
             'description': 'The house highball: gin, bitter orange and a long pour of tonic.', 'garnish': 'orange slice', 'tags': 'house, refreshing',
             'ingredients': '1 oz gin\n3/4 oz Campari\n1/2 oz lemon juice\ntop with tonic water', 'steps': 'Fill a tall glass with ice.\nAdd the gin, Campari and lemon.\nTop with tonic and stir once.'})
S.add_syrup({'name': 'Chili honey syrup', 'makes': 'about 1 cup', 'keeps_days': 21, 'ingredients': '1 cup honey\n1/2 cup water\n2 dried chilies',
             'steps': 'Warm the honey, water and chilies gently for 5 minutes. Do not boil.\nCool, strain and bottle.'})

cs = S.cards()
now = [c for c in cs if c['tier'] == 0]
swap = [c for c in cs if c['tier'] == 1]
one = [c for c in cs if c['tier'] == 2]
want = ['negroni', 'margarita', 'paloma', 'aperol-spritz', 'mojito', 'french-75', 'whiskey-sour']
party = [w for w in want if w in S.D][:4] or [c['id'] for c in (now[:2] + swap[:1] + one[:1])]
zero = next((c['id'] for c in cs if c['strength'] == 'none'), None)
if zero and zero not in party:
    party.append(zero)
S.party_set(party, 8)
with S.db() as c:  # not everyone has one of everything
    for k, d in enumerate(party):
        if k % 2:
            c.execute('update party set count=? where drink_id=?', (4, d))
with S.db() as c:
    c.execute("insert or replace into extras(item, amount, checked) values('Cocktail napkins', '', 0)")
for d in [c['id'] for c in now[:3]] + ['porch-light']:
    S.set_fav(d, True)
for k, d in enumerate(now[:4]):
    S.log_made(d['id'], [1, 0, 1, 1][k], ['Robin', '', 'Jordan', ''][k], ['', 'A touch less syrup next time', 'House favorite', ''][k], day(2 + 5 * k))
print(f"Demo bar in {out}: {len(known)} bar items, {len(S.D)} drinks ({len(now)} makeable now, {len(swap)} with a swap, {len(one)} one bottle away), party of 8 with {len(party)} drinks.")
print(f'Run it:  SHAIKER_DATA={out} SHAIKER_PORT=8100 python3 app/server.py')
