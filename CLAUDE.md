# Working on this repository

This repo is a personal academic website (Jekyll, GitHub Pages). The rules below
apply to its conference calendar, published at `/conferences/`: a list of
submission deadlines for conferences in macroeconomics, monetary economics and
expectations research.

## The one rule

**Never write a date you have not read on the organiser's own page.**

A fabricated deadline is worse than a missing one: it looks exactly as credible
as a real one, and the whole point of the page is that its dates can be trusted.
If you cannot confirm a date from the organiser, leave the entry as `est` with
its estimated date and say in the `note` what is unconfirmed. "I could not find
it" is a correct and useful answer.

Conference aggregator sites (FAEConf, EConfePedia, WikiCFP, ResearchCal and the
like) are often stale or wrong. Use them only to discover that a call exists,
then confirm the date on the organiser's own domain before writing it down.

## What to edit

| File | Edit it? |
|---|---|
| `_data/conferences.json` | Yes. This is the only content file. |
| `_pages/conferences.html`, `assets/js/conferences.js`, `assets/css/conferences.css` | Only for layout or behaviour changes, never for content. |
| `scripts/conferences-link-state.json` | No. The GitHub Action owns this file. |
| `scripts/check-conferences.mjs` | Only if changing what the checker does. |

## The monthly update

Work in this order. Do not skip step 1 — it tells you which handful of
entries actually need attention, so you are not re-checking all of them.

1. **Run the checker:**
   ```bash
   node scripts/check-conferences.mjs
   ```
   It validates the JSON, flags entries whose dates have gone stale, and reports
   which organiser pages changed since the last run, quoting the text around the
   word "deadline".

2. **Research only what it flagged**, plus anything in "Coming up". For each one,
   open the organiser's page and find the published deadline.

3. **Apply the edits** to `_data/conferences.json`:
   - A call that is now published: change `"status": "est"` to `"open"`, replace
     `expected` and `expectedLabel` with a real `deadline`, and rewrite the note
     so it states the published terms rather than last year's guess.
   - A deadline that has passed: change `"status"` to `"missed"` and rewrite the
     note to say when the next cycle opens.
   - A conference that has already taken place: delete the entry. A closed
     deadline still earns its place while the event itself is ahead, because
     someone can attend without presenting; once the event is over it is dead
     weight. Before deleting, check that the next edition is in the file as
     `est` and that its note carries the timing (for example, "the 2026 deadline
     was in early September"), so nothing is lost. Skip this and the "Closed for
     this cycle" band grows without limit and buries the entries that still
     matter.
   - A new venue: add an entry with every required field.
   - An edition that has rolled over: update `dates`, `place`, `subtitle` and the
     organisers named in the note.

4. **Update `meta.updated`** to today's date, in `YYYY-MM-DD`. The footer shows it.

5. **Re-run the checker** to confirm the JSON still validates.

6. **Commit**, and put the source URL for each changed date in the commit body so
   the claim can be traced later.

## Entry format

```json
{
  "name": "Society for Economic Dynamics",
  "shortName": "SED Lisbon",
  "subtitle": "SED Annual Meeting",
  "region": "Europe",
  "fit": "macro",
  "topTier": true,
  "place": "Católica-Lisbon SBE, Lisbon, Portugal",
  "dates": "Jul 1–3, 2027",
  "status": "open",
  "deadline": "2027-02-15",
  "note": "…",
  "url": "https://economicdynamics.org/"
}
```

- `status` — `open` (call published, deadline ahead), `est` (call not out; the
  date is inferred from the previous edition), `missed` (window passed).
- `deadline` — `YYYY-MM-DD`. Required for `open` and `missed`.
- `expected` — `YYYY-MM-DD`. Required for `est`. Rendered as an approximation.
- `expectedLabel` — optional, e.g. `"~Feb"`, `"~Jun–Aug"`.
- `region` — one of `US`, `Europe`, `Brazil`, `Chile`, `LatAm`. Tag an
  entry with the most specific one that applies. The chips do not map one to one:
  `LatAm` is a roll-up defined by `REGION_ROLLUP` in `assets/js/conferences.js` and lists
  everything tagged `LatAm`, `Brazil` or `Chile`, while `Brazil` also keeps a chip
  of its own and `Chile` has none. A new region value gets no chip and no roll-up
  until both `REGIONS` and `REGION_ROLLUP` are edited, so a Mexican or Argentine
  venue should be tagged `LatAm` unless you also add it to the roll-up.
- `fit` — `expectations` (expectations is a named focus of the venue), `macro` (a macro
  field meeting), `general` (all-fields meeting with macro sessions).
- `topTier` — optional `true`.
- `note` — free text. A little HTML is allowed; `<span class='dl'>…</span>`
  emphasises a phrase. Keep it to concrete, checkable facts: deadline terms,
  whether full papers are required, membership rules, funding, who chairs it.

Countdowns, pills and band placement are computed in the browser from today's
date, so never hard-code "X days left" or a status that duplicates the date.

## Writing style for notes

This page is public and impersonal. Write in the third person about the venue,
not to a reader about their own work.

- No second person: not "your paper", "worth your time", "your best shot".
- No personal details: no home institution, no city of residence, no mention of
  who maintains the page.
- No strategy advice aimed at one person's career.
- Facts a submitter needs, stated plainly, with British spelling to match the
  rest of the file.

## Do not

- Do not auto-merge or push to `master` without the dates having been confirmed.
- Do not edit `conferences-link-state.json`; a hand edit there causes false "page changed"
  reports on the next Action run.
- Do not add a `pull_request_target` trigger to any workflow. The repo is public,
  and that trigger would expose repository secrets to forks.
