#!/usr/bin/env python3
"""Write a small sample dataset (same schema as the real one) into a folder.
Used for development and tests: python3 tools/make_sample.py /tmp/sample"""
import json, os, sys

def I(item, amount=None, unit='oz', note=''):
    d = {'item': item, 'amount': amount, 'unit': unit}
    if note:
        d['note'] = note
    return d

def D(id, name, family, base, glass, method, ice, ings, garnish, steps, desc, tags, strength, color):
    return {'id': id, 'name': name, 'family': family, 'base': base, 'glass': glass, 'method': method, 'ice': ice, 'ingredients': ings,
            'garnish': garnish, 'steps': steps, 'description': desc, 'tags': tags, 'strength': strength, 'color': color, 'sources': []}

DRINKS = [
 D('negroni', 'Negroni', 'stirred', ['gin'], 'rocks', 'stir', 'large cube', [I('gin', 1), I('campari', 1), I('sweet vermouth', 1)], 'orange peel',
   ['Stir everything with ice until well chilled, about 20 seconds.', 'Strain over a large cube and express an orange peel over the top.'],
   'Equal parts gin, bitter and sweet. Hard to get wrong.', ['classic', 'bitter'], 'strong', '#B8352B'),
 D('daiquiri', 'Daiquiri', 'sour', ['white rum'], 'coupe', 'shake', 'none', [I('white rum', 2), I('lime juice', 1), I('simple syrup', 0.75)], 'lime wheel',
   ['Shake everything hard with ice for 12 seconds.', 'Strain into a chilled coupe.'], 'Rum, lime and sugar. The test of any bar.', ['classic'], 'medium', '#E9EBC4'),
 D('margarita', 'Margarita', 'sour', ['tequila'], 'rocks', 'shake', 'cubes', [I('tequila', 2), I('cointreau', 1), I('lime juice', 1), I('salt', None, 'piece', 'for the rim, optional')], 'salt rim, lime wedge',
   ['Salt half the rim of a rocks glass if you like.', 'Shake the tequila, Cointreau and lime with ice.', 'Strain over fresh ice.'], 'Bright, sharp and a little salty.', ['classic'], 'medium', '#DDE5A8'),
 D('manhattan', 'Manhattan', 'stirred', ['rye whiskey'], 'nick-and-nora', 'stir', 'none', [I('rye whiskey', 2), I('sweet vermouth', 1), I('angostura bitters', 2, 'dash')], 'cherry',
   ['Stir with ice for 25 seconds.', 'Strain into a chilled glass and drop in a cherry.'], 'Rye, vermouth and bitters, stirred until silky.', ['classic'], 'strong', '#8E2F1C'),
 D('mojito', 'Mojito', 'highball', ['white rum'], 'highball', 'muddle-shake', 'crushed', [I('white rum', 2), I('lime juice', 0.75), I('simple syrup', 0.5), I('mint', 8, 'leaf'), I('soda water', None, 'top')], 'mint sprig',
   ['Press the mint gently with the syrup in the glass.', 'Add rum, lime and crushed ice, then stir.', 'Top with soda water and more ice.'], 'Mint, lime and rum over crushed ice.', ['classic', 'refreshing'], 'light', '#D9EBC9'),
 D('moscow-mule', 'Moscow Mule', 'highball', ['vodka'], 'copper-mug', 'build', 'cubes', [I('vodka', 2), I('lime juice', 0.5), I('ginger beer', None, 'top')], 'lime wedge',
   ['Fill a mug with ice.', 'Add vodka and lime, then top with ginger beer and stir once.'], 'Vodka, lime and spicy ginger beer.', ['classic', 'refreshing'], 'light', '#E8D9A0'),
 D('whiskey-sour', 'Whiskey Sour', 'sour', ['bourbon'], 'coupe', 'shake', 'none', [I('bourbon', 2), I('lemon juice', 0.75), I('simple syrup', 0.75), I('egg white', 0.5, 'oz', 'optional')], 'lemon peel',
   ['Shake everything without ice for 10 seconds.', 'Add ice and shake hard again.', 'Strain into a chilled coupe.'], 'Bourbon and lemon under a soft foam.', ['classic'], 'medium', '#E6B75A'),
 D('mai-tai', 'Mai Tai', 'tiki', ['aged rum'], 'double-rocks', 'shake', 'crushed', [I('aged rum', 2), I('orange curacao', 0.5), I('orgeat', 0.5), I('lime juice', 1), I('simple syrup', 0.25)], 'mint sprig, lime shell',
   ['Shake with a little crushed ice.', 'Pour everything into the glass and top with more crushed ice.'], 'Aged rum, lime and almond.', ['tiki'], 'strong', '#D98A2B'),
 D('french-75', 'French 75', 'fizz', ['gin'], 'flute', 'shake', 'none', [I('gin', 1), I('lemon juice', 0.5), I('simple syrup', 0.5), I('sparkling wine', None, 'top')], 'lemon twist',
   ['Shake the gin, lemon and syrup with ice.', 'Strain into a flute and top with sparkling wine.'], 'Gin sour with bubbles.', ['classic', 'sparkling'], 'medium', '#F1E3A6'),
 D('irish-coffee', 'Irish Coffee', 'hot', ['irish whiskey'], 'mug', 'build', 'none', [I('irish whiskey', 1.5), I('hot coffee', 4), I('demerara syrup', 0.5), I('heavy cream', 1, 'oz', 'lightly whipped')], 'grated nutmeg',
   ['Warm the glass with hot water, then empty it.', 'Add whiskey, syrup and coffee and stir.', 'Float the cream over the back of a spoon.'], 'Hot coffee and whiskey under cold cream.', ['hot'], 'light', '#3B2416'),
 D('mint-julep', 'Mint Julep', 'julep', ['bourbon'], 'julep-cup', 'build', 'crushed', [I('bourbon', 2.5), I('simple syrup', 0.5), I('mint', 10, 'leaf')], 'mint sprig',
   ['Press the mint gently with the syrup in the cup.', 'Add bourbon and pack with crushed ice.', 'Stir until the cup frosts, then top with more ice.'], 'Bourbon and mint in a frosty cup.', ['classic'], 'strong', '#C98A3A'),
 D('virgin-mule', 'Ginger Lime Cooler', 'mocktail', [], 'collins', 'build', 'cubes', [I('lime juice', 0.75), I('ginger syrup', 0.75), I('soda water', None, 'top')], 'lime wheel',
   ['Fill a tall glass with ice.', 'Add lime and ginger syrup, top with soda and stir.'], 'Zero-proof, sharp and gingery.', ['zero-proof'], 'none', '#EADFA8'),
 D('espresso-martini', 'Espresso Martini', 'sour', ['vodka'], 'martini', 'shake', 'none', [I('vodka', 1.5), I('coffee liqueur', 1), I('espresso', 1), I('simple syrup', 0.25)], 'three coffee beans',
   ['Shake very hard with ice so it foams.', 'Strain into a chilled glass.'], 'Coffee, vodka and a thick foam.', ['modern'], 'medium', '#2B1A12'),
 D('hurricane', 'Hurricane', 'tiki', ['aged rum'], 'hurricane', 'shake', 'crushed', [I('aged rum', 2), I('passion fruit syrup', 1), I('lemon juice', 1)], 'orange slice, cherry',
   ['Shake with ice.', 'Strain over crushed ice.'], 'Rum and passion fruit, tall and red-gold.', ['tiki'], 'strong', '#D9532B'),
 D('kir-royale', 'Kir Royale', 'fizz', [], 'flute', 'build', 'none', [I('creme de cassis', 0.5), I('sparkling wine', None, 'top')], 'blackberry',
   ['Pour the cassis into a flute.', 'Top slowly with cold sparkling wine.'], 'Blackcurrant and bubbles.', ['classic', 'sparkling'], 'light', '#C2416B'),
 D('mudslide', 'Mudslide', 'other', ['vodka'], 'rocks', 'shake', 'cubes', [I('vodka', 1), I('Kahlua', 1), I('Baileys', 1.5)], 'grated chocolate',
   ['Shake everything with ice.', 'Strain over fresh ice.'], 'Coffee, cream and vodka. Dessert in a glass.', ['creamy'], 'medium', '#B58A5F'),
]

