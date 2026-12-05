# Data format

The drink library is four JSON files, an `images/` folder and `ATTRIBUTION.md`. It ships in `app/data-seed/`.

Check and install a folder of your own with:

```bash
python3 tools/import_data.py my-data --check        # only check
python3 tools/import_data.py my-data --data ./data  # install into a running copy
```

## cocktails.json

An array of drinks.

| Field | Notes |
|---|---|
| `id`, `name`, `aka` | `id` is lowercase words joined by hyphens |
| `family` | sour, stirred, highball, fizz, collins, julep, tiki, flip, punch, hot, frozen, shot, low-abv, mocktail, other |
| `base` | Main spirits, as ingredient ids |
| `glass` | coupe, martini, rocks, double-rocks, highball, collins, nick-and-nora, copper-mug, hurricane, tiki, wine, flute, mug, julep-cup, shot |
| `method` | shake, stir, build, blend, swizzle, throw, muddle-shake, layer |
| `ice` | none, cubes, large cube, crushed, pebble |
| `ingredients` | `{item, amount, unit, note}`. Units: oz, ml, dash, barspoon, tsp, tbsp, drop, piece, leaf, sprig, slice, wedge, top, splash, cup, scoop |
| `garnish`, `steps`, `description`, `tags`, `sources` | Text |
| `strength` | light, medium, strong, none |
| `color` | `#RRGGBB`, used to draw the drink when there is no photo |
| `image` | Optional, `images/<file>`; must be credited in ATTRIBUTION.md |

## ingredients.json

An object keyed by ingredient id: `name`, `type`, `category`, `where` (bar, fridge, freezer, pantry), `shelf_days` (after opening, or null), `aka` (other names and brands), `homemade` (a syrup id, or null) and optionally `abv`.

## substitutes.json

An array of `{need, use, quality, note}`. Quality is same, good or ok.

## syrups.json

An array of `{id, name, makes, keeps_days, ingredients, steps}`.

## Photos

Only photos with a license that allows reuse, each credited in `ATTRIBUTION.md` with file, drink, author, license and source. Drinks without a photo are drawn by the app.
