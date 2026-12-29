# Conference calendar

- `_data/conferences.json`: all the content. This is the only file to edit.
- `_pages/conferences.html`, `assets/js/conferences.js`, `assets/css/conferences.css`: the page.
- `scripts/check-conferences.mjs`: the checker, run on the 1st and 16th by `.github/workflows/check-conferences.yml`.
- `scripts/conferences-link-state.json`: page fingerprints, written by the workflow.

| Field | What it does |
|---|---|
| `status` | `open` (call published, deadline ahead), `est` (call not out, date is a guess from last year), `missed` (window passed) |
| `deadline` | `YYYY-MM-DD`. Required for `open` and `missed` |
| `expected` | `YYYY-MM-DD`. Required for `est`. Shown as an approximation, never as a fact |
| `expectedLabel` | Optional, e.g. `"~Feb"` or `"~Jun–Aug"`. Defaults to `~` plus the month |
| `region` | `US`, `Europe`, `Brazil`, `Chile`, `LatAm`. The `LatAm` chip also lists everything tagged `Brazil` or `Chile`; `Chile` has no chip of its own. The roll-up is `REGION_ROLLUP` in `assets/js/conferences.js` |
| `fit` | `expectations`, `macro` or `general` |
| `topTier` | Optional `true` |
| `shortName` | Optional, used in the "next deadline" tile when the full name is long |
| `note` | Free text. A little HTML is allowed; `<span class='dl'>…</span>` emphasises a phrase |

Countdowns and closed deadlines update in the browser. New calls and changed
deadlines do not: the checker opens a GitHub issue when something needs a look,
and the edit to `conferences.json` is manual.

GitHub disables scheduled workflows after 60 days without commits. Re-enable
them in the Actions tab.