def G(name, type, category, where='bar', shelf=None, aka=None, homemade=None):
    return {'name': name, 'type': type, 'category': category, 'where': where, 'shelf_days': shelf, 'aka': aka or [], 'homemade': homemade}

ING = {
 'gin': G('Gin', 'spirit', 'gin', aka=['london dry gin']), 'vodka': G('Vodka', 'spirit', 'vodka'), 'white rum': G('White rum', 'spirit', 'rum', aka=['light rum']),
 'aged rum': G('Aged rum', 'spirit', 'rum', aka=['dark rum', 'gold rum']), 'tequila': G('Tequila', 'spirit', 'tequila', aka=['blanco tequila']),
 'bourbon': G('Bourbon', 'spirit', 'whiskey'), 'rye whiskey': G('Rye whiskey', 'spirit', 'whiskey', aka=['rye']), 'irish whiskey': G('Irish whiskey', 'spirit', 'whiskey'),
 'campari': G('Campari', 'liqueur', 'bitter liqueur'), 'cointreau': G('Cointreau', 'liqueur', 'orange liqueur'), 'triple sec': G('Triple sec', 'liqueur', 'orange liqueur'),
 'orange curacao': G('Orange curaçao', 'liqueur', 'orange liqueur', aka=['dry curacao']), 'coffee liqueur': G('Coffee liqueur', 'liqueur', 'coffee liqueur', aka=['kahlua']),
 'sweet vermouth': G('Sweet vermouth', 'fortified-wine', 'vermouth', 'fridge', 30, aka=['red vermouth']), 'sparkling wine': G('Sparkling wine', 'wine', 'sparkling', 'fridge', 2, aka=['champagne', 'prosecco']),
 'angostura bitters': G('Angostura bitters', 'bitters', 'aromatic bitters'), 'lime juice': G('Lime juice', 'juice', 'citrus', 'fridge', 1), 'lemon juice': G('Lemon juice', 'juice', 'citrus', 'fridge', 1),
 'lime': G('Lime', 'fruit', 'citrus', 'fridge', 14), 'lemon': G('Lemon', 'fruit', 'citrus', 'fridge', 21),
 'simple syrup': G('Simple syrup', 'syrup', 'syrup', 'fridge', 30, homemade='simple-syrup'), 'demerara syrup': G('Demerara syrup', 'syrup', 'syrup', 'fridge', 30, homemade='demerara-syrup'),
 'ginger syrup': G('Ginger syrup', 'syrup', 'syrup', 'fridge', 14, homemade='ginger-syrup'), 'orgeat': G('Orgeat', 'syrup', 'syrup', 'fridge', 30),
 'passion fruit syrup': G('Passion fruit syrup', 'syrup', 'syrup', 'fridge', 21), 'soda water': G('Soda water', 'mixer', 'mixer', 'fridge', 3, aka=['club soda', 'sparkling water']),
 'ginger beer': G('Ginger beer', 'mixer', 'mixer', 'fridge', 3), 'mint': G('Mint', 'herb', 'herb', 'fridge', 7, aka=['mint leaves']), 'egg white': G('Egg white', 'egg', 'egg', 'fridge', 21),
 'heavy cream': G('Heavy cream', 'dairy', 'dairy', 'fridge', 7), 'hot coffee': G('Hot coffee', 'other', 'coffee', 'pantry'), 'espresso': G('Espresso', 'other', 'coffee', 'pantry'),
 'sugar': G('Sugar', 'sweetener', 'sugar', 'pantry'), 'demerara sugar': G('Demerara sugar', 'sweetener', 'sugar', 'pantry'), 'ginger': G('Fresh ginger', 'spice', 'spice', 'fridge', 21),
 'irish cream': G('Irish cream', 'liqueur', 'cream liqueur', 'fridge', 180, aka=['Baileys', "Bailey's Irish Cream"]),
 'crème de cassis': G('Crème de cassis', 'liqueur', 'fruit liqueur', aka=['cassis']),
 'salt': G('Salt', 'spice', 'spice', 'pantry'), 'water': G('Water', 'other', 'water', 'pantry'),
}
SUBS = [
 {'need': 'cointreau', 'use': 'triple sec', 'quality': 'good', 'note': 'Slightly sweeter; use a touch less.'},
 {'need': 'cointreau', 'use': 'orange curacao', 'quality': 'good', 'note': 'A little richer and drier.'},
 {'need': 'orange curacao', 'use': 'cointreau', 'quality': 'good', 'note': 'Cleaner and a bit stronger.'},
 {'need': 'rye whiskey', 'use': 'bourbon', 'quality': 'good', 'note': 'Sweeter and rounder.'},
 {'need': 'bourbon', 'use': 'rye whiskey', 'quality': 'good', 'note': 'Drier and spicier.'},
 {'need': 'aged rum', 'use': 'white rum', 'quality': 'ok', 'note': 'Lighter; you lose the caramel notes.'},
 {'need': 'simple syrup', 'use': 'demerara syrup', 'quality': 'good', 'note': 'Adds a light caramel note.'},
 {'need': 'irish whiskey', 'use': 'bourbon', 'quality': 'ok', 'note': 'Sweeter and heavier.'},
]
SYRUPS = [
 {'id': 'simple-syrup', 'name': 'Simple syrup', 'makes': 'about 1 1/2 cups', 'keeps_days': 30, 'ingredients': [I('sugar', 1, 'cup'), I('water', 1, 'cup')], 'steps': ['Stir the sugar into hot water until it dissolves.', 'Cool, bottle and keep in the fridge.']},
 {'id': 'demerara-syrup', 'name': 'Demerara syrup', 'makes': 'about 1 1/2 cups', 'keeps_days': 30, 'ingredients': [I('demerara sugar', 1, 'cup'), I('water', 1, 'cup')], 'steps': ['Warm the sugar and water gently, stirring, until clear.', 'Cool and bottle.']},
 {'id': 'ginger-syrup', 'name': 'Ginger syrup', 'makes': 'about 1 cup', 'keeps_days': 14, 'ingredients': [I('ginger', 4, 'oz', 'peeled and sliced'), I('sugar', 1, 'cup'), I('water', 1, 'cup')], 'steps': ['Simmer everything for 15 minutes.', 'Cool, strain and bottle.']},
]

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'sample-data'
    os.makedirs(os.path.join(out, 'images'), exist_ok=True)
    for n, x in (('cocktails', DRINKS), ('ingredients', ING), ('substitutes', SUBS), ('syrups', SYRUPS)):
        json.dump(x, open(os.path.join(out, n + '.json'), 'w'), indent=1, ensure_ascii=False)
    open(os.path.join(out, 'ATTRIBUTION.md'), 'w').write('# Photo credits\n\nThe sample dataset has no photos. Every drink is drawn from its glass and color.\n')
    print(f'Wrote {len(DRINKS)} drinks, {len(ING)} ingredients, {len(SUBS)} substitutes, {len(SYRUPS)} syrups to {out}')
