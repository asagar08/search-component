# Colour Search (Asian Paints–style)

Self-hosted replacement for the Unbxd search overlay, backed by your
`apclourcatalogue.json` shade catalogue (2,200 shades, 11 families).

## Files
| File | Role |
|------|------|
| `index.html` | Semantic shell: page trigger + `role="dialog"` overlay |
| `styles.css` | Scoped styles (`.ap-*` prefix, no global bleed) |
| `search.js`  | jQuery engine: load → index → score → render + keyboard/mouse |
| `apclourcatalogue.json` | Minified catalogue (same keys as your source) |

## Run
Must be served over HTTP so the JSON can be fetched (opening `file://`
blocks `$.getJSON`):

```bash
cd ap-search
python3 -m http.server 8080
# open http://localhost:8080
```

## How it maps to the reference
- **Empty state (screenshot 1):** Trending Queries, Suggestions, Quick links on
  the left; curated **Best Results** on the right (Colour-of-the-year →
  Recommended → most popular).
- **Typed state (screenshot 2):** left **Colours** list is derived live from the
  matched set (families + dominant temperature/tonality, query term bolded);
  right **Best Results** are the top-scoring swatches with **See all results**.

## What is data-driven vs scaffold
Your JSON contains **only shades**, so the searchable, dynamic parts (Colours
suggestions + Best Results) run entirely off your keys:
`entityName`, `shadeFamily`, `entityCode`, `shadeHexCode`, `pageUrl`,
`featureTag`, `popularity`, and `filterTitle` (`color temperature`,
`tonality`, `room`). The Textures / Wallpaper / Blogs / Quick-link items are
static nav to match the look — wire them to real endpoints when you have them.

## Tuning (top of `search.js`)
```js
CONFIG.perCategory  // swatches before "See all"  (default 6)
CONFIG.suggestMax   // left-column colour suggestions (default 6)
CONFIG.debounceMs   // input debounce (default 250)
CONFIG.searchAllUrl // "See all results" target
K = { ... }         // JSON key map — edit here if your keys change
```

## Behaviour
- 250 ms debounce; AND-token matching across name/family/code/facets.
- ↑/↓ move through results + suggestions, **Enter** opens the highlighted item
  (or the full search page), **Esc** or outside-click closes.
- Empty query and no-match states are handled explicitly.
- Recent searches persist via `localStorage` (guarded for private mode).
- Responsive to mobile; visible focus ring; `prefers-reduced-motion` respected.
