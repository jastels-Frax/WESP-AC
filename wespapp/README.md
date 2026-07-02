# WESP-AC v3.4 (Nontidal) — Field App

A mobile-friendly port of the WESP-AC v3.4 nontidal single-site calculator,
built to replace the Excel workbook for field use. Vanilla HTML/CSS/JS +
IndexedDB, same stack as the other Fraxinus field PWAs. No build step —
just serve the folder (GitHub Pages, or `python3 -m http.server`).

## What's here

- `index.html` / `style.css` / `app.js` — the app shell, form rendering, results view
- `engine.js` — the calculation engine
- `data/*.json` — extracted directly from the source workbook:
  - `form_OF.json`, `form_F.json`, `form_S.json` — every question, choice, and
    instruction from the Office, Field, and Stressor forms
  - `formulas.json` — all 9,432 formulas from the 26 function-calculation
    sheets and the Scores sheet, mechanically translated from Excel syntax
    to JS (not reimplemented by hand)
  - `raw.json` — every literal value in the workbook: indicator weights,
    the provincial calibration thresholds (Fmin/Fmax/percentile cutoffs)
    behind the Lower/Moderate/Higher ratings, and default input states
  - `names.json` / `global_names.json` — the workbook's internal named-cell
    map, needed to resolve formula cross-references correctly

`engine.js` evaluates the same formula graph as the spreadsheet — lazily,
cell by cell, with memoization — rather than reimplementing the scoring
logic from scratch. This was a deliberate choice so that none of the
underlying research/weighting is at risk of being "reinterpreted" during
the port.

## What's validated

- Every formula in the workbook compiled successfully (0 failures across
  9,432 cells).
- Cross-checked the compiled engine against the actual Excel file
  (via LibreOffice recalculation) using randomized and fully-populated
  test inputs, comparing all 22 individual function scores, all 5 grouped
  scores, and the full Nova Scotia WSS (Wetland of Special Significance)
  determination logic.
- Found and fixed two real translation bugs in the process (an
  absolute-reference `$` handling issue, and an Excel-only "omitted
  argument" syntax quirk with no direct JS equivalent).
- The browser build (`engine.js` as loaded by the app) was separately
  checked against the same validated results to confirm the port from
  Node introduced no drift.

## Known limitation

Four functions (Carbon Capture, Organic Nutrient Export, Aquatic Primary
Productivity, Keystone Mammal Habitat) can hit `#VALUE!` in the *original
spreadsheet itself* when given self-contradictory inputs (e.g. two
mutually-exclusive answers both marked). This isn't a porting error — the
underlying Excel formulas do arithmetic on a blank-text result without
guarding against it in that specific case. It won't come up in normal use
because the app's form controls (single answer per group, once refined to
true radio/percentage inputs) prevent the contradictory states that
trigger it. Worth knowing about if a result ever comes back blank
unexpectedly.

## What's NOT yet wired in

- Species reference lists (`Plants_Rare`, `Plants_Invasive`, `Plants_Calcar`,
  `Plants_WIS`, `Wildlife_Rare`) — these aren't linked into any formula in
  the original workbook either (they're lookup tables for the assessor to
  manually cross-reference), so they're a good candidate for a searchable
  reference screen rather than a form input.
- PDF/report export.
- Some Office/Field question groups render as plain numeric inputs rather
  than true radio buttons or percentage sliders — functionally correct
  (matches what you'd type into the Excel `Data` column) but worth
  upgrading for a few groups where wrong combinations are easy to fat-finger
  (e.g. F1 vegetation type, F3 canopy percentages).
- `CovPg` (site metadata) and `Stats` sheets were excluded from the
  calculation bundle because nothing in the workbook's formulas actually
  reads them — they're pure Excel-side display/reporting, not part of the
  scoring math.
