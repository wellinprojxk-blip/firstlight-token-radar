# FIRSTLIGHT — Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/wellinprojxk-blip/firstlight-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/wellinprojxk-blip/firstlight-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A static web dashboard that reads the sealed DefiLlama snapshot, finds the
protocols that record no token, and ranks them by **implied launch value**:
what the protocol would be worth if it launched a token, times the odds it
ever does. 758 protocols accounted for; 198 ranked; 40/40 watchlist covered.

## The model

Implied value = **value if it launches** × **token odds**. Both terms are
fitted from the snapshot — no hardcoded names, no invented points programme.

- **Value:** Huber regression of log10(market cap) on 94 priced peers.
  Features: size (log10 TVL − 8), no-token age, chain count, and an
  age-known flag (23 of 94 peers carry no listing date — the model is told
  when age is imputed, not measured), plus shrink-20 category offsets.
  Out-of-fold miss **×3.36**, RMSE 0.909, 59% within ×4, walk-forward miss
  ×3.22. Residual bands: P25–P75 covers 49%, P10–P90 covers 79%.
- **Token odds:** logistic regression on 518 rows (327 record a token).
  Features: no-token age, size, 7-day growth, category rate, family flag.
  Out-of-fold **AUC 0.833, Brier 0.159**; walk-forward AUC 0.767, Brier 0.198.
- **Evidence courts:** every term was kept only after out-of-fold +
  walk-forward tests, and the rejected ones are printed too — the quadratic
  size curve cut the median miss but failed walk-forward, so it stays out;
  the slug-length placebo changed nothing, so it stays out.
- **Rank ranges:** 100 seeded bootstrap refits; each row shows its P10–P90
  rank range, not just its rank.

## Farm plans

Every ranked row carries a farm verdict at a $7,500 position: the modelled
drop (7.5% of implied value, pro-rata by position/TVL), 17 transactions at
the cheapest chain's fee, 2.75 hands-on hours over 12 weeks, and 4% annual
carry. **Farm now** (38 rows) clears $50/hour with net above carry;
**Marginal** (141), **WAIT** (5 — TVL fell ≥20% in 7 days, wait a week),
**Skip** (14). The detail view adds deposit-tier verdicts ($1k/$3k/$7.5k/$15k),
a drop-share × position sensitivity table, concrete 6–8 step plans, and
what-if sliders that re-run the verdict live. A weekly route lists the top 5
Farm-now rows by net/hour.

## The dashboard

`dashboard/` is a static page (no network): sortable/filterable board with
the top 10 on the cover, a detail view per protocol (figure breakdown,
nearest priced peers, size-curve scatter, farm card, steps), a compare-three
view, the full 758-protocol ledger, the 94 priced peers, and the model &
validation tab. The page refits both models in the browser from the rows it
carries and prints an integrity line — 198/198 rows recompute to <1%, total
$1,027,079,711, checksum `170fab63`.

## Build the entry

```sh
node main.ts --input <snapshot dir> --output <output dir>
```

This reads `snapshot.json`, writes `board.json`, the dashboard data and
`dossier.json` (built with `buildDossier` from `vendor/makefun-board.ts`,
which is left untouched). Two runs write byte-identical files.

## Repository

```
main.ts               builds /output: board.json, dashboard/, screenshots/, dossier.json
dashboard/
  index.html          the page shell
  app.css             paper / ink / amber / teal
  app.js              board, filters, detail, compare, browser refit
  model.js            classification, features, Huber + logistic fits, validation
  farm.js             farm economics, tiers, sensitivity, steps
  00-evidence.md      the whole evidence story, generated per build
screenshots/         1-board.jpg, 2-detail.jpg, 3-filtered.jpg (1440x900)
vendor/
  makefun-board.ts    the kit's dossier library, untouched
```

A protocol here records no token in that snapshot; that is not proof it has
none. Estimates are not financial advice; no distribution is promised. The
modelled drop is an assumption, labelled wherever it is used.

---

MIT licensed.
