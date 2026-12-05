# Working log

Decisions and lessons from building shAIker, newest last. Short on purpose.

## Where it came from

- Forked from a sibling self-hosted household app by the same author. Kept: one Python file serving a web UI, a JSON API and an MCP endpoint; JSON files plus SQLite; the single-page front end with no build step; the visual system (type, panels, chips, tab bar on phones, help pages with icons, undo toasts, dark mode, backup and restore).
- Dropped completely: weekly planning, the calendar and calendar push, card scanning, freshness trips, pack sizes, web search from Ask. None of it fits a bar.
- New palette: deep teal (`#0E5A64`) with an amber accent (`#D98E1F` light, `#EBA43C` dark) on warm paper. Checked for contrast in both themes.
- New mark: a tilted cobbler shaker with an amber band, on a teal tile so it reads on light and dark.

## Its own look (second pass)

- Asked to make it clearly a different app from its sibling at a glance, keeping layout, flows and accessibility.
- Header: ink-teal bar in light mode too, amber rule underneath, nav as text with an amber underline for the current page instead of tinted pills. Phone tab bar marks the current tab with an amber line on top.
- Display type: Fraunces (serif) for headings, the brand and drink names. Instrument Sans stays for body text.
- Cards: 4:3 art, 12 px corners, a thin amber rule under the art, and the tier as an uppercase flag on the left edge ("Can make now" is ink with an amber dot).
- Background: warmer paper with a faint dot grid; deeper teal-black in dark mode. Panels and buttons have smaller radii.
- All of it is one block at the end of `app/web/app.css`, so it is easy to tune. Icon and name unchanged.

## Data

- The library (cocktails, ingredients, substitutes, syrups, photos, credits) ships in `app/data-seed/` and is copied to `<data>/library` on first start. A hash of the seed is stored in `library/.seed`; when an update ships a different library it is copied again.
- A library installed with `tools/import_data.py --data` is marked `source: import` and never overwritten.
- Things the user adds live in `<data>/user/` and are never touched by updates. User drinks win over library drinks with the same id.
- State (bar, party, ticks, history, favorites, settings) is in `<data>/state.db`.
- The server is lenient when loading (a bad drink is skipped, unknown enum values fall back). `tools/import_data.py` is the strict checker.

## Matching ingredients (the part that matters most)

Layers, in order. `resolve()` in `app/server.py`.

1. Exact id.
2. Alias: any `name` or `aka` in ingredients.json, so brands map to generics (Baileys -> irish cream).
3. Spelling: `fold()` strips accents and punctuation, makes words singular, and treats whisky/whiskey, liquor/liqueur as the same.
4. Partial: all the typed words appear in exactly one shortest ingredient ("angostura" -> angostura bitters, "rye" -> rye whiskey). Ambiguous words ("rum") do not match.
5. Close: difflib at 0.8. Only used when typing into the Bar, and only as a "Did you mean...?" question. It never changes data on its own.
6. Otherwise it is a new item, added as typed.

Then, when ranking: `same` substitutes count as have; `good` and `ok` are swaps; a missing syrup that can be made from the bar counts as a swap ("make"); a whole citrus fruit in the bar counts as its juice. Water and ice are assumed. Garnish-type ingredients and anything noted optional never block a drink.

Lesson: an early version stripped plurals with one regex (`e?s$`) and turned "limes" into "lim". Per-word rules with a few exceptions work better.

## Ranking

Tier 0 can make now, 1 with a swap, 2 one thing to buy, 3 the rest; then fewest missing, fewest swaps, name. All cards are sent once and filtered in the browser, so search and filters are instant.

## Numbers (all labeled as estimates in the UI)

- 1 oz is treated as 30 ml in recipes (bar convention). The converter on Measure uses 29.57.
- Dilution by method: stir 22%, shake 25%, build 12%, swizzle 30%, blend 40%, layer 0.
- Batch mode adds dilution water only for stirred, shaken and thrown drinks, and keeps fizzy things and egg out of the jug.
- ABV: `abv` from ingredients.json if present, else a table of well-known bottles, else a default by type.
- Party list: 750 ml bottles; 1 oz juice per lime, 1.5 per lemon, 2.5 per orange, 6 per grapefruit; ice from method and serving ice, in 5 lb bags.
- Syrup helper: 1:1 has about 0.615 g sugar per ml, 2:1 about 0.887, so rich syrup is used at about two thirds.

## Illustrations

- `app/web/glass.js` draws each drink as inline SVG: 15 glass shapes, liquid in the drink's color with a gradient, ice (cubes, large cube, crushed or pebble), foam or cream, bubbles, straw, steam, and up to two garnishes parsed from the garnish text.
- Inline SVG (not `<img>`) so strokes follow the theme through CSS variables. The tinted background uses `color-mix()` on the container.
- Short glasses are scaled up so a rocks glass fills the card as well as a collins does.
- Copper mugs, julep cups and tiki mugs are opaque, so the drink shows only at the opening.

## Testing

- `tools/e2e_test.py` starts a scratch server and drives Chrome: bar add, typo question, undo, use-by warning, swaps, units, scaling, batch, step mode, party list, ticks, bought, syrups, add a drink, calculators, backup and restore, every page on desktop and phone, console errors.
- `tools/screenshots.py --all` shoots every page at 1440x900 and 390x844 in light and dark. Each batch was read by eye and fixed.
- Found that way: a filter row wider than a phone; a fraction parser that read "3/4 oz" as 3; a sticky list that hid its own end; duplicated garnish text.

## Bowl-sized recipes

- Punches, sangria and mulled drinks are written for a bowl, not a glass. The schema has no "serves", so the loader reads it from the description ("Serves about 12"), or guesses from the volume (over 450 ml, one serving per 150 ml).
- For those drinks the page offers half, one or double batch instead of 1/2/4/8; strength is per serving; the party list divides by the servings.

## The real dataset

- Integrated from the data agent's folder with `tools/import_data.py`: 252 drinks, 210 ingredients, 189 substitutes, 25 syrups. It passed the strict checker with no errors.
- Photos: 87 drinks have a photo from Wikimedia Commons, each credited in `app/data-seed/ATTRIBUTION.md` (shown in the app under About, Photo credits). The other 165 are drawn. The import tool refuses photos without a credits file.
- The photos arrived after the JSON, so the app was first built and tested against a 16-drink sample (`tools/make_sample.py`), then the JSON-only library, then the full one.

## Lessons from the CSS port

- Filtering the parent app's stylesheet by selector prefix removed more than intended (`.cal` also matched `.callout`, `.mbt` matched `.mbtns`, `.step` matched `.steps`). Screenshots caught it. Filter on exact selectors next time.

## Not done / ideas

- No amounts for bottles in the bar (it is have or not have).
- Ask has no web search.
- No translations.
