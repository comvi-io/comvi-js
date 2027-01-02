# Size budgets — the rule and how to re-baseline

Companion to `scripts/size-budgets.json`, enforced by `scripts/size-check.mjs` (`pnpm size`, run in
the CI `build` job after `pnpm build`). The JSON holds numbers and one-line notes; this file holds
the rule behind them.

## What the gate measures

Every row in `scripts/size-budgets.json` bundles one fixture from `scripts/size-fixtures/` with esbuild — `bundle`,
`minify`, `format: esm`, `platform: browser`, `target: es2020`, `__DEV__=false`,
`process.env.NODE_ENV="production"` — and gzips the result at level 9. The reported figure is
**min+gz bytes**.

Fixture imports resolve through each package's **published `exports` map** under the production
conditions `["production", "import", "module", "browser"]` — never through `dist/` paths and never
through the legacy `module`/`main` fields. A row therefore fails when the exports/conditions matrix
breaks for real consumers, not only when bytes grow. `assertPublishedFile` additionally rejects an
exports target that falls outside the package's `files` allowlist.

Framework peer deps (`react`, `vue`, `solid-js`, `svelte`, `next`, `nuxt`) are marked `external` per
fixture, so a framework row measures **the comvi graph only**.

Imported constants that a production bundler folds are folded before esbuild sees the module
(`productionFolds` and `foldImports` in `size-check.mjs`, since 2026-12-07): `esm-env`'s `BROWSER`,
`DEV` and `NODE` take the values its exports map gives under the row's conditions (`true`, `false`,
`false` for a browser row), and on a browser row Solid's `isServer` is `false`, the value of the
browser build of `solid-js/web` (which the rows leave external). Rollup 4 and Rolldown propagate
such a constant across modules and drop the branch it guards; esbuild inlines the value but keeps the
branch and its text, so without the fold the Svelte rows counted the development messages behind
`DEV && !BROWSER` and the Solid rows the server render behind `isServer`. The Svelte and Solid
browser rows carry that text in `absentText`, so it cannot return unseen.

A row may carry its own `define`, merged over the run's. The two Nuxt runtime rows
(`fw-nuxt-client-default`, `fw-nuxt-full-composite`) set `import.meta.server` to `false` and
`import.meta.client` to `true` and `import.meta.dev` to `false`, as Nuxt's production client build
does, so server-only and dev-only branches of the runtime are not counted against a client bundle
they never ship in. Both rows were re-baselined on 2026-10-03 when these flags came in. With the
same flags, `fw-nuxt-full-composite` measured 12491 B on the base branch (9219ef84), so of the rise
to the 12638 B recorded now from the 09-12 baseline of 12099 B, 392 B is base drift and 147 B is the
SSR fallback-chain loader that the fixture's server `loadMessages` import pulls in (chain
loading, in-flight dedupe and the per-request failed set the contract requires);
`fw-nuxt-client-default` measured 8330 B on the base and 8302 B after. A server utility a fixture
imports directly is still counted. The `comvi.head` util (`runtime/utils/html-attrs.ts`, which
writes `<html lang dir>`) then added 174 B to the floor and 183 B to the ceiling: they now measure
8483 B (235 B under the 8718 B budget) and 12829 B (441 B under 13270 B).

`fw-next-server-default-loader` was re-baselined on 2026-10-04 for the `withComvi` setup, from the
09-12 baseline of 7372 B to 7816 B. Of the rise, 208 B is base drift: the base branch (85a85d47)
already measured 7580 B. The rest is this lot: 117 B for the cell-then-alias lookup, the
`@comvi/next/config` stub import and the longer not-configured error, 1 B for the server provider
(tree-shaken from this fixture), and 118 B for the error's test-runner and `serverExternalPackages`
clause. The provider itself is measured by `fw-next-server-provider`.

`fw-next-middleware-edge` was added on 2026-10-04 with the shared `localeCookie` / `localeDetection`
vocabulary: `createMiddleware` from `@comvi/next/middleware`, the graph an app's `middleware.ts`
ships to the Edge runtime. It measured 1695 B on the base branch (e93168ca), 1902 B with the
vocabulary (the `query` source, the cookie attributes, `localeDetection: false`), 1911 B with the
`[@comvi/next]` prefix, and 1997 B once the options went through the ONE shared
`normalizeRoutingOptions` that `@comvi/nuxt` calls too; the budget is that last figure + 5 %.
For one commit `defineRouting` normalized the cookie as well, which cost the client rows ~100 B
for work only the middleware uses; it is declarative again, and `fw-next-root-composed` and
`fw-next-client-default` are back at 9807 B and 7450 B. `fw-nuxt-client-default` went from 8483 B on
the base to 8369 B, because the module resolves the options at build time.

`fw-next-root-composed`, `plugin-fetch-loader` and `platform-path-react` were re-baselined on
2026-10-04 for the core and fetch-loader release-review fixes, each to the measured figure + 5 %, the
headroom all three had at their previous baseline. Split per row, in bytes on the base branch
(8b680133) → after the lifecycle fixes (fallback copy, `addMessages` invalidation, single-flight and
transactional `init()`) → after the timed-out-plugin fix → after the loader dedup fix → after the
review follow-up that keeps a late cleanup below a newer `init()` attempt's rollback mark (88ba1a65,
the last ~+20 B): `fw-next-root-composed` 9810 → 9863 → 9943 → 9943 → 9962; `plugin-fetch-loader`
9501 → 9555 → 9633 → 9692 → 9711; `platform-path-react` 11168 → 11227 → 11306 → 11353 → 11375. The
budgets (10441, 10177, 11921) were set from the fourth step and stay. The bytes buy late-cleanup
capture for timed-out plugins in the plugin host and generation-aware request dedup in the loader.
Every other row fit its budget and kept it.

Every row is gated. There is no informational tier: a row that gates nothing does not earn its
measurement cost, and `size-check.mjs` throws on a row without a `gzipBudgetBytes`.

## The budget rule: measured + 5 %

> `gzipBudgetBytes = ceil(baseline.gzipBytes * 1.05)`

> **Owner-accepted growth (policy clarification, 2026-10-30).** When the owner accepts a size
> increase for functionality, the affected `ceilingBytes` (and the binding `increment.maxBytes`
> cap) is set to `ceil(measured × 1.02)`. Budgets keep the existing rule
> `min(ceiling, ceil(measured × 1.05))`. No byte golfing is done to fit under an older number, and
> ceilings are raised only by the owner, never by the executor.

Every row, no exceptions. `baseline` records the sweep the budget came from (`minBytes`,
`gzipBytes`, `measuredAt`) and is **evidence, not a gate**.

The margin is 5 % because a row's gzip figure moves by ~1 B per imported content-hashed chunk name
whenever a source edit changes those hash characters, while the minified payload does not change at
all. The core build is deterministic, so such a swing is neither flakiness nor weight — 5 % absorbs
it, and only real regressions fire the gate.

`fw-svelte-full-composite` was re-baselined on 2026-10-04 (merged feat @ fc046c3a) from the 09-12
baseline of 11716 B to 12320 B. The row had 11 B of headroom left after the day's lots (strict
step r Svelte init gate +21 B, R3-B-2) and lot H2 then added 29 B of core that every full
composite carries: a shared promise published into the init slot BEFORE `_init()` runs (~17 B,
the fix for re-entrant `init()` from a synchronous listener) and two destroy guards that end a
mid-init teardown quietly (~10 B). Slimming inside the lot saved 12 B; the reviewer confirmed the
rest is the fix itself (folding the `started` flag into an existing field fails because `destroy()`
resets those fields before the late rejection arrives). `core-base` stays within its budget
(5364 B of 5534 B). Lot H1 (commit-safe React/Next handover) is expected to touch this row again.

`fw-react-default`, `fw-react-full-composite`, `fw-next-client-default`, `fw-nuxt-i18n` and
`plugin-fetch-loader-api` were re-baselined on 2026-10-05 (merged feat @ ec7b713e, lot H1) to
7369, 12262, 7766, 8415 and 11711 B. H1 removed the
last render-phase writes from the React and Next providers (an abandoned Suspense/transition render
could leave a stale `targetLocale` handover or publish a never-committed catalog to the shared
instance). The bytes are the feature, measured module by module: core overlay read view
`withMessages` with key-level fallthrough +43 B on every row that carries core (that alone is the
nuxt-i18n and fetch-loader-api overflow, 10–15 B over rows that had 21–44 B of headroom left after
H2); React `messages` prop + overlay view +105 B, publish-at-commit layout effect +114 B, derived
handover state +13 B, `useI18n` reading through the view +10 B; the Next provider itself shrank by
42 B. The Fable reviewer confirmed no byte sink remains that does not change behaviour (the one
lever, moving catalog normalisation into core, would push bytes onto Vue/Solid/Svelte rows with
2–31 B of headroom).

`core-full-composite`, `core-base-icu`, `fw-solid-full-composite`, `fw-svelte-default`,
`fw-vue-full-composite`, `fw-nuxt-full-composite` and `fw-next-server-provider` were re-baselined on
2026-10-05 (merged feat @ a40ad6fb) to 9389, 6502, 11723, 7067, 12390, 13276 and 2026 B. Six
of the seven rows carry only core's growth from lot H1b on rows that had 2–35 B of headroom left:
`withMessages()` returning three bound read methods instead of the prototype receiver (+24…30 B),
the `localeRevision` counter and the synchronous `setLocale()` on a full cache hit, which removed
the binding-side `ssrLocale` workarounds (+42…73 B on rows with the loader; `core-base` stays within
budget at 5446 B of 5534). Vue adds 45 B for the locale ref that mirrors the
instance after a failed or superseded switch. `fw-next-server-provider` grew 113 B from 1913 B: the
`x-comvi-locale` header is now checked against `routing.locales` (or a BCP-47 shape without a
routing config), with the routing registered on the manual setup path too, and the no-loader
warning names the remedy in full.

## How to re-baseline

A baseline belongs to its row, not to the file. `baseline.measuredAt` dates the sweep that row's
figures came from, and rows in the file may carry different dates: a new row is baselined from the
sweep that introduces it, a row whose graph changed is re-baselined from the sweep of that change,
and every other row keeps its dated baseline until its own re-baseline. That is how the editor
loader (only the rows that compose `devtools()`), the Next discovery change (one row) and the two
`devtools()` rows of 2026-10-12 were recorded; the `#` change re-baselined every row because the
earlier baselines had all drifted. What is never mixed is one row's own figures, or one stated
difference: `minBytes` and `gzipBytes` of a row come from the same run, and a delta between two
rows is quoted from one sweep (or says which recorded baselines it subtracts).

1. Build the dists the gate reads: `pnpm build`.
2. Run **one** `node scripts/size-check.mjs`. Every figure this change writes comes from that
   single run.
3. For each row you re-baseline, set `baseline.{minBytes,gzipBytes}` to that run's numbers,
   `baseline.measuredAt` to the date, and `gzipBudgetBytes` to `ceil(gzipBytes * 1.05)`. Leave the
   rows this change does not move as they are.
4. Re-run `node scripts/size-check.mjs` and confirm every row is green.
5. Say in the commit/handoff **which** rows were re-baselined, from which sweep, and add a dated
   section below.

Re-baselining is not a way to pass a failing gate. A row that grew past +5 % is a finding: explain
the bytes first, then decide whether they ship.

## Row inventory

`core-compile`, `core-locale`, `core-negotiate`, `core-icu`, `core-icu-cdn`, `core-icu-devtools`,
`core-devtools`, `core-format`, `core-plugins` (the 0.8 core; the 0.7 `core-base*` rows are gone);
`react-icu-cdn`, `vue-icu-cdn`, `solid-icu-cdn` and `svelte-icu-cdn` (the main path on each binding,
each with the binding increment cap over `core-icu-cdn`);
per framework
`fw-{react,solid,svelte,vue}-{default,full-composite}`, `fw-svelte-format`; `fw-next-client-default`,
`fw-next-server-default-loader`, `fw-next-server-hooks`, `fw-next-plugin-node`, `fw-next-middleware-edge`, `fw-nuxt-client-default`,
`fw-nuxt-full-composite`, `fw-nuxt-i18n` (`platform-path-react` is replaced by `react-icu-cdn` in
lot 1c; the `plugin-fetch-loader` and `plugin-fetch-loader-api` rows left with the package in lot 2c,
the platform path is `core-icu-cdn`).

`fw-next-plugin-node` is no pair half and no browser row: it is Node tooling. `@comvi/next/plugin`
runs in Node from next.config and is never bundled into an app, so its row only catches a runtime
import creeping into the plugin. Since lot 6b its graph includes the typegen that
`withComvi({ types })` inlines, and its ceiling is the owner's (2026-11-10 lot 6b below).

Each framework pair is a floor (one specifier, base host) and a ceiling (every capability composed
through that same specifier). The pair is the measurement — adding or removing one half turns the
other from a delta into a bare number, so change them together.

`plugin-fetch-loader` and `plugin-fetch-loader-api` were a pair (the package root and its `/api`)
until lot 2c removed the package; their history stays in the dated sections below.

## 2026-10-11: `#` formatted for the locale

`icuCompiler` now renders a plural `#` through a cached `Intl.NumberFormat` for the message
locale (ICU semantics: `1,234 items` in `en`), with a per-locale probe that keeps the integers
below 1000 on the `String()` fast path. Against the 0.5.0 code on `main` the change adds about
130 B min+gz to every row whose graph includes `@comvi/core/icu` and nothing to the others:
`core-base-icu` 6510 → 6645 B, `fw-nuxt-i18n` 8525 → 8655 B, `fw-next-root-composed`
10155 → 10286 B, `platform-path-react` 11837 → 11953 B; `core-base` 5452 → 5451 B,
`fw-react-default` 7425 → 7424 B.

All rows were re-baselined on this date. Most of the recorded movement is not this change: the
previous baselines dated 2026-09-12 to 2026-10-05 sat 1–4 % below the code that shipped as 0.5.0
(see `scripts/size-compare/README.md`, "Where the Comvi figures come from"), and this re-baseline
folds that drift in. Only `platform-path-react` crossed its old budget (11921 B), by 32 B. Every
budget is now the new baseline + 5 %, rounded up, the rule `scripts/docs-snippets/run.test.mjs`
enforces for every row (`platform-path-react` 12551 B, `core-base-icu` 6978 B, `core-base` 5724 B).

## 2026-10-11: `createNextI18n` composes no discovery

`createNextI18n` no longer attaches devtools discovery (COM-140), so the `@comvi/core/devtools`
graph left the `fw-next-root-composed` fixture, which composes the loader and a scoped plugin and
no `devtools()`. Only that row was re-baselined: 10286 → 9909 B min+gz (28740 → 27569 B min),
budget 10801 → 10405 B (baseline + 5 %, rounded up). The other five Next rows did not move. No row
measures the Next root with `.use(devtools())`.

## 2026-10-11: the editor loader in `devtools()`

The devtools capability now installs the page-level editor loader the browser extension calls
(`contracts/chrome-extension-proxy.json`, `editorLoader`): the slot, the version check, the hourly
cache salt, one `<script>` with a 10 s timeout, and the four failure codes including the CSP
listener. It costs about 720 B min+gz (1,600 B minified) on every row whose graph composes
devtools, and no code on any other row. Measured on one machine against `develop` @ 05a55e35, per
row: `core-full-composite` 9608 → 10332 B (+724), `fw-react-full-composite` 12554 → 13273 (+719),
`fw-solid-full-composite` 11934 → 12652 (+718), `fw-svelte-full-composite` 12639 → 13354 (+715),
`fw-vue-full-composite` 12590 → 13323 (+733), `fw-nuxt-full-composite` 13517 → 14240 (+723),
`fw-nuxt-i18n` 8681 → 9421 (+740).

On the previous budgets those seven rows are 80–333 B over, so they were re-baselined to the figures
above; the rise is the loader (the previous baselines, recorded the same day, sit 23–32 B below the
`develop` figures above). The other sixteen rows keep their baselines and budgets, among them
`fw-next-root-composed`, which composes no devtools since the entry above. Their minified size is
unchanged to the byte; their gzip figure moved by −5…+2 B (`fw-svelte-default` 7075 → 7070,
`fw-next-root-composed` 9923 → 9925, `core-base` 5458 → 5458), because the core build shares one
terser name cache across chunks and an edit to the devtools chunk reassigns the mangled letters in
the others.

## 2026-10-12: rows for `devtools()` alone and in Next

Two rows were added so that what `.use(devtools())` costs is a gated figure, not a subtraction
between full composites. One sweep on `develop` @ e198fc9d measured both.

`core-base-devtools` is the `core-base` fixture plus `.use(devtools())`: 6672 B min+gz (17431 B
min), budget 7006 B. `core-base` measured 5458 B in that sweep, so discovery and the editor loader
together cost 1214 B (1221 B against `core-base`'s recorded 5451 B). About 720 B of it is the
editor loader (the section above); the rest is the discovery that shipped in 0.5.0.

`fw-next-root-devtools` is the `fw-next-root-composed` fixture plus `.use(devtools())`, so the
editor loader's weight is gated in Next as it is in the other bindings through their
full-composite rows: 11023 B min+gz (30390 B min), budget 11575 B. `fw-next-root-composed` measured
9925 B in that sweep, a difference of 1098 B.

Both budgets are baseline + 5 %, rounded up. No other row was re-baselined: the 23 existing rows
measured 0 to 35 B above their recorded baselines (core changes merged after each row's last
sweep), each at least 4.3 % under its budget.

## 2026-10-14: 22 rows re-baselined on the 0.6.0 release build

**Measure on the Node major CI runs.** The gzip figure comes from Node's bundled zlib, so it moves
with the Node version while the minified payload does not. The first sweep of this re-baseline ran
on Node 26.9.0 and read every row between 24 B lower and 9 B higher than Node 24.20.0 read it, with
the minified bytes identical to the byte on all 25 rows. CI's `build` job runs Node 24
(`.github/workflows/ci.yml`), so the figures below, and the three in
`.github/release-notes/0.6.0.md`, are the **Node 24** sweep. A baseline recorded from another major
is not wrong by much — the 5 % margin absorbs it — but it does not describe the gate that runs, and
it silently contradicts the release notes. Say which Node a sweep used.

22 of the 25 rows were re-baselined from **one** `node scripts/size-check.mjs` run on the 0.6.0
release commit (`a74da136`) under Node 24.20.0, after `pnpm build`. Every row was green on its
previous budget before the re-baseline and is green after it: this folds in the core work that
landed after the 2026-10-11 and 2026-10-12 sweeps, it does not rescue a failing gate.

The movement is core, and the three rows that carry no core graph say so: `fw-next-server-provider`
(2052 B), `fw-next-plugin-node` (939 B) and `fw-next-middleware-edge` (2045 B) measured their
recorded baselines exactly, to the byte, min and gzip alike, so they keep their 2026-10-11
baselines and dates. Every other row grew, and the minified growth spans +460…+671 B. It does not
fall into neat bands, so here is every cluster: **+460…+467 B** on the eight floor rows
(`core-base`, `fw-{react,solid,svelte,vue}-default`, `fw-next-client-default`,
`fw-next-server-default-loader`, `fw-nuxt-client-default`); **+523 B** on
`fw-next-root-composed`; **+561…+563 B** on `core-base-icu`, both fetch-loader rows and
`platform-path-react`; **+619 B** on `core-base-devtools`; **+665 B** on `fw-nuxt-i18n`; and
**+669…+671 B** on the six full composites and `fw-next-root-devtools`. `core-base-devtools` and
`fw-nuxt-i18n` each sit alone between the middle and the top, and this sweep does not say why:
composing `devtools()` does not predict one figure either, since the three devtools rows that are
not full composites measured +619, +665 and +670 B. One sweep gives totals, not per-feature
attribution. In gzip the whole span is +145…+259 B, between +1.6 % and +3.0 % of the row's own
recorded baseline. That is the 0.6.0 core work: the numeric template-cache partition key, the flat catalog kept by
reference, the function-parameter placeholder and its warning, the ICU nested-comma fix, plural
`-0`, and the `editorVersion` SemVer check that fails closed.

Anchors from this sweep, in bytes min+gz: `core-base` 5451 → 5608, `core-base-devtools`
6672 → 6872 (so `devtools()` costs 1264 B, still about 1.2 kB), `core-base-icu` 6645 → 6842,
`core-full-composite` 10332 → 10575, `fw-react-default` 7424 → 7605, `fw-nuxt-i18n` 9421 → 9647,
`platform-path-react` 11953 → 12157. Every budget is the row's new baseline + 5 %, rounded up. The
`core-base` and `core-base-devtools` table in `docs/design/editor-loader.md` was updated to this
sweep; the three figures in `.github/release-notes/0.6.0.md` already matched it and were not
touched.

## 2026-10-26: `fw-svelte-format` re-baselined for the formatters' locale-chain memo

COM-207 memoizes the locale list the formatters hand `Intl`, per frozen fallback chain and locale,
so a format call with a fallback chain allocates nothing. Measured with one
`node scripts/size-check.mjs` run under Node 24.22.1 after `pnpm build`, against the same run on
the base (`8d0db18d`): every row that imports a formatter grew by 88…106 B min+gz, the other core
rows by 12…23 B (the frozen chain on the instance). All of them fit their budgets except
`fw-svelte-format`, the one-formatter row, which went 558 → 761 B min and 362 → 462 B min+gz
against a 381 B budget: the memo is ~100 B on a ~360 B row. Without the memo the row stays in
budget, but the base measured the formatters 13–25 % slower than 0.7.0 with a fallback locale,
so the bytes ship. Only that row was re-baselined, to 462 B with a budget of 486 B; the rest keep
their baselines.

## 2026-10-27: the 0.8 core rebuild, lot 1a — design ceilings and MIGRATION_PENDING rows

Lot 1a replaced `@comvi/core` with the compile and locale foundation of the 0.8 core
(`.omc/plans/reference-i18n-design.md` rev 3, synthesis §4). Two rules come with it.

**Design ceilings.** A row may carry `ceilingBytes`, the ceiling the design sets for that graph
(R3-10). `gzipBudgetBytes` is then `min(ceilingBytes, ceil(baseline × 1.05))`, and the gate fails a
row whose budget exceeds its ceiling, so re-baselining cannot walk past the design. The 1a rows
derive their ceilings with the R3-10 method — measured prototype bytes plus the estimated deltas,
× 1.15, rounded up to 50 — applied to the part of the core that exists:

| Row               | Ceiling derivation                                                                                                    | Measured (Node 24) |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `core-compile`    | S7 compile slice 1,372 (scanner, ICU, offset, plain-`{x}` formatting, tags) + S1 cache 200 + review fixes 117 → 2,000 | 1,873              |
| `core-1a-surface` | the above + S7 canonicalize/parent/negotiate/dir 395 → 2,450                                                          | 2,383              |
| `core-locale`     | none of its own: R3-10 prices the locale code as marginal bytes inside core                                           | 577                |
| `core-negotiate`  | none of its own (as `core-locale`)                                                                                    | 468                |

**Where `core-compile` stands against the prototype.** S7 priced the compile slice at 1,372 B and
S1 the cache at ~200 B: 1,572 B. The first 1a build measured 1,756 B, 184 B over that price, which
was not attributed line by line. Candidates, not checked against the S7 sources: the ListFormat
branch for `string[]`, the DateTimeFormat branch keyed by time zone, the R4-7 output probe in front
of the integer fast path, the fail-soft syntax renderer and the first-wins rule for repeated
selectors. The 1a review fix pass then added 117 B, measured: 37 B for the production `useFormat()`
hint on `{x, number|date|time}` (the one message production ships, R3-8) and 80 B for own-property
parameter reads, ICU `Pattern_White_Space`, ICU's number syntax for `=N` and `offset:`, and the
invalid-Date guard. The ceilings above take those 117 B through the same × 1.15.

**What was left under R3-10.** `pnpm size` printed an informational line for each entry of
`designCeilings`: `core + ICU ≤ 3,250` against `core-1a-surface`, i.e. 867 B for the instance of
lot 1b. Lot 1b replaced both with the gated `core-icu` and `core-icu-cdn` rows (below).

The S7 compile slice was re-measured from the prototype sources
(`lot0/s7/src/{parse,icu,fmt,tags}.js`, every flag on except `F_ICUFMT`/`F_SKEL`): 1,372 B, against
2,668 B for core + ICU + tags. The four 0.7 core rows (`core-base`, `core-base-icu`,
`core-base-devtools`, `core-full-composite`) are gone with the 0.7 API (synthesis §4.3); lot 1b adds
the core + ICU (≤ 3,250) and core + ICU + `cdn()` (≤ 3,750) rows.

**MIGRATION_PENDING rows.** A row whose entry names a package listed in
`tooling/migration-pending.mjs` is printed as `skipped` with the reason and is not measured: that
package does not build against the new core yet. The row and its baseline stay, so the lot that
rebuilds the package removes its entry from the list and the row is gated again, against the
recorded 0.7 baseline until it is re-baselined.

## 2026-10-27: lot 1b — the instance rows, and the R3-10 ceilings it cannot meet

One `node scripts/size-check.mjs` sweep under Node v24.22.1 after `TURBO_FORCE=true pnpm build`.
New rows: `core-icu` (createI18n + `t()` with `{name}` + a plural), `core-icu-cdn` (+ `cdn()`),
`core-icu-devtools`, `core-devtools` (the subpath alone, ceiling 1,300), `core-format`,
`core-plugins`. `core-1a-surface` and the `designCeilings` list are gone (the graph they
stood in for is now gated). Re-baselined: `core-compile` 1,873 → 1,930 B (numeric-string
plural counts, `param` on `missing_param`, the per-message plural rules memo, the string fast
path in value formatting, the Intl locales list; its budget is the 2,000 ceiling),
`core-locale` 577 → 576 and `core-negotiate` 468 → 490 B (one process-level memo for
`canonicalize`, `parents` and likely subtags: the constructor went from 8.4 to 3.1 µs).

**`core-icu` and `core-icu-cdn` are red, by the rule.** Their budgets are the owner's R3-10
ceilings (3,250 and 3,750), which may not be raised; they measure 4,142 and 4,492 B. Lot 1b
reports blocked here. The accounting, measured on the lot-1b sources with the same esbuild
settings (cumulative, min+gz; the sources read ~15 B above the dist rows):

| Graph                                                                            | Bytes |      Δ | R3-10 price (S7 / S1 / S9)                                                                                             |
| -------------------------------------------------------------------------------- | ----: | -----: | ---------------------------------------------------------------------------------------------------------------------- |
| compile: scanner, ICU, value formatting, `compile`/`render`/`lookup`/`recordFor` | 1,944 |  1,944 | compile slice 1,372 + cache ~200 = 1,572 → **+372** (1a review fixes +117, unattributed 1a +184, 1b +57, gzip context) |
| + `inherit` (patch flattening)                                                   | 1,998 |    +54 | in the cache price above                                                                                               |
| + `canonicalize`, `parents`, `dir` (memoized)                                    | 2,278 |   +280 | canon + parent 153, dir 127 = 280                                                                                      |
| + state and slots (`mk`, `layer`, `find`, `put`), default reporter               | 2,551 |   +273 | snapshot +140                                                                                                          |
| + the instance (core-icu row)                                                    | 4,142 | +1,591 | S7 features ≈ 364 + loading ≈ 240 (design estimate)                                                                    |
| + `cdn()` (core-icu-cdn row)                                                     | 4,492 |   +350 | cdn-v1 +333 (S5)                                                                                                       |

Inside the instance, the cost of each feature, measured by removing it alone from the final
source (bytes saved): `has()` 50, the compiled-message fast path with params 50,
`invalid_locale` checks 49, plugins (setup, transactional rollback, teardowns) 46, partial
failure 39, aborting loads outside the new chain 37, the internal seam 26, `ready` 26,
`defaultParams`/`setDefaultParams` 25, per-call `{ ns, locale }` 25, per-locale fallback lists
22, `fallback_used` 17, `add()` aborting a pending load 13, negative-cache retry 13, missing-key
suppression while loading 11, `missing` 11, bounded chain memo 11 — ≈ 470 B together. A floor
instance with only `t()`, the parent chain, layered `add()` and publish measures **2,658 B**,
leaving 592 B under 3,250 for everything above plus loading, `setLocale`, `destroy` and the
state machine: no set of cuts that keeps the mandated features reaches the ceiling. The
rev-4 synthesis ceilings (3,600 / 4,050) would be missed by ~540 and ~440 B as well. The
owner decides: raise the R3-10 rows, drop features, or a new ceiling.

`core-devtools` measures 1,298 B (2 under its ceiling): the subpath alone, discovery plus the
editor loader. Added to `core-icu` it costs 1,099 B (`core-icu-devtools`), against the 1,264 B
`devtools()` cost of 0.6.0 (`core-base-devtools` − `core-base`).

### 2026-10-27: the lot-1b review fix pass

One sweep under Node v24.22.1 after `TURBO_FORCE=true pnpm build`. The fixes the two reviews
asked for cost bytes on the owner rows, which stay red against the unchanged R3-10 ceilings:
`core-icu` 4,142 → **4,304 B** (+162; ceiling 3,250, 1,054 over) and `core-icu-cdn` 4,492 →
**4,745 B** (+253; ceiling 3,750, 995 over), the last 10 B of each for the canonical tag kept on the
state so the `t()` fast path with params skips the chain lookup (0.057 → 0.045 µs, now below 0.7).
Measured on the sources by reverting one fix at a time (min+gz, `core-icu`; small fixes interact through gzip, so the parts do not sum exactly):

| Fix (review item)                                                                     | Bytes |
| ------------------------------------------------------------------------------------- | ----: |
| partial failure counts the target's own chain (`de-AT` → `de`)                        |   +21 |
| `fallbackLocale` copied at construction                                               |   +21 |
| `ready` memoized per set of flights, shared resolved promise                          |   +11 |
| `add()` publishes only when the store changed                                         |   +10 |
| reporter isolation (a throwing `onError`)                                             |   +10 |
| `add()` of the slot's own catalog is a no-op (`layer`)                                |    +7 |
| obsolete loads pruned when a switch completes                                         |    +5 |
| `defaultParams` per snapshot (copy, view, destroy guard)                              |    +4 |
| missing-key wait on every load of the namespace; deaf-loader abort                    |    +4 |
| re-ensure loop mid-switch, one publish per start (not separable: reverting adds code) |   n/a |
| `Core.o`, `now`/`formats` reach `/format` through it, the rest                        |   ≈ 0 |

`cdn()` itself grows by 91 B (350 → 441 over `core-icu`): the R3-12 `fallback` option, the race
of the whole request (body included) against the timeout and the caller's abort, and the
prototype-free copy of the fallback map. A module-level `Promise.resolve()` for `ready` is
annotated pure, so `core-compile` (the internal entry) does not carry it (1,931 B).

Re-baselined in the same sweep: `core-compile` 1,931, `core-locale` 578 (607), `core-icu-devtools`
5,398 (5,668; `devtools()` adds 1,094 B), `core-devtools` 1,296 (ceiling 1,300: the idempotence
guard and the SSR id were paid for by folding `exposeGlobal` into one `??`), `core-format` 4,842
(5,085: named formats and `formatRelativeTime(i18n, date, now?)` of design §3.3, and a per-chain
formatter memo for default options that took `formatNumber` from +26 % to ≈ +10 % against 0.7),
`core-plugins` 4,876 (5,120: `detect()` is a plugin again).

The verdict of the lot-1b section stands and is now 1,054 / 995 B wide: no cut that keeps the
mandated features reaches 3,250 / 3,750. The owner decides (raise R3-10, drop features, or a new
measured ceiling); lot 1b stays **blocked** on these two rows only.

### 2026-10-27: size pass on the lot-1b instance

Two independent byte hunts read the lot-1b graph against the 2,489 B prototype (S7 `icu`, all
flags except `F_ICUFMT`/`F_SKEL`). Every cut either hunt marked SAFE was re-measured here and
applied when it saved bytes, kept every test green and changed no behaviour. One sweep under Node
v24.22.1 after `TURBO_FORCE=true pnpm build`: `core-icu` 4,304 → **4,253 B** (−51) and
`core-icu-cdn` 4,745 → **4,670 B** (−75). Both rows stay red: 1,003 / 920 B over the unchanged
R3-10 ceilings. Re-baselined in that sweep: `core-compile` 1,913 (budget = ceiling 2,000),
`core-icu-devtools` 5,344 (5,612), `core-format` 4,789 (5,029), `core-plugins` 4,826 (5,068).
`core-locale`, `core-negotiate` and `core-devtools` did not move (±1 B gzip) and keep theirs.

Per commit, cumulative, measured on the sources with the gate's esbuild settings (the source
bundle reads 18–21 B above the dist row):

| Cut                                                                          | `core-icu` | `core-icu-cdn` |
| ---------------------------------------------------------------------------- | ---------: | -------------: |
| before (0ecc74ec)                                                            |      4,325 |          4,764 |
| optional chaining for the store, primary-record and env guards               |  4,306 −19 |      4,748 −16 |
| `t()` fast path lets `render()` take a static string                         |   4,299 −7 |       4,741 −7 |
| fallback-list test relies on the JSON copy never being null                  |   4,295 −4 |      4,731 −10 |
| partial failure as `every()` over the active namespaces                      |   4,287 −8 |       4,722 −9 |
| one shared `noop`; production `defaultOnError` is it                         |   4,286 −1 |       4,721 −1 |
| compile cache: `key ?? template`, `SYNTAX = {}`, `EMPTY = Object.freeze({})` |   4,277 −9 |       4,716 −5 |
| `missing_param` builds its `message` in development only                     |   4,276 −1 |       4,713 −3 |
| production syntax failures call `fail()` with no argument                    |   4,274 −2 |       4,711 −2 |
| the plural-ancestry flag is development-only                                 |   4,272 −2 |       4,708 −3 |
| `N(...from)` copies; one null-prototype copy helper (also in `cdn()`)        |   4,271 −1 |       4,703 −5 |
| `cdn()`: one identifier regex (`.`/`..` in a lookahead)                      |    4,271 0 |       4,700 −3 |
| `cdn()`: body read chained on `fetch()`, no async IIFE                       |    4,271 0 |       4,695 −5 |
| `cdn()`: no guard on the Loader contract's required `signal`                 |    4,271 0 |       4,691 −4 |
| **dist, the gate**                                                           |  **4,253** |      **4,670** |

Tried and not applied (they grew the rows or broke a rule): one `slot()` reader in state.ts
(+2 / +4 over plain optional chaining); token delimiters and Pattern_White_Space in one regex (+1
/ +3); `fail(__DEV__ ? m : undefined)` (+1 / +3 over the block form); the expression form
`__DEV__ ? fail(m) : fail()` (3 B smaller, fails `no-unused-expressions`); a development-only key
for tag parts (+1 / 0); `y(load(…))` in `get()` (one microtask fewer, fails a hardening test);
Terser preprocessing (+17 / +16). The `perf.mjs --compare-ref 0ecc74ec` run after the pass moved
no case by more than 5 % (`add()` over 10K −8 %, every `t()` case −2 %).

**What the gap to the prototype is.** The first hunt puts about 98 % of the ~1.8 kB on
behaviour the prototype did not have: rich-text tags (163 B measured), the catalog-identity
compile cache with layered patches and inheritance, syntax validation and fail-soft rendering,
locale validation and the memos, the loading state machine (negative cache, partial failure,
prune, re-ensure, abort settlement, `ready` memo, plugin transactions, reporter isolation), and
the full `cdn()` (fallback, whole-request timeout race, `next`, messages). The second hunt agrees
that the accidental share is small (the cuts above) but did not establish an irreducible floor
for the rest; the owner options below are what removing behaviour buys.

**Owner options**, each measured alone on a throwaway commit over the pass's tip (dist, bytes
saved `core-icu` / `core-icu-cdn`; tests failing out of 1,275). The `cdn()` rows and the three
stacks were re-measured over the fix-pass tip (36a1de93, base 4,260 / 4,682, 1,277 tests); the
other rows touch neither `cdn.ts` nor `missing_param` and carry over:

| Option                                                                        |   Saves | Tests | Trade-off                                          |
| ----------------------------------------------------------------------------- | ------: | ----: | -------------------------------------------------- |
| tags out of the base (contradicts R3-11)                                      | 163/163 |    29 | rich text becomes opt-in                           |
| no automatic Date and `string[]` formatting in `{x}`                          |   85/85 |    10 | callers preformat; `timeZone` dead in core         |
| no patch flattening / `inherit` (each `add()` recompiles its patch)           |   85/83 |     3 | `add()` O(patch) compile each time                 |
| no small-integer fast path + probe (every number through `Intl`)              |   54/57 |     0 | undoes the R4-7 perf path                          |
| no Date formatting alone                                                      |   54/55 |     8 |                                                    |
| no production `useFormat()` hint (contradicts R3-8)                           |   37/39 |     7 |                                                    |
| no per-message plural-rules memo                                              |   35/32 |     0 | one cache-key string per plural render             |
| no process-level locale memo                                                  |   34/35 |     0 | constructor 3.1 → ~8.4 µs                          |
| no `string[]` → ListFormat                                                    |   32/34 |     2 |                                                    |
| no `catalogs` option                                                          |   29/25 |     7 | namespaces only via `add()` / loader               |
| short production `setLocale` RangeError (message = the locale)                |    25/9 |     0 | development message unchanged                      |
| no SyntaxId layer in the compile cache                                        |   25/22 |     1 | "id is always 0" generality                        |
| no numeric-string plural counts (contradicts the 27.10 owner decision)        |   24/22 |    33 |                                                    |
| no `has({ fallback: false })`                                                 |   19/20 |     1 |                                                    |
| unbounded per-instance chain memo                                             |   18/21 |     0 | per-call `{ locale }` from user input grows memory |
| no `Object.freeze` on patch/flattened catalogs                                |     8/7 |     0 | a mutated view catalog could desync its record     |
| `structuredClone` for the `fallbackLocale` copy                               |     5/5 |     0 | 2022 browser floor for core                        |
| `cdn()`: no `fallback` (contradicts R3-12)                                    |    5/55 |     4 |                                                    |
| `cdn()`: timeout covers the response only, not the body                       |    0/35 |     1 | a body that never settles hangs the load           |
| `cdn()`: errors without URL / timeout text                                    |    0/22 |     7 | "HTTP 404" without the URL                         |
| `cdn()`: no `next` passthrough                                                |     0/8 |     1 | Next.js fetch cache options gone                   |
| `cdn()`: the three above together                                             |    0/66 |     8 |                                                    |
| `cdn()`: the three above plus no `fallback`                                   |   5/121 |    12 |                                                    |
| the perf/robustness six together (fast path, two memos, bound, freeze, clone) | 155/150 |     0 |                                                    |
| all feature/DX options except the three that contradict R3                    | 434/484 |    61 | 3,826 / 4,198: still 576 / 448 over                |
| everything above, R3-8/11/12 included                                         | 623/729 |   100 | 3,637 / 3,953: still 387 / 203 over                |

No combination reaches 3,250 / 3,750. The verdict of the lot-1b section stands at 1,010 / 932 B
after the fix pass below:
the owner decides between raising the R3-10 rows, dropping features from the list above, or a
new measured ceiling.

#### 2026-10-27: size-pass review fix pass

The review of the size pass found three cuts that changed behaviour, so they are undone. One
sweep under Node v24.22.1 after `TURBO_FORCE=true pnpm build`: `core-icu` 4,253 → **4,260 B**
(+7), `core-icu-cdn` 4,670 → **4,682 B** (+12), `core-compile` 1,913 → 1,920 B, and
`core-icu-devtools` 5,350, `core-format` 4,794, `core-plugins` 4,830. These are all inside the
budgets set in the size pass, so no row is re-baselined.

- `cdn()` reads the body in an async IIFE again. `fetch().then(async …)` takes more microtasks,
  so an abort two microtasks after a settled body rejected the load instead of returning the
  catalog.
- `cdn()` guards `signal` again. A direct call without one rejected with a `TypeError` and left
  the timeout armed.
- Production `missing_param` reports carry an own `message: undefined` key again, as at
  0ecc74ec, so a reporter that spreads the error over defaults sees the same object.

`tests/cdn/loader.test.ts` pins the first two, and the production report test is now
`toStrictEqual`. All three failed on 7b517b4a.

### 2026-10-27: R3-13 — owner sets the core ceilings

The size pass showed the R3-10 ceilings cannot be met with the features R3-8…R3-12 keep:
every option on the owner list stacked (including the ones contradicting R3-8/11/12) gives
3,637 / 3,953 B, still 387 / 203 B over. The owner kept every decision and took one cut,
the unused SyntaxId layer in the compile cache (`recordFor(catalog)` keyed by catalog alone).

| Row          | Before | After | New ceiling = ceil(after × 1.05) |
| ------------ | ------ | ----- | -------------------------------- |
| core-icu     | 4,260  | 4,237 | 4,449                            |
| core-icu-cdn | 4,682  | 4,661 | 4,895                            |
| core-compile | 1,920  | 1,904 | 2,000 (unchanged)                |

Node v24.22.1, `TURBO_FORCE=true pnpm --filter @comvi/core build`, `node scripts/size-check.mjs`.

## 2026-10-27: lot 1c — the React binding and its +500 B increment cap

`react-icu-cdn` is `core-icu-cdn`'s graph on React: `createI18n` + `cdn()` + `<I18nProvider>` +
`useI18n()` + `t()` with `{name}` and a plural. Its ceiling is `core-icu-cdn`'s 4,895 + 500 =
**5,395 B**, and the row declares `increment: { over: "core-icu-cdn", maxBytes: 500 }`: the
size gate fails the row when it adds more than 500 B over `core-icu-cdn` measured in the same
run (R3-10's provisional binding cap, kept HARD by the owner). Seen red with `maxBytes: 400`
(`+468 B over core-icu-cdn vs cap +400 B`, exit 1).

The first full binding measured **+964 B**. Itemized marginal costs (gz, removed one at a time
from the full binding, Node v24.22.1, esbuild 0.28.0):

| piece                                                                                       | B    |
| ------------------------------------------------------------------------------------------- | ---- |
| floor: provider + `useSyncExternalStore` + context + `translate` + Fragment + react imports | ~240 |
| locale handover (`useState`/`useRef`/layout effect/`view()`/`add`/`setLocale`)              | ~350 |
| bound `<T>` from `useI18n(ns)` (keeps `<T>` in every app)                                   | 52   |
| tag-handler wrap (one node for the children: no key warnings)                               | 41   |
| `loading` / `suspense` gate                                                                 | 41   |
| `/internal` instance check (production)                                                     | 27   |
| out-of-provider error text (production)                                                     | 26   |
| `isLoading`                                                                                 | 21   |
| `dir` + `setLocale` + `i18n` fields                                                         | 15   |
| `ns` activation effect                                                                      | 13   |
| `useMemo` of the hook's result                                                              | 7    |

Taken: the handover moved into its own component, `<I18nHandover catalogs locale>` (design §3.4's
provider has no handover props; an app without a server payload carries none of it); both
diagnostics are development-only (the `development` export condition, as core); bound `<T>` is
not shipped (`<T ns>` stays). Kept: everything else above. Result, one sweep after
`TURBO_FORCE=true pnpm build`:

| row                     | gzip B | budget | ceiling | note                                               |
| ----------------------- | ------ | ------ | ------- | -------------------------------------------------- |
| react-icu-cdn           | 5,129  | 5,386  | 5,395   | **+468 B** over core-icu-cdn (cap 500)             |
| fw-react-default        | 5,142  | 4,902  | —       | 0.7: 7,606                                         |
| fw-react-full-composite | 8,047  | 8,450  | —       | 0.7: 13,526; every export + cdn, plugins, devtools |

`platform-path-react` (0.7 API: `cdnLoader` from `@comvi/plugin-fetch-loader`) is removed;
`react-icu-cdn` is the React platform path now.

## 2026-10-27: lot 1e — the editor seams (R3-14) and the thin `/devtools` (R3-15)

One sweep, `node scripts/size-check.mjs` after `TURBO_FORCE=true pnpm build`, Node v24.22.1;
the "before" column is the same command on 925b5bab (the lot 1c fix pass).

| row                     | before | after | Δ    | budget | ceiling | note                                        |
| ----------------------- | ------ | ----- | ---- | ------ | ------- | ------------------------------------------- |
| core-icu                | 4,285  | 4,342 | +57  | 4,449  | 4,449   | R3-13 ceiling unchanged                     |
| core-icu-cdn            | 4,711  | 4,774 | +63  | 4,895  | 4,895   | R3-13 ceiling unchanged                     |
| core-icu-devtools       | 5,386  | 4,778 | −608 | 5,017  | 5,017   | devtools **+436 B** over core-icu (cap 500) |
| core-devtools           | 1,296  | 613   | −683 | 644    | 644     | the subpath alone                           |
| core-format             | 4,824  | 4,882 | +58  | 5,127  | —       | the hook, H8 and H3 in the instance         |
| core-plugins            | 4,862  | 4,920 | +58  | 5,166  | —       | the hook, H8 and H3 in the instance         |
| react-icu-cdn           | 5,186  | 5,241 | +55  | 5,395  | 5,395   | **+467 B** over core-icu-cdn (cap 500)      |
| fw-react-default        | 4,720  | 4,778 | +58  | 5,017  | —       |                                             |
| fw-react-full-composite | 8,170  | 7,603 | −567 | 7,984  | —       | composes `devtools()`                       |

"After" is the sweep after the lot 1e fix pass (review items: the load landing under `add()`
flattened into a base, compiled reuse across patch and flatten, `state().ns`, the strict
SemVer check, the `mark` guards, an `Error` on script failure). The first 1e sweep had
core-icu 4,335, core-icu-cdn 4,758, core-icu-devtools 4,691 (+356), core-devtools 527.

Re-baselined from this sweep: every row in the table (the two R3-13 rows keep their ceiling as
budget; `react-icu-cdn`'s budget is its ceiling, since ceil(5,241 × 1.05) is above it).
`core-icu-devtools` and `core-devtools` get `ceilingBytes` = budget = ceil(measured × 1.05)
(R3-15), and `core-icu-devtools` declares `increment: { over: "core-icu", maxBytes: 500 }`,
the R3-15 target for what `plugins: [devtools()]` adds. Seen red: the 0.7 failure-code texts
planted back into the hook gave `core-icu-devtools` 4,995 B (+660 over `core-icu`, cap +500)
and `core-devtools` 826 B, size-check exit 1.

The base rows' +55…+63 B, measured by removing one piece at a time (core-icu):

| piece                                                                                                    | B (core-icu) |
| -------------------------------------------------------------------------------------------------------- | ------------ |
| H4 hook: `State.mk` + no `pr` under a hook, `translate` calling it after the `markers` opt-out, `Core.m` | +37          |
| (inside the +37) `add()` no longer looking up and aborting a flight of its pair (H8)                     | saves bytes  |
| H8 under-layering: a load landing into a pair `add()` filled goes under it (`put(…, u)`)                 | +13          |
| fix pass: that landing flattened into a base (the fast path survives), compiled reuse base→patch (H3)    | +5           |
| fix pass: `inherit(…, keys)` walking only a patch's keys                                                 | +2           |

**Over the E0 envelope.** E0 allows the H4 hook +40 B on the base rows; H4 alone is +37, but
the base rows grew +57 (core-icu) and +63 (core-icu-cdn) with H8 and H3, which the editor plan
estimated at 0 B (§5). Both R3-13 ceilings still hold (4,342 ≤ 4,449; 4,774 ≤ 4,895). Whether
the +40 covers H4 alone or the whole base growth is the owner's call; it is recorded in the
lot 1e hand-over and the orchestrator report.

`/devtools` went from 1,296 B to 613 B alone (+1,101 → +436 B over
`core-icu`): one queue entry, the handle's thin delegates and a `<script>` promise, with CSP
diagnostics, the timeout, cross-copy dedupe, the hourly salt, the v1 registry, hook probes
and minted ids moved to the extension and the editor (lot 8). `core-compile`, `core-locale`
and `core-negotiate` did not move (±1 B) and keep their baselines.

**Owner decision 28.10.2026: accepted.** The +57 B (`core-icu`) and +63 B (`core-icu-cdn`) of
lot 1e over the 1c fix pass stand: the bytes above the E0 H4 envelope of +40 B are the H8
under-layering and the H3 compiled reuse, correctness fixes. Not a finding to re-open.

## 2026-10-28: lot 1d part 1 — R3-17, the missing-key path, namespaces still coming

One sweep, `node scripts/size-check.mjs` after `TURBO_FORCE=true pnpm build`, Node v24.22.1;
"before" is the lot 1e baseline (322a14b4, re-measured: identical).

| row                     | before | after | Δ   | budget | ceiling | note                                    |
| ----------------------- | ------ | ----- | --- | ------ | ------- | --------------------------------------- |
| core-compile            | 1,913  | 1,853 | −60 | 1,946  | 2,000   | no Intl path for a plain `{x}`          |
| core-icu                | 4,342  | 4,298 | −44 | 4,449  | 4,449   | R3-13 ceiling unchanged                 |
| core-icu-cdn            | 4,774  | 4,730 | −44 | 4,895  | 4,895   | R3-13 ceiling unchanged                 |
| core-icu-devtools       | 4,778  | 4,730 | −48 | 4,967  | 5,017   | devtools **+432 B** over core-icu (500) |
| core-format             | 4,882  | 4,853 | −29 | 5,096  | —       |                                         |
| core-plugins            | 4,920  | 4,876 | −44 | 5,120  | —       |                                         |
| react-icu-cdn           | 5,241  | 5,204 | −37 | 5,395  | 5,395   | **+474 B** over core-icu-cdn (cap 500)  |
| fw-react-default        | 4,778  | 4,737 | −41 | 4,974  | —       |                                         |
| fw-react-full-composite | 7,603  | 7,578 | −25 | 7,957  | —       |                                         |

Re-baselined from this sweep: every row in the table, budget = ceil(measured × 1.05), never
above the row's ceiling (`core-icu`, `core-icu-cdn` and `react-icu-cdn` keep their ceiling as
budget). No ceiling and no cap moved. `core-locale`, `core-negotiate` and `core-devtools` did
not move (±2 B) and keep their baselines.

By piece, measured at each commit of the lot (`core-icu` / `core-icu-cdn` / React increment
over `core-icu-cdn`):

| piece                                                                                  | core-icu | core-icu-cdn | React incr. |
| -------------------------------------------------------------------------------------- | -------- | ------------ | ----------- |
| R3-17: a plain `{x}` prints `String(value)`; no NumberFormat/DateTimeFormat/ListFormat | −76      | −80          | +473        |
| missing key: production without `onError` skips the report (`h != noop`)               | +5       | —            | —           |
| a namespace still coming (`coming`: not active, a loader, no catalog of the locale)    | +25      | +26          | +474        |

The first missing-key change (d494f9a9) also kept a memo of the last chain and a `quiet`
reporter: +41 B on `core-icu` for ~12 ns per missing key; the memo (+23 B) and the reporter
swap went in 45589f67, the `h != noop` guard stayed. The binding-local alternative for
the coming namespace (a state copy with the namespace added to `ld`, built in the hook) cost
the React row +52 B, +520 over `core-icu-cdn` against the cap of +500, and was not taken.

## 2026-10-28: lot 1d review fix pass

`node scripts/size-check.mjs` after `TURBO_FORCE=true pnpm build`, Node v24.22.1; "before" is
the lot 1d part 1 baseline (ecba8a3a).

| row                     | before | after | Δ   | budget | ceiling | note                                    |
| ----------------------- | ------ | ----- | --- | ------ | ------- | --------------------------------------- |
| core-compile            | 1,853  | 1,857 | +4  | 1,950  | 2,000   | `{x}` list of numbers/Dates → String    |
| core-locale             | 578    | 588   | +10 | 618    | —       | memo stores after computing (rollover)  |
| core-negotiate          | 490    | 498   | +8  | 523    | —       | same                                    |
| core-icu                | 4,298  | 4,376 | +78 | 4,449  | 4,449   | R3-13 ceiling unchanged; 73 B headroom  |
| core-icu-cdn            | 4,730  | 4,815 | +85 | 4,895  | 4,895   | R3-13 ceiling unchanged; 80 B headroom  |
| core-icu-devtools       | 4,730  | 4,815 | +85 | 5,017  | 5,017   | devtools **+439 B** over core-icu (500) |
| core-devtools           | 613    | 625   | +12 | 644    | 644     | 64-character version guard              |
| core-format             | 4,853  | 4,924 | +71 | 5,171  | —       |                                         |
| core-plugins            | 4,876  | 4,951 | +75 | 5,199  | —       |                                         |
| react-icu-cdn           | 5,204  | 5,284 | +80 | 5,395  | 5,395   | **+469 B** over core-icu-cdn (cap 500)  |
| fw-react-default        | 4,737  | 4,807 | +70 | 5,048  | —       |                                         |
| fw-react-full-composite | 7,578  | 7,672 | +94 | 8,056  | —       |                                         |

Re-baselined: every row in the table, budget = ceil(measured × 1.05), never above the row's
ceiling. No ceiling and no cap moved. The bytes are review fixes (correctness, not features),
by file on `core-icu`: `instance.ts` +49 (own-property per-call options, an invalid per-call
locale reported once through the chain memo, `load()` publishing a namespace joining the active
set, no marking after `destroy()`, `defaultParams: {}` as none, an empty namespace as `default`), `state.ts` +29 (an `add()` of
messages the pair already renders keeps the slot — the handover render loop), `fmt.ts` +7,
`locale.ts` +6. The React increment over `core-icu-cdn` went DOWN (+474 → +469): the binding
gained the prototype-free `Ts` cache, the handover chunk (not in the row) its own-key loop.

Headroom for later lots: `core-icu` 73 B and `core-icu-cdn` 80 B under their R3-13 ceilings;
the React increment 31 B under its +500 B cap; devtools 61 B under its +500 B target.

## 2026-10-28: lot 2c — the catalog store, `api()`, the parent-chain report; two packages leave

`node scripts/size-check.mjs` after `TURBO_FORCE=true pnpm build`, Node v24.22.1; "before" is
the lot 1d review fix pass baseline (origin/next a3db1fc9).

| row                     | before | after | Δ   | budget | ceiling | note                                      |
| ----------------------- | ------ | ----- | --- | ------ | ------- | ----------------------------------------- |
| core-icu                | 4,376  | 4,413 | +37 | 4,449  | 4,449   | parent-chain report; 36 B headroom        |
| core-icu-cdn            | 4,815  | 4,886 | +71 | 4,895  | 4,895   | `/cdn` +473 B over core-icu; 9 B headroom |
| core-icu-devtools       | 4,815  | 4,858 | +43 | 5,017  | 5,017   | devtools +445 B over core-icu (500)       |
| core-format             | 4,924  | 4,965 | +41 | 5,214  | —       |                                           |
| core-plugins            | 4,951  | 4,994 | +43 | 5,244  | —       |                                           |
| react-icu-cdn           | 5,284  | 5,358 | +74 | 5,395  | 5,395   | +472 B over core-icu-cdn (cap 500)        |
| fw-react-default        | 4,807  | 4,849 | +42 | 5,092  | —       |                                           |
| fw-react-full-composite | 7,672  | 7,740 | +68 | 8,127  | —       |                                           |

Re-baselined: every row in the table, budget = ceil(measured × 1.05), never above the row's
ceiling. No ceiling and no cap moved. The `plugin-fetch-loader` and `plugin-fetch-loader-api`
rows (and their fixtures) are gone with the package.

The bytes, measured piece by piece on `core-icu-cdn` (cdn module alone, esbuild min+gz, beside the
same build of the lot 1d loader): the instance's parent-chain report (a parent's `load_failed` waits
for the locale's own load of the namespace) +36 B on every row with the instance; the loader +35 B —
the `fetch` and `store` options and the seam the store plugs into (a request function taking the
conditional headers, returning the catalog with its response). The store itself
(`createCatalogStore`, ~110 B) and `api()` are not in any row: an app that does not import them does
not ship them. A module-wide default store was measured at +248 B on this row before the cuts (its
store code alone ~110 B after them, cdn module measured on its own) and is not in the code: it is
over the R3-13 ceiling (`docs/design/catalog-store.md`). What the cuts were: no caller-signal race
in the store path (the instance's flight settles on its own signal), the 304 handled as a failure
that keeps the stored catalog, one promise per request instead of a race plus `finally`, the API
body picked in `api()`'s own `fetch` wrapper, and no listener removal or pre-aborted check on the
caller's signal.

Design §3.2's target, `/cdn` ≤ 400 B over core, is not met: +473 B (it was +439 B before this
lot). Headroom for later lots: `core-icu` 36 B and `core-icu-cdn` 9 B under their R3-13 ceilings;
the React increment 28 B under its +500 B cap; devtools 55 B under its +500 B cap.

## 2026-10-28: lot 2c review fix pass

Same command and Node (v24.22.1); "before" is the lot 2c table above.

| row                     | before | after | Δ   | budget | ceiling | note                                      |
| ----------------------- | ------ | ----- | --- | ------ | ------- | ----------------------------------------- |
| core-icu                | 4,413  | 4,423 | +10 | 4,449  | 4,449   | parent role re-bound per caller; 26 B     |
| core-icu-cdn            | 4,886  | 4,890 | +4  | 4,895  | 4,895   | `/cdn` +467 B over core-icu; 5 B headroom |
| core-icu-cdn-store      | —      | 5,055 | new | 5,308  | —       | cdn() + createCatalogStore(): +165 B      |
| core-icu-api            | —      | 5,413 | new | 5,684  | —       | api() + createCatalogStore()              |
| core-icu-devtools       | 4,858  | 4,866 | +8  | 5,017  | 5,017   | devtools +443 B over core-icu (500)       |
| core-format             | 4,965  | 4,973 | +8  | 5,222  | —       |                                           |
| core-plugins            | 4,994  | 5,003 | +9  | 5,254  | —       |                                           |
| react-icu-cdn           | 5,358  | 5,361 | +3  | 5,395  | 5,395   | +471 B over core-icu-cdn (cap 500)        |
| fw-react-default        | 4,849  | 4,858 | +9  | 5,101  | —       |                                           |
| fw-react-full-composite | 7,740  | 7,747 | +7  | 8,135  | —       |                                           |

Re-baselined: every row in the table, budget = min(ceil(measured × 1.05), ceiling). No ceiling and
no cap moved. The two new rows have no ceiling: they are server paths, not browser ones, and only
the owner sets ceilings; they put the store and `api()` under a gate for the first time.

The bytes: the instance's parent-chain report now re-binds a flight's parent role on every
`get()` (+10 B on `core-icu`, +7 to +9 B on the other rows with the instance); the cdn loader
refuses a signal that is already aborted (about +7 B, measured on its own) and settles the load from inside its request (`y()` in the async body, not
`.then(y)`), which restored the lot-1b microtask order at no cost. Cuts that paid for them: the
own controller's `onabort` instead of an `addEventListener`, `c.abort()` without the caller's
reason on the caller's abort (the AbortError `fetch` gives), the no-store path as
`(await load())[0]`. Not added, for want of bytes: removing the listener on the caller's signal
and disarming the timer when a caller aborts a transport that never settles (measured at +8 B and
+5 B; both documented in `cdn.ts`), and a module-wide default store (`core-icu-cdn-store` above is what it
costs: +165 B, over the 4,895 B ceiling — the owner's decision, see `docs/design/catalog-store.md`).
Since 0.8 (B17) the `onabort` cut is gone: a `fetch` that set its signal's `onabort` replaced it and the load never timed out, so the timeout and the caller's abort now settle the load themselves (`core-icu-cdn` unchanged at 5,382 B).

Design §3.2's target, `/cdn` ≤ 400 B over core, is still not met: +467 B (−6 B against the lot 2c
table). Meeting it needs 67 B of cuts in the loader or a new target from the owner. Headroom:
`core-icu` 26 B and `core-icu-cdn` 5 B under their R3-13 ceilings; the React increment 29 B under
its +500 B cap; devtools 57 B under its +500 B cap.

## 2026-10-28: lot 4 — the Vue binding and its +500 B increment cap

`vue-icu-cdn` is `core-icu-cdn`'s graph on Vue: `createI18n` + `cdn()` + `app.use(i18n)` +
`useI18n()` + `t()` with `{name}` and a plural, `vue` external. Its ceiling is `core-icu-cdn`'s
4,895 + 500 = **5,395 B** (the budget is the ceiling, below measured × 1.05), and the row
declares `increment: { over: "core-icu-cdn", maxBytes: 500 }`, the React rule of lot 1c. Seen red
with `maxBytes: 400` (`+492 B over core-icu-cdn vs cap +400 B`, `Size gate failed for:
vue-icu-cdn`).

The first full binding measured **+638 B**. Itemized marginal costs at +606 B (gz, each removed
alone from the built chunk, Node v24.22.1, esbuild through `size-check.mjs`):

| piece                                                                 | B   |
| --------------------------------------------------------------------- | --- |
| `<T>` and the bound `<T>` of `useI18n(ns)` (keeps `<T>` in every app) | 139 |
| post-flush watcher activating the namespace                           | 35  |
| tag handlers from slots (`<template #link="{ children }">`)           | 30  |
| `onServerPrefetch` (a server render waits for the namespaces)         | 25  |
| `locale` as a `WritableComputedRef` (set switches)                    | 25  |
| `isLoading` computed                                                  | 25  |
| `$t` on `globalProperties`                                            | 22  |
| text-joined children (a slot renders `{{ children }}`)                | 18  |
| `.catch` of a failed switch from the `locale` setter                  | 5   |
| `dir` computed                                                        | 5   |

Taken, in order (each measured on the same core): the cell on the instance under the injection
symbol, `<T>` with `i18nKey` as its one prop (619); the install closure and a `/* @__PURE__ */`
`<T>` (606); the bound `<T>` a functional component (its namespace is `useI18n(ns)`'s), the
exported `<T>` its own module and chunk with its own watcher (an app that does not import it
carries none of it, its `watchEffect` import included), activation in `onMounted`, and no
`onServerPrefetch` — a server render activates nothing, as React's does; the request loads its
route's namespaces before `renderToString` (550 → 540); the bound `<T>` with no declared props
(518); rich output and joined children as the list of parts instead of a Fragment node, so
`h`/`Fragment` leave the binding (492). Kept: everything else above. Result, one sweep after
`TURBO_FORCE=true pnpm build`:

| row                   | gzip B | budget | ceiling | note                                               |
| --------------------- | ------ | ------ | ------- | -------------------------------------------------- |
| vue-icu-cdn           | 5,382  | 5,395  | 5,395   | **+492 B** over core-icu-cdn (cap 500)             |
| fw-vue-default        | 4,881  | 5,126  | —       | 0.7: 7,709                                         |
| fw-vue-full-composite | 7,452  | 7,825  | —       | 0.7: 13,567; every export + cdn, plugins, devtools |

`fw-vue-full-composite` was re-baselined from the lot's final sweep (7,448 → 7,452: the exported
`<T>`'s setup became a named function for Stryker). It now names its entries (`@comvi/vue`, `/format` and the core subpaths it
imports), like `fw-react-full-composite`.

### Lot 4 review fix pass (2026-10-28)

`vue-icu-cdn` stays at **5,382 B, +492 B** over `core-icu-cdn` (4,890). Added in the binding:
attribute names camelized (`camelize` from `vue`, external) into a prototype-free params object,
the bound `<T>`'s namespace set last, the bound `<T>` table moved from a module object into the
instance's cell. Paid for by: the bound `<T>` closing over its instance (no `use()` per render),
the key read from the camelized params (no `p["i18n-key"]` fallback, no `props` on the exported
`<T>`), and `N()` re-exported from `@comvi/core/internal` instead of two `Object.create(null)`.
The first cut, which froze the server clock in the binding's `createI18n`, measured 5,415 B
(+525, over the cap): the clock moved to the core's `/format` and `/internal` (`clock.ts`, a
shared chunk), 0 B in `core-icu-cdn` and the binding rows. One sweep after
`TURBO_FORCE=true pnpm build`, Node v24.22.1:

| row                     | gzip B | budget | was   | why                                                    |
| ----------------------- | ------ | ------ | ----- | ------------------------------------------------------ |
| vue-icu-cdn             | 5,382  | 5,395  | 5,382 | +492 B over core-icu-cdn (cap 500)                     |
| fw-vue-default          | 4,882  | 5,127  | 4,881 | re-baselined (× 1.05)                                  |
| fw-vue-full-composite   | 7,508  | 7,884  | 7,452 | re-baselined: the core clock chunk, `<T>` camelizes    |
| react-icu-cdn           | 5,360  | 5,395  | 5,359 | +470 B (core's `/internal` exports `N`)                |
| fw-react-full-composite | 7,791  | 8,135  | 7,747 | the core clock chunk under `/format`; not re-baselined |

Seen red: 60 random bytes in `install()` → `x vue-icu-cdn: 5473 B vs budget 5395 B … +583 B over
core-icu-cdn vs cap +500 B`, `Size gate failed for: vue-icu-cdn`; reverted.

### Lot 4 final pass (2026-10-28)

`vue-icu-cdn` **5,380 B, +490 B** over `core-icu-cdn` (4,890). `render()` fills the params from
the slots first and the attributes over them (an attribute bound to `null`/`undefined` wins,
Codex N-2): 8 B less than the `??=` form, which measured 5,388 B (+498) with the `$t` zone check.
That check is development-only: the production `$t` is `tr(i)` as before. Core is unchanged: the
fix for Codex N-1 (a failed slot handed over as `null`, retried by an explicit `load(ns)`)
measured `core-icu-cdn` 4,903–4,907 B against the 4,895 B ceiling and was reverted (handover
notes). One sweep after `TURBO_FORCE=true pnpm build`, Node v24.22.1:

| row                   | gzip B | budget | was   | why                                |
| --------------------- | ------ | ------ | ----- | ---------------------------------- |
| vue-icu-cdn           | 5,380  | 5,395  | 5,382 | +490 B over core-icu-cdn (cap 500) |
| fw-vue-default        | 4,880  | 5,124  | 4,882 | re-baselined (× 1.05)              |
| fw-vue-full-composite | 7,505  | 7,881  | 7,508 | re-baselined (× 1.05)              |

## 2026-10-28: lot 4 N-1 fix — the owner raises the `core-icu-cdn` ceiling to 4,910 B

Codex N-1 (F-M2): `handover()` handed a slot that failed to load on the server over as `{}`, so an
explicit `load(ns)` in the browser never asked for it again. Now it is handed over as `null`, and
`createI18n({ catalogs })` puts a `null` slot in the negative cache and its namespace in the active
set: hydration asks for nothing (R3-21), `load(ns)` retries it. The owner (28.10.2026) raised the
R3-13 `core-icu-cdn` ceiling **4,895 → 4,910 B** for this fix; the binding rows whose ceiling is
`core-icu-cdn`'s + 500 follow: `react-icu-cdn` and `vue-icu-cdn` **5,395 → 5,410 B**. The +500 B
cap on each binding's increment is unchanged; no other ceiling or budget moved.

Cheapest form kept: `for…in` over the catalogs and `else bad.set(key, act.add(n))` (one call,
the cached value never read) — +9 B gz on source against +12 B with a separate `act.add(n)` and
+13 B with `Object.keys`. The first form on dist was red against the old ceiling:
`x core-icu-cdn: 4.79 KB (4903 B) min+gz vs budget 4.78 KB (4895 B)`, `Size gate failed for:
core-icu-cdn`. One sweep after `TURBO_FORCE=true pnpm build`, Node v24.22.1:

| row                     | gzip B | was   | Δ   | budget | ceiling | why                                |
| ----------------------- | ------ | ----- | --- | ------ | ------- | ---------------------------------- |
| core-icu-cdn            | 4,900  | 4,890 | +10 | 4,910  | 4,910   | the fix; 10 B headroom             |
| react-icu-cdn           | 5,371  | 5,360 | +11 | 5,410  | 5,410   | +471 B over core-icu-cdn (cap 500) |
| vue-icu-cdn             | 5,390  | 5,380 | +10 | 5,410  | 5,410   | +490 B over core-icu-cdn (cap 500) |
| core-icu                | 4,432  | 4,423 | +9  | 4,449  | 4,449   | the same core; 17 B headroom       |
| core-locale             | 588    | 587   | +1  | 618    | —       | shared-chunk gzip noise            |
| core-icu-cdn-store      | 5,062  | 5,055 | +7  | 5,308  | —       | the same core                      |
| core-icu-api            | 5,421  | 5,413 | +8  | 5,684  | —       | the same core                      |
| core-icu-devtools       | 4,875  | 4,866 | +9  | 5,017  | 5,017   | the same core                      |
| core-format             | 5,034  | 5,023 | +11 | 5,222  | —       | the same core                      |
| core-plugins            | 5,013  | 5,003 | +10 | 5,254  | —       | the same core                      |
| fw-react-default        | 4,871  | 4,860 | +11 | 5,101  | —       | the same core                      |
| fw-react-full-composite | 7,805  | 7,791 | +14 | 8,135  | —       | the same core                      |
| fw-vue-default          | 4,889  | 4,880 | +9  | 5,124  | —       | the same core                      |
| fw-vue-full-composite   | 7,516  | 7,505 | +11 | 7,881  | —       | the same core                      |

Baselines moved for the three rows named by the owner's decision (`core-icu-cdn`,
`react-icu-cdn`, `vue-icu-cdn`); the others stay at their last re-baseline, all within budget.

## 2026-10-29: lot 4b — DX contracts on core, React and Vue (R3-25)

The owner (29.10.2026, R3-25) raised three ceilings for lot 4b: `core-icu-cdn` **4,910 →
4,960 B**; `react-icu-cdn` **5,410 → 5,470 B** with the React increment over `core-icu-cdn`
still capped at **+500 B**; `vue-icu-cdn` **5,410 → 5,560 B** with the Vue increment cap raised
**+500 → +600 B** (`increment.maxBytes` of the row). No other ceiling moved: `core-icu` stays at
4,449 B (R3-13), which held the core's share of the lot to +13 B. Budgets of the three rows =
`ceil(measured × 1.05)` capped at the ceiling = the ceiling. One sweep after `TURBO_FORCE=true`
builds of the finished graphs, `node --version` v24.22.1; "was" = `origin/next` @ 8881e561
measured the same way at the start of the lot:

| row                     | gzip B | was   | Δ    | budget | ceiling | why                                         |
| ----------------------- | ------ | ----- | ---- | ------ | ------- | ------------------------------------------- |
| core-icu-cdn            | 4,921  | 4,900 | +21  | 4,960  | 4,960   | the core below; 39 B headroom               |
| react-icu-cdn           | 5,420  | 5,371 | +49  | 5,470  | 5,470   | +499 B over core-icu-cdn (cap 500)          |
| vue-icu-cdn             | 5,494  | 5,390 | +104 | 5,560  | 5,560   | +573 B over core-icu-cdn (cap 600)          |
| core-icu                | 4,445  | 4,432 | +13  | 4,449  | 4,449   | load()/setLocale() rules; 4 B headroom      |
| core-locale             | 587    | 588   | −1   | 617    | —       | shared-chunk gzip noise                     |
| core-icu-cdn-store      | 5,090  | 5,062 | +28  | 5,345  | —       | the same core                               |
| core-icu-api            | 5,443  | 5,421 | +22  | 5,716  | —       | the same core                               |
| core-icu-devtools       | 4,890  | 4,875 | +15  | 5,017  | 5,017   | the same core (+445 over core-icu, cap 500) |
| core-format             | 5,098  | 5,034 | +64  | 5,353  | —       | `serverNow`/`live()` clock, relative opts   |
| core-plugins            | 5,020  | 5,013 | +7   | 5,271  | —       | the same core                               |
| fw-react-default        | 4,912  | 4,871 | +41  | 5,158  | —       | the React binding                           |
| fw-react-full-composite | 7,938  | 7,805 | +133 | 8,335  | —       | + `useFormat` mount mark, relative opts     |
| fw-vue-default          | 4,978  | 4,889 | +89  | 5,227  | —       | the Vue binding                             |
| fw-vue-full-composite   | 7,707  | 7,516 | +191 | 8,093  | —       | + `useFormat` mount mark, relative opts     |

The other rows' baselines moved with the core and the bindings; their budgets follow the rule
`ceil(baseline × 1.05)` (no ceiling on them), as `scripts/docs-snippets/run.test.mjs` checks.

Itemized (gzip deltas measured one change at a time on the row named; they do not add up
exactly — gzip is not additive):

- **core (`core-icu`, +13 B)**: `setLocale()` snapshots the active set (−5 B, the old re-check
  over `act` was longer), loads late namespaces after the switch (`ensure(l, act)`), `load()`
  rejects by the own-chain rule shared with `setLocale()` (`lost()`, +35…41 B in four tried
  forms); paid for by the production `RangeError` of an invalid `setLocale()` tag carrying the
  tag only (the message stays in development; `invalid_locale` is reported either way), −23 B.
  Variants tried and dropped: the promise executor form of `setLocale` (+5 B, gzip), rest
  arguments in `translate()` (0 B).
- **React (increment +471 → +499 B)**: `useI18n()` activates `default` (−3 B), the first-paint
  mark at commit (`useEffect`, +6 B), a direct `<I18nHandover>` child passes the gate (the
  handover registers itself in the `painted` WeakSet, +6 B; a `type.h` marker was +9 B),
  `<T components>` (+38 B; the element form `<a href />` via `cloneElement` was +29 B more and
  is not in the lot). Golf to stay under +500 B, all without behaviour change: `N()` for the
  bound-`<T>` table, `useContext` inlined in `useI18n`, the bound `<T>` cached for `default` too,
  `loading: spinner = children` (−4 B), member order of the `useI18n()` object (−3 B).
- **Vue (increment +490 → +573 B)**: `locale` as a `customRef` over the `computed` slice, so a
  failed switch re-renders its readers (+26 B; the `i.on`-subscribed form was +32 B),
  `useI18n()` activates `default` (−2 B), `onServerPrefetch` (+17 B), `undefined` attributes
  leave the tag to the next source (+1 B), `<T components>` with the content as default slot
  (+30 B), `onServerPrefetch` registered only while the namespace is still coming (+5 B: the
  hook made every component render async in `renderToString`, +8…17 % in `perf-vue.mjs`). `inheritAttrs: false` on the bound `<T>`: not added — with no declared props every
  attribute is a prop and none falls through (test `rich-4b.test.ts`), so the flag changes
  nothing in Vue 3.5 (seen: removing it from the exported `<T>` too keeps the test green).
- **Stopped (does not fit +600 B, owner decision needed)**: the Vue slot `children` ALWAYS as
  the message's text (the brief's "slot gets a string built from the message before nested
  handlers run"). Measured on the finished graph: +67 B (a per-render map from handler output
  to the message text) and +85 B (a second render pass collecting every tag's text), i.e.
  +640…658 B over `core-icu-cdn`, 40…58 B over the cap. Every other Vue item together is
  +83 B; even with `components` AND server prefetch dropped, slot text (map form) measured
  5,525 B = +604 B, still 4 B over. Shipped instead: text-only slot content
  stays a string (the README case), a slot whose tag holds markup gets the parts, and
  development warns once to use `components` (0 B in production). Also not in the lot, for
  bytes: `{ component, props }` in Vue `components` (+17 B) — a component that sets the props,
  or a handler attribute, covers it.

## 2026-10-29: lot 4b fix pass (Fable review, Codex review, gate report on 6adc82c4)

Within the R3-25 ceilings; no ceiling or increment cap moved. One sweep after `TURBO_FORCE=true`
builds of the finished graphs, `node --version` v24.22.1; "was" = 6adc82c4 (the rows of the
section above). Budgets = `ceil(measured × 1.05)`, capped at the ceiling where the row has one.

| row                     | gzip B | was   | Δ   | budget | ceiling | why                                                              |
| ----------------------- | ------ | ----- | --- | ------ | ------- | ---------------------------------------------------------------- |
| core-compile            | 1,865  | 1,857 | +8  | 1,959  | 2,000   | the text pass of a tag (handler 2nd argument), loose equality    |
| core-locale             | 584    | 587   | −3  | 614    | —       | loose equality in `locale.ts`                                    |
| core-negotiate          | 497    | 498   | −1  | 522    | —       | the same                                                         |
| core-icu                | 4,447  | 4,445 | +2  | 4,449  | 4,449   | +17 B text pass, −10 B golf (see below); 2 B headroom            |
| core-icu-cdn            | 4,926  | 4,921 | +5  | 4,960  | 4,960   | the core above; 34 B headroom                                    |
| core-icu-cdn-store      | 5,093  | 5,090 | +3  | 5,348  | —       | the same core                                                    |
| core-icu-api            | 5,444  | 5,443 | +1  | 5,717  | —       | the same core                                                    |
| core-icu-devtools       | 4,891  | 4,890 | +1  | 5,017  | 5,017   | the same core; `setup(i18n, mark)` (+444 over core-icu, cap 500) |
| core-format             | 5,092  | 5,098 | −6  | 5,347  | —       | `clock(i18n, live)` replaces the `LIVE` set; `now` destructured  |
| core-plugins            | 5,021  | 5,020 | +1  | 5,273  | —       | the same core                                                    |
| react-icu-cdn           | 5,425  | 5,420 | +5  | 5,470  | 5,470   | +499 B over core-icu-cdn (cap 500)                               |
| fw-react-default        | 4,909  | 4,912 | −3  | 5,155  | —       | the React binding                                                |
| fw-react-full-composite | 7,954  | 7,938 | +16 | 8,352  | —       | + `useFormat` hydration-aware clock                              |
| vue-icu-cdn             | 5,520  | 5,494 | +26 | 5,560  | 5,560   | +594 B over core-icu-cdn (cap 600)                               |
| fw-vue-default          | 5,008  | 4,978 | +30 | 5,259  | —       | the Vue binding                                                  |
| fw-vue-full-composite   | 7,793  | 7,707 | +86 | 8,183  | —       | + `useFormat` hydration-aware clock                              |

Itemized (one change at a time on the row named; gzip is not additive):

- **Vue slot `children` always text (the STOP above, resolved)**: the core renders a tag's
  content a second time on demand, in a text mode where no handler runs, and hands it to every
  handler as a second argument (`(children, text) => …`) — +17 B on `core-icu`, +20 B on
  `core-icu-cdn`, which the Vue increment does not pay. Paid for in the core: loose equality
  where both sides are always strings or numbers (scanner, ICU reader, locale helpers, the
  compile cache; −9 B on `core-icu`) and a tag's parts as `[].concat(children || [])` (−6 B).
  The Vue slot keeps only the strings of that text (a node param has none): +12 B increment.
- **The binding seam**: `@comvi/core/internal` exports `core(i18n)` and both bindings read
  `s`, `a`, `w`, `tr` off it instead of four wrapper functions (React −28 B, Vue −33 B
  increment). The editor's marking setter left the seam for `Plugin.setup(i18n, mark)` (0 B),
  so no `/internal` export can mark (the marking test pins the seam's members).
- **React (+471 → +499 B, cap 500)**: the first-paint gate waits only while a flight's
  namespace has no catalog at all (+3 B), never on a server or in a hydration (the provider's
  server snapshot marks it, +4 B; a separate `useSyncExternalStore` was +38 B, a `typeof
document` guard +11 B); the direct-`<I18nHandover>` exception and its `painted` registration
  are gone (−8 B); an `undefined` `components` entry is skipped (+3 B); `{ component, props }`
  entries (R3-24, +13 B; a component has no `props` of its own, so no `component` check);
  the joiner tests `r.map` instead of `Array.isArray` (−3 B).
- **Vue (+573 → +594 B, cap 600)**: slot text (+12 B, above); `{ component, props }` entries
  (R3-24, +16 B; a component object's own `props` option is not read); an `undefined` entry
  skipped (+3 B); server activation of an inline namespace, so `handover()` carries it, with
  the server render told by its SSR context (`inject(ssrContextKey)`, +7 B; `typeof document`
  was cheaper but wrong under a DOM, as in tests); `$t` assigned without a local (−4 B); the
  outside-`setup()` guard and the `$t` idle-namespace warning are development-only (0 B).
- Declined for bytes: none. The React element form (`components={ link: <a href /> }`)
  is not in the lot: `{ component, props }` (R3-24) covers it, and `cloneElement` was +29 B.

## 2026-10-29: lot 4b fix pass 2 (Codex re-check of abff1418)

Within the R3-25 ceilings; no ceiling or increment cap moved. One sweep after `TURBO_FORCE=true`
builds of the finished graphs, `node --version` v24.22.1; "was" = abff1418 (the rows of the
section above). Budgets = `ceil(measured × 1.05)`, capped at the ceiling where the row has one.

| row                     | gzip B | was   | Δ   | budget | ceiling | why                                                      |
| ----------------------- | ------ | ----- | --- | ------ | ------- | -------------------------------------------------------- |
| core-compile            | 1,861  | 1,865 | −4  | 1,955  | 2,000   | text pass only for a 2-parameter handler; no `EMPTY`     |
| core-locale             | 583    | 584   | −1  | 613    | —       | `canonicalize` falls through its `catch`                 |
| core-negotiate          | 496    | 497   | −1  | 521    | —       | the same                                                 |
| core-icu                | 4,443  | 4,447 | −4  | 4,449  | 4,449   | see below; 6 B headroom                                  |
| core-icu-cdn            | 4,925  | 4,926 | −1  | 4,960  | 4,960   | the core above; 35 B headroom                            |
| core-icu-cdn-store      | 5,091  | 5,093 | −2  | 5,346  | —       | the same core                                            |
| core-icu-api            | 5,440  | 5,444 | −4  | 5,712  | —       | the same core                                            |
| core-icu-devtools       | 4,891  | 4,891 | 0   | 5,017  | 5,017   | +448 over core-icu (cap 500): the setter moved to `MS`   |
| core-devtools           | 628    | 625   | +3  | 644    | 644     | `devtools()` reads the setter from `MS`                  |
| core-format             | 5,088  | 5,092 | −4  | 5,343  | —       | the same core                                            |
| core-plugins            | 5,020  | 5,021 | −1  | 5,271  | —       | the same core                                            |
| react-icu-cdn           | 5,425  | 5,425 | 0   | 5,470  | 5,470   | +500 B over core-icu-cdn (cap 500); React unchanged      |
| fw-react-default        | 4,908  | 4,909 | −1  | 5,154  | —       | the core                                                 |
| fw-react-full-composite | 7,955  | 7,954 | +1  | 8,353  | —       | the core                                                 |
| vue-icu-cdn             | 5,516  | 5,520 | −4  | 5,560  | 5,560   | +591 B over core-icu-cdn (cap 600): slot text as a value |
| fw-vue-default          | 5,002  | 5,008 | −6  | 5,253  | —       | the same                                                 |
| fw-vue-full-composite   | 7,794  | 7,793 | +1  | 8,184  | —       | the same                                                 |

Itemized (one change at a time on `core-icu`; gzip is not additive):

- **Slot text before the nested handlers (Codex re-check HIGH 2)**: a handler that declares a
  second parameter gets the text, rendered BEFORE the children; a one-parameter handler gets
  no text pass (no closure per call either). +6 B in the first form, +3 B in the shipped one
  (the text pass inside the function branch).
- **The marking setter out of `Plugin.setup` (HIGH 3)**: `createI18n` puts it in the module
  variable `MS`, which only `devtools()` reads during its setup (+7 B; keying it in the `CORE`
  map by `CORE` itself was +8 B, a setter beside `pub` +9 B).
- Paid for, without behaviour change: `arg()` reads no param from `undefined`, so a render
  without params needs no shared empty object (`EMPTY` and `p || EMPTY` gone, −8 B; a plain
  `{}` instead of the frozen one was −3 B); `pr` written as `m || s?.p ? undefined : s?.c`
  (−1 B); `canonicalize` returns `undefined` by falling through its `catch` (−1 B);
  `destroy()` no longer resets `ready`'s promise, which `fl.size` already bypasses (−1 B).
  Tried and dropped (0 B or worse): arrow `on` / `load`, `pub(void (mf = f))`.
- **Stopped (does not fit +500 B, owner decision needed): React client-side handover under a
  shut `loading` gate (HIGH 1, Fable 6, Codex 7).** The provider decides the gate before the
  children render, so on a client render (no server HTML) a handover among them cannot bring
  its catalogs first. Measured on the finished graph against React at +500/500 B:
  - the children mounted hidden beside `loading` (`<div hidden>`, only when `loading` is
    given) so a handover at any depth commits: +17 B (with `core(i).s` as the getter, −8 B)
    → +517 B;
  - the gate decided at commit (children render first, a layout effect shuts the gate before
    the paint when a namespace still has no text; works for `suspense` too): +59 B → +559 B;
  - the hidden mount installed by the handover module (0 B for apps without a handover, +8 B
    hook on the provider): rejected — the module's side effect then depends on tree-shaking,
    so development (no shaking) and production would behave differently.
    Shipped instead: unchanged (hydration at any depth passes the gate; a client render waits
    like any child, as `loading-4b.test.tsx` pins).

## 2026-10-29: lot 4b fix pass 3 (owner decisions on HIGH 1)

Owner decisions (29.10.2026): the hidden mount (children in `<b hidden>` beside `loading`,
+520 B, 4d80bc9d) is rejected and reverted (1fd738df); correctness and DX outrank the size
budget; a handover at arbitrary depth under the gate is no longer required (the contract is
data → gate → content); the budget comes from the simplest correct implementation with the
repo's headroom, `ceil(measured × 1.05)`, and the `react-icu-cdn` ceiling and the React
increment cap follow from it. The commit-time gate (a server-guarded layout effect, 5,487 B,
+62 B) failed the owner's lifecycle conditions (`docs/design/ssr.md`, "React: data, then the
gate, then the content": a DOM copy of the children, a second mount, effects before the gate opens) and is not shipped. The
simplest correct implementation is the binding as it was: no binding code changed (JSDoc
only). One sweep after `TURBO_FORCE=true` builds, `node --version` v24.22.1.

| row                     | gzip B | was   | budget | ceiling | increment cap                 |
| ----------------------- | ------ | ----- | ------ | ------- | ----------------------------- |
| react-icu-cdn           | 5,425  | 5,425 | 5,697  | 5,697   | +525 (measured +500), was 500 |
| fw-react-default        | 4,908  | 4,908 | 5,154  | —       | —                             |
| fw-react-full-composite | 7,955  | 7,955 | 8,353  | —       | —                             |

`react-icu-cdn`: budget = ceiling = ceil(5,425 × 1.05) = 5,697 B (was 5,470); increment cap =
ceil(500 × 1.05) = +525 B over `core-icu-cdn` (was +500; the owner's earlier +520 is
superseded). `core-icu-cdn` (4,925 / 4,960), Vue (+600) and `core-icu-devtools` (+500)
unchanged.

## 2026-10-29: lot 4b Codex re-check fix (HIGH A marking setter, HIGH B messages + catalogs)

Codex's final re-check of 5fa808f5 (two HIGH). One sweep after `TURBO_FORCE=true` builds,
`node --version` v24.22.1; "was" = fix pass 3. Budgets = `ceil(measured × 1.05)`, capped at the
ceiling where the row has one; `react-icu-cdn`'s budget, ceiling and increment cap follow the
owner's rule of fix pass 3 (ceiling = budget = ceil(measured × 1.05), cap = ceil(increment ×
1.05)). No owner ceiling moved: `core-icu` 4,449 and `core-icu-cdn` 4,960 hold.

| row                     | gzip B | was   | Δ   | budget | ceiling | note                             |
| ----------------------- | ------ | ----- | --- | ------ | ------- | -------------------------------- |
| core-icu                | 4,445  | 4,443 | +2  | 4,449  | 4,449   | 4 B headroom                     |
| core-icu-cdn            | 4,927  | 4,925 | +2  | 4,960  | 4,960   | 33 B headroom                    |
| core-icu-cdn-store      | 5,093  | 5,091 | +2  | 5,348  | —       |                                  |
| core-icu-api            | 5,439  | 5,440 | −1  | 5,711  | —       |                                  |
| core-icu-devtools       | 4,895  | 4,891 | +4  | 5,017  | 5,017   | +450 over core-icu (cap 500)     |
| core-devtools           | 631    | 628   | +3  | 644    | 644     | `MS.get(i18n)`                   |
| core-format             | 5,091  | 5,088 | +3  | 5,346  | —       |                                  |
| react-icu-cdn           | 5,428  | 5,425 | +3  | 5,700  | 5,700   | +501 over core-icu-cdn, cap +527 |
| fw-react-default        | 4,912  | 4,908 | +4  | 5,158  | —       |                                  |
| fw-react-full-composite | 7,956  | 7,955 | +1  | 8,354  | —       |                                  |
| vue-icu-cdn             | 5,520  | 5,516 | +4  | 5,560  | 5,560   | +593 over core-icu-cdn (cap 600) |
| fw-vue-default          | 5,006  | 5,002 | +4  | 5,257  | —       |                                  |
| fw-vue-full-composite   | 7,796  | 7,794 | +2  | 8,186  | —       |                                  |

Itemized on `core-icu` (one change at a time; gzip is not additive): the marking setter in a
private `WeakMap` keyed by the instance (`MS`, not exported by `/internal`) instead of a module
variable: +4 B; `messages` merged per locale under `catalogs` (`N(o.messages, cats[D])`) inside
`if (o.messages)`: +4 B; both: +7 B (4,450, over the 4,449 ceiling). Shipped: the merge without
the `if` (with neither option `default` is an empty record, which the ingest loop skips): +2 B
in all. Tried and dropped: the setter keyed by the instance's `Core` record in the `CORE` map
(no gain on `core-icu`, +2 B on `core-icu-cdn`).

## 2026-10-29: lot 4c — namespace holds, `isReady`, `<T>` reads only (R3-26)

The owner's brief `lot4c-brief-owner-2026-10-29.md` (R3-26): per-instance consumer counts and the
active set, `isReady` / `isLoading` as core predicates, `useI18n(ns)` holding its namespace (React
effect with cleanup; Vue mount/unmount and `KeepAlive`), `<T>` and `$t` read only, the React gate on
`isReady` (the owner's review of e5a3788d, HIGH), a rejected switch reloading what its start
aborted, the dev-only idle-read diagnostic (0 B in production: its strings are absent from the
production dists, and the declared-read flag is the development-only seam `Core.d`). Measured on
the finished implementation; one sweep after `TURBO_FORCE=true pnpm build`, `node --version`
v24.22.1. Per the lot's rule (correctness first, no ceiling raised by the executor) **four rows
fail and are left failing for the owner**:

| row           | gzip B | was (4b) | Δ    | budget | ceiling | increment over core-icu-cdn |
| ------------- | ------ | -------- | ---- | ------ | ------- | --------------------------- |
| core-icu      | 4,507  | 4,445    | +62  | 4,449  | 4,449   | —                           |
| core-icu-cdn  | 4,995  | 4,927    | +68  | 4,960  | 4,960   | —                           |
| react-icu-cdn | 5,529  | 5,428    | +101 | 5,700  | 5,700   | +534, cap +527              |
| vue-icu-cdn   | 5,669  | 5,520    | +149 | 5,560  | 5,560   | +674, cap +600              |

Itemized (a relative probe from `src`, esbuild minify + gzip -9, one piece removed at a time;
gzip is not additive): core — the `isReady` predicate and its seam +13…15 B, the reloading of a
rejected switch +4…5 B, the rest (hold counts with the pin of `namespaces`, the active set as
`Object.keys(counts)`, `load()` without a pin, the first-need publish, `handover()` over every
needed namespace with failed pairs from the negative cache, the `isLoading` rule over the chain
and the negative cache) ≈ +45 B; `view()` lost its invented loading entries (−, `/internal`).
React — `isReady` +9 B, the hold's cleanup and `<T>` reading through the context instead of
`useI18n()` ≈ +20 B, the gate on the core's `isReady` 0 B (gate sweep). Vue — `isReady` +10 B,
`KeepAlive` (`onActivated`/`onDeactivated`) +22 B, the release machinery in all (the hold's
release, `onUnmounted`, the two closures, `KeepAlive`) +43 B. Tried and dropped (no gain on the
gate): the hold as one arrow expression, the `isLoading` rule as `!(a || b)`, the active set as
`> 0`; a Vue `tr` with `core(i)` as a default parameter (+5 B).

Rows that fit, re-baselined from the same sweep (budget = ceil(measured × 1.05), never above a
ceiling):

| row                     | gzip B | was   | budget | ceiling |
| ----------------------- | ------ | ----- | ------ | ------- |
| core-compile            | 1,862  | 1,861 | 1,956  | 2,000   |
| core-locale             | 584    | 583   | 614    | —       |
| core-icu-cdn-store      | 5,160  | 5,093 | 5,418  | —       |
| core-icu-api            | 5,513  | 5,439 | 5,789  | —       |
| core-icu-devtools       | 4,964  | 4,895 | 5,017  | 5,017   |
| core-devtools           | 639    | 631   | 644    | 644     |
| core-format             | 5,167  | 5,091 | 5,426  | —       |
| core-plugins            | 5,089  | 5,020 | 5,344  | —       |
| fw-react-default        | 5,014  | 4,912 | 5,265  | —       |
| fw-react-full-composite | 8,008  | 7,956 | 8,409  | —       |
| fw-vue-default          | 5,151  | 5,006 | 5,409  | —       |
| fw-vue-full-composite   | 7,866  | 7,796 | 8,260  | —       |

`fw-vue-default` (+145 B) and `fw-react-default` (+102 B) carry the core's and the binding's
growth together (no loader in their graphs, so no `cdn()` to dilute it). `core-icu-devtools` is
+457 B over `core-icu` (cap +500).

## 2026-10-30: lot 4c fix pass (Fable review, Codex review, gate report on 1f58ee08)

Fixes of the reviews of 1f58ee08 (R3-26): a consumer counted before its hold publishes (a
subscriber switching in that publish waited for nothing), an idempotent release, `handover()`
over every namespace with a catalog of the chain in place (inline catalogs a React server render
read without a hold were lost: the browser's `{ ...options, ...payload }` replaces `catalogs`),
Vue's `useI18n()` outside a component (no hook in any build, `isLoading` a load in flight only,
its reads not a declared need), and the development diagnostic (a declared read covers its own
namespace only; the idle check runs again after the render's task — development only, 0 B in
production: its strings stay absent from the production dists, `contracts.test.ts`). One sweep
after `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1. The four rows over since lot 4c
stay over, ceilings untouched, **left failing for the owner**:

| row           | gzip B | 1f58ee08 | Δ   | budget | ceiling | increment over core-icu-cdn |
| ------------- | ------ | -------- | --- | ------ | ------- | --------------------------- |
| core-icu      | 4,532  | 4,507    | +25 | 4,449  | 4,449   | —                           |
| core-icu-cdn  | 5,018  | 4,995    | +23 | 4,960  | 4,960   | —                           |
| react-icu-cdn | 5,554  | 5,529    | +25 | 5,700  | 5,700   | +536, cap +527              |
| vue-icu-cdn   | 5,718  | 5,669    | +49 | 5,560  | 5,560   | +700, cap +600              |

Itemized (one piece reverted at a time on the finished build; gzip is not additive): the
release's once-guard +8…9 B; the hold counted before `ensure()` publishes +4…5 B; `handover()`
over `N(state.c, counts)` 0 B on these rows (`/internal`, a server path); Vue's flight-only
`isLoading` outside a component through the core's predicate (`w(state, ns, flightsOnly)`) +6 B
on vue-icu-cdn (an earlier Vue-side `ld.some()` arm cost +19 B and was dropped); the rest of
Vue's +26 B over the core's growth is `getCurrentInstance()` kept in production (hooks were
registered outside a component there) and the bound `<T>` passing its namespace as the call's.
The React binding's source changed in JSDoc only: its +25 B is the core's.

Rows that fit, re-baselined from the same sweep (budget = ceil(measured × 1.05), never above a
ceiling):

| row                     | gzip B | was   | budget | ceiling |
| ----------------------- | ------ | ----- | ------ | ------- |
| core-icu-cdn-store      | 5,185  | 5,160 | 5,445  | —       |
| core-icu-api            | 5,536  | 5,513 | 5,813  | —       |
| core-icu-devtools       | 4,985  | 4,964 | 5,017  | 5,017   |
| core-format             | 5,187  | 5,167 | 5,447  | —       |
| core-plugins            | 5,113  | 5,089 | 5,369  | —       |
| fw-react-default        | 5,034  | 5,014 | 5,286  | —       |
| fw-react-full-composite | 8,033  | 8,008 | 8,435  | —       |
| fw-vue-default          | 5,202  | 5,151 | 5,463  | —       |
| fw-vue-full-composite   | 7,907  | 7,866 | 8,303  | —       |

`core-compile` (1,862), `core-locale` (584), `core-negotiate` (496) and `core-devtools` (639) did
not move. `core-icu-devtools` is +453 B over `core-icu` (cap +500).

## 2026-10-30: lot 4c — owner accepts the growth (×1.02 ceilings)

Owner decision, 30.10.2026: the growth of lot 4c's functionality is accepted, the affected budgets
are updated by the ×1.02 rule rounded up, the clarification is stated in this documentation, and
no further optimisation is done for a few bytes. No code changed. One sweep after
`TURBO_FORCE=true pnpm build`, `node --version` v24.22.1; the other rows (`core-compile` 1,862,
`core-locale` 584, `core-negotiate` 496, `core-icu-cdn-store`, `core-icu-api`,
`core-icu-devtools`, `core-devtools`, `core-format`, `core-plugins`, the fw rows) measured
unchanged from the lot 4c fix pass and keep their baselines, budgets and ceilings.

| row                       | measured | old ceiling / cap | new ceiling / cap | budget |
| ------------------------- | -------- | ----------------- | ----------------- | ------ |
| core-icu                  | 4,532    | 4,449             | 4,623             | 4,623  |
| core-icu-cdn              | 5,018    | 4,960             | 5,119             | 5,119  |
| react-icu-cdn (row)       | 5,554    | 5,700             | 5,666             | 5,666  |
| react-icu-cdn (increment) | +536     | +527              | +547              | —      |
| vue-icu-cdn (row)         | 5,718    | 5,560             | 5,833             | 5,833  |
| vue-icu-cdn (increment)   | +700     | +600              | +714              | —      |

`react-icu-cdn`'s row was already under its 5,700 B ceiling (5,554, a lot 4b ×1.05 ceiling);
only its increment cap was over. On the owner's follow-up (2026-10-30) the row ceiling was
lowered to ceil(5,554 × 1.02) = 5,666 B as well, so every ceiling changed in lot 4c follows the
×1.02 rule (112 B headroom). Minified sizes: core-icu 9,202, core-icu-cdn 10,293,
react-icu-cdn 11,391, vue-icu-cdn 11,730.

**POLICY CLARIFICATION.** When the owner accepts growth for functionality, the affected ceiling
(and binding increment cap) is set to `ceil(measured × 1.02)`. Budgets keep the existing rule
`min(ceiling, ceil(measured × 1.05))`. No byte golfing is done to fit; ceilings are raised only by
the owner.

## 2026-10-30: lot 4c — released consumer (Vue) and missing_key; owner-approved ceilings

Two contract fixes (owner, 30.10): a Vue `useI18n(ns)` whose component released `ns` (unmount,
`KeepAlive` deactivation) no longer reads `isLoading` true with no load coming (the need is
restored in `onActivated` only: an update of the detached subtree holds nothing); and one
`missing_key` rule
for every read — a catalog of the namespace in place for the read's chain and every pair of
that chain settled (in place or failed, no load of it in flight; without a loader the catalogs
in place are complete), no catalog of the chain a development warning only (also without a
loader). The development-only `Core.d` seam is gone; `Core.tr` takes no declaration.

Owner decision (30.10, ×1.02 policy): `core-icu-devtools` ceiling 5,017 → **5,132 B**, the
`vue-icu-cdn` increment cap +714 → **+753 B**; both rows re-baselined, budgets
`min(ceiling, ceil(measured × 1.05))`. The other rows keep their baselines, budgets and
ceilings. One sweep after `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1; `pnpm size`
green.

| row                      | measured      | previous baseline | Δ         | budget / ceiling / cap  | gate |
| ------------------------ | ------------- | ----------------- | --------- | ----------------------- | ---- |
| core-icu                 | 4,574         | 4,532             | +42       | 4,623 / 4,623           | ok   |
| core-icu-cdn             | 5,058         | 5,018             | +40       | 5,119 / 5,119           | ok   |
| core-icu-devtools        | 5,031         | 4,985             | +46       | **5,132 / 5,132** (new) | ok   |
| react-icu-cdn            | 5,592         | 5,554             | +38       | 5,666 / 5,666           | ok   |
| react-icu-cdn (incr.)    | +534          | +536              | −2        | +547                    | ok   |
| vue-icu-cdn              | 5,761         | 5,718             | +43       | 5,833 / 5,833           | ok   |
| vue-icu-cdn (incr.)      | +703          | +700              | +3        | **+753** (new)          | ok   |
| fw-react-default         | 5,069         | 5,034             | +35       | 5,286                   | ok   |
| fw-react-full-composite  | 8,071         | 8,033             | +38       | 8,435                   | ok   |
| fw-vue-default           | 5,251         | 5,202             | +49       | 5,463                   | ok   |
| fw-vue-full-composite    | 7,954         | 7,907             | +47       | 8,303                   | ok   |
| core-icu-cdn-store / api | 5,226 / 5,582 | 5,185 / 5,536     | +41 / +46 | 5,445 / 5,813           | ok   |
| core-format / plugins    | 5,232 / 5,152 | 5,187 / 5,113     | +45 / +39 | 5,447 / 5,369           | ok   |

The Vue growth is the release fix (`vue-icu-cdn` 5,718 → 5,728 alone) and the core's; two
earlier variants that held in `onBeforeUpdate` during a KeepAlive activation (5,796 by vnode
identity, 5,800 by DOM connectivity) were dropped on the owner's call — public lifecycle hooks
only. The core growth is the settled-chain check (+39…+46). Minified: core-icu-devtools 10,263, vue-icu-cdn 11,824.
`core-compile` (1,862), `core-locale` (584), `core-negotiate` (496) and `core-devtools` (639) did
not move.

## 2026-10-31: lot 4d — owner-approved ceilings

Three correctness fixes on `next`: typed rich keys, the fallback chain of `useFormat()` and one
section guard for `setLocale()`, `load()` and holds, destroy paths included. Nearly all the growth
is that guard and the destroy rules (`docs/design/reentrancy.md`). The owner approved it on 31.10 under the ×1.02 policy above: each ceiling is
`ceil(measured × 1.02)`, each budget `min(ceiling, ceil(measured × 1.05))`. Increment caps are
unchanged and hold: `react-icu-cdn` +526 of +547, `vue-icu-cdn` +703 of +753, `core-icu-devtools`
+451 of +500.

One sweep after `TURBO_FORCE=1 pnpm build` at fccdd66e, `node --version` v24.22.1; `pnpm size`
green. The rows below were re-baselined; before is a sweep of the same `next` base under Node 24.

| row                     | 5158518b | now   | Δ    | budget | ceiling   |
| ----------------------- | -------- | ----- | ---- | ------ | --------- |
| core-icu                | 4,574    | 4,747 | +173 | 4,842  | **4,842** |
| core-icu-cdn            | 5,058    | 5,229 | +171 | 5,334  | **5,334** |
| core-icu-devtools       | 5,031    | 5,198 | +167 | 5,302  | **5,302** |
| react-icu-cdn           | 5,592    | 5,755 | +163 | 5,871  | **5,871** |
| vue-icu-cdn             | 5,759    | 5,932 | +173 | 6,051  | **6,051** |
| core-icu-cdn-store      | 5,226    | 5,396 | +170 | 5,666  | —         |
| core-icu-api            | 5,582    | 5,750 | +168 | 6,038  | —         |
| core-format             | 5,232    | 5,403 | +171 | 5,674  | —         |
| core-plugins            | 5,152    | 5,329 | +177 | 5,596  | —         |
| fw-react-default        | 5,069    | 5,243 | +174 | 5,506  | —         |
| fw-react-full-composite | 8,071    | 8,232 | +161 | 8,644  | —         |
| fw-vue-default          | 5,251    | 5,419 | +168 | 5,690  | —         |
| fw-vue-full-composite   | 7,964    | 8,134 | +170 | 8,541  | —         |

`core-compile` (1,862), `core-locale` (584), `core-negotiate` (496) and `core-devtools` (639) did
not move.

### 2026-10-31: the queue removed (owner decision)

The section guard named above was removed; a synchronous `setLocale()` from a loader or an abort
listener is no longer supported. Measured under Node v24.22.1 after `TURBO_FORCE=1 pnpm build`:
core-icu 4,646 (+72 from 5158518b), core-icu-cdn 5,125 (+67), core-icu-devtools 5,097 (+66),
react-icu-cdn 5,658 (+66), vue-icu-cdn 5,829 (+70), about 100 B under the table above. The ceilings,
budgets and baselines above are left as they are until the owner's final choice, so this file's
baselines are higher than the measurement for now; `pnpm size` is green with room.

### 2026-10-31: final lot 4d numbers, before the owner's choice of ceilings

The rest of the package landed (a real instance required by the formatters, a `RangeError` for an
invalid start locale or formatter override, no copy of `fallbackLocale`). Node v24.22.1, `TURBO_FORCE=1
pnpm build`: core-icu 4,644 (+70 from 5158518b), core-icu-cdn 5,123 (+65), core-icu-devtools 5,094
(+63), react-icu-cdn 5,657 (+65), vue-icu-cdn 5,828 (+69). `fw-svelte-format` now creates a real
instance; lot 5 re-baselines it. Ceilings, budgets and baselines are unchanged here.

## 2026-10-31: lot 4d final, ceilings from the final result

The owner's instruction: ceilings count from the final result, replacing the ceilings of the queue
variant recorded above. Policy at the top of this file: ceiling and increment cap =
`ceil(measured × 1.02)`, budget = `min(ceiling, ceil(measured × 1.05))`. One sweep after
`TURBO_FORCE=1 pnpm build`, `node --version` v24.22.1; `pnpm size` green. Every row below was
re-baselined from that sweep; every ceiling and cap ends at or below its old value.

| row                     | 5158518b | now   | Δ   | budget | ceiling (old → new) | cap (old → new)           |
| ----------------------- | -------- | ----- | --- | ------ | ------------------- | ------------------------- |
| core-icu                | 4,574    | 4,634 | +60 | 4,727  | 4,842 → **4,727**   | —                         |
| core-icu-cdn            | 5,058    | 5,114 | +56 | 5,217  | 5,334 → **5,217**   | —                         |
| core-icu-cdn-store      | 5,226    | 5,282 | +56 | 5,547  | —                   | —                         |
| core-icu-api            | 5,582    | 5,638 | +56 | 5,920  | —                   | —                         |
| core-icu-devtools       | 5,031    | 5,087 | +56 | 5,189  | 5,302 → **5,189**   | +500 → **+463** (at +453) |
| core-format             | 5,232    | 5,288 | +56 | 5,553  | —                   | —                         |
| core-plugins            | 5,152    | 5,217 | +65 | 5,478  | —                   | —                         |
| react-icu-cdn           | 5,592    | 5,647 | +55 | 5,760  | 5,871 → **5,760**   | +547 → **+544** (at +533) |
| fw-react-default        | 5,069    | 5,137 | +68 | 5,394  | —                   | —                         |
| fw-react-full-composite | 8,071    | 8,132 | +61 | 8,539  | —                   | —                         |
| vue-icu-cdn             | 5,759    | 5,830 | +71 | 5,947  | 6,051 → **5,947**   | +753 → **+731** (at +716) |
| fw-vue-default          | 5,251    | 5,309 | +58 | 5,575  | —                   | —                         |
| fw-vue-full-composite   | 7,964    | 8,005 | +41 | 8,406  | —                   | —                         |

`core-compile` (1,862), `core-locale` (584), `core-negotiate` (496) and `core-devtools` (639) did not
move. Pending rows are unmeasured here; `fw-svelte-format` is re-baselined in lot 5.

## 2026-10-31: lot 5, Solid and Svelte on 0.8

`@comvi/solid` and `@comvi/svelte` left MIGRATION_PENDING; their rows were unmeasured since lot 1a.
One sweep after `TURBO_FORCE=1 pnpm build`, `node --version` v24.22.1. Budgets follow the policy at the top
of this file. **The ceilings and increment caps of the two new rows are `ceil(measured × 1.02)` and are
proposals: only the owner accepts them.** No React, Vue or core row moved.

| row                      | 0.7 baseline | now   | budget | ceiling (proposed) | over core-icu-cdn (proposed cap) |
| ------------------------ | ------------ | ----- | ------ | ------------------ | -------------------------------- |
| solid-icu-cdn            | —            | 5,927 | 6,046  | **6,046**          | +813 (**+830**)                  |
| svelte-icu-cdn           | —            | 6,448 | 6,577  | **6,577**          | +1,334 (**+1,361**)              |
| fw-solid-default         | 5,409        | 5,404 | 5,675  | —                  | —                                |
| fw-solid-full-composite  | 12,914       | 8,044 | 8,447  | —                  | —                                |
| fw-svelte-default        | 7,235        | 5,949 | 6,247  | —                  | —                                |
| fw-svelte-full-composite | 13,609       | 8,510 | 8,936  | —                  | —                                |
| fw-svelte-format         | 5,692        | 5,686 | 5,971  | —                  | —                                |

For comparison, the increment is +533 on React and +716 on Vue. `fw-svelte-format` measures a real
instance, the context and `useFormat()`: the 462 B was one formatter over a plain object, which 0.8
refuses with a `TypeError`.

`scripts/size-check.mjs` compiles `*.svelte.js` as well as `.svelte` (`compileModule`; the binding's
reactive cell uses runes) and resolves with the `production` and `browser` conditions at the esbuild
level, as a production bundler does for `esm-env` (`DEV` and `BROWSER` of `@comvi/svelte`). That leaves the
figures of every other row as they were.

## 2026-11-06: lot 5 final, ceilings accepted

The owner accepted the lot 5 ceilings at `ceil(measured × 1.02)` of the final figures. Measured after
`pnpm build` on `lot5/solid-svelte` with `next` merged in (#164, the React void-element fix, and #163,
the development diagnostics), `node --version` v24.22.1. Between 10-31 and here a plain `{name}` became
text in the core and every binding (`.changeset/core-08-text-params.md`), which removed the node
pass-through and took 59–77 B off each row that compiles messages.

| row                      | 10-31 | final | budget | ceiling (accepted) | over core-icu-cdn (accepted cap) |
| ------------------------ | ----- | ----- | ------ | ------------------ | -------------------------------- |
| solid-icu-cdn            | 5,927 | 5,861 | 5,979  | **5,979**          | +811 (**+828**)                  |
| svelte-icu-cdn           | 6,448 | 6,379 | 6,507  | **6,507**          | +1,329 (**+1,356**)              |
| fw-solid-default         | 5,404 | 5,342 | 5,610  | —                  | —                                |
| fw-solid-full-composite  | 8,044 | 7,983 | 8,383  | —                  | —                                |
| fw-svelte-default        | 5,949 | 5,875 | 6,169  | —                  | —                                |
| fw-svelte-full-composite | 8,510 | 8,447 | 8,870  | —                  | —                                |
| fw-svelte-format         | 5,686 | 5,627 | 5,909  | —                  | —                                |

Framework-row budgets are `ceil(gzip × 1.05)` of the final figure. No ceiling of a core, React or Vue
row changed; their figures moved down: `core-icu-cdn` 5,114 → 5,050, `react-icu-cdn` 5,647 → 5,589
(+539 over core-icu-cdn with #164, cap +544), `vue-icu-cdn` 5,830 → 5,753 (+703, cap +731).

## 2026-11-06: lot 6a, Next on the 0.8 core

`@comvi/next` left MIGRATION_PENDING with the 0.8 recipe (`createGetI18n` + `handover()` +
`<I18nProvider payload>`). Measured after `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1.
No core, React, Vue, Solid or Svelte figure moved (the `/ssr` entry is imported by no core row). The
review fix (prototype-free maps in the client provider, plain leaves in `handover()`) is in the figures:
client 6,138 → 6,147, server 5,291 → 5,308, both within their budgets; the recorded baselines
stay the figures the budgets were set from (budget = ceil(baseline × 1.05)), nothing is raised.

| row                           | 0.7 baseline | lot 6a                 | budget        | graph                                                          |
| ----------------------------- | ------------ | ---------------------- | ------------- | -------------------------------------------------------------- |
| fw-next-client-default        | 8,209        | 6,147 (baseline 6,138) | 8,620 → 6,445 | `<I18nProvider payload>` + a `@comvi/react` component          |
| fw-next-server-default-loader | 8,329        | 5,308 (baseline 5,291) | 8,746 → 5,556 | `createGetI18n` with a loader + `handover()`                   |
| fw-next-middleware-edge       | 2,045        | 2,045                  | 2,148         | unchanged                                                      |
| fw-next-plugin-node           | 939          | 121                    | 986           | `withComvi()` without the 0.7 config alias (lot 6b adds types) |

`fw-next-root-composed`, `fw-next-root-devtools` and `fw-next-server-provider` are gone with the
package root, `createNextI18n`, `.use()` and `<ComviProvider>`. The client row is the Next client
graph of a page: against `react-icu-cdn` (5,589 B, which carries `cdn()` and no Next code) it adds the
payload provider, React's `<I18nHandover>` chunk and the routing context, and leaves out `cdn()`.

SSR payload of a real page (brief §9): the `payload` props of `<I18nProvider>` read out of the RSC
payload in the HTML (`self.__next_f`) of the production build of `test-apps/next` (Next 15.5.28;
`test-apps/next16` on Next 16.4.3 gives the same JSON bytes), `node --version` v24.22.1. JSON B is
the props object as the Flight stream carries it; gzip at level 9 of that text alone.

| page        | provider | namespace × locale                         | JSON B | gzip B |
| ----------- | -------- | ------------------------------------------ | ------ | ------ |
| `/`         | layout   | default×en                                 | 2,894  | 1,151  |
| `/uk`       | layout   | default×uk, default×en                     | 7,476  | 2,350  |
| `/ar`       | layout   | default×ar, default×en                     | 6,772  | 2,199  |
| `/admin`    | layout   | default×en                                 | 2,894  | 1,151  |
| `/admin`    | page     | default×en, admin×en                       | 302    | 215    |
| `/uk/admin` | layout   | default×uk, default×en                     | 7,476  | 2,350  |
| `/uk/admin` | page     | default×uk, default×en, admin×uk, admin×en | 595    | 347    |

The page provider's `default` catalogs are the same objects as the layout's (one load per request,
`handover()` hands a catalog over as the object the instance holds), so React's serializer writes
them once and the page payload refers to them (`"$4:props:…:catalogs:default:uk"`): the second
provider costs its own namespace only. The whole HTML of `/uk/admin` is 16,328 B (4,766 B gzip).

## 2026-11-10: lot 6a D1 nested catalogs and the audit fixes of the repeated payload (owner decisions)

Two owner decisions of 2026-11-10, measured after `TURBO_FORCE=true pnpm build`, `node --version`
v24.22.1. "Before" is lot 6a at 173f5b40. **A**: D1 alone, nested catalogs normalized at the core's
entry (`packages/core/src/flat.ts`) with a collision or an invalid leaf reported through `onError`
in every build (option 1: the ceilings it pushes over move). **B**: A plus the four audit fixes of
the repeated payload (a vanilla `Tag` typed as the rich parts — types only; a slot a handover handed
before is replaced; a `null` aborts a load of the pair in flight; a handover's locale switch keeps
the payload's failures). The owner accepted B: every affected ceiling is `ceil(B × 1.02)`, the React
increment cap `ceil(546 × 1.02)`; budgets `min(ceiling, ceil(B × 1.05))`. No other increment cap
moved: every other increment fits.

| row               | before | A     | B     | old ceiling | new ceiling | increment A / B (cap old → new)  |
| ----------------- | ------ | ----- | ----- | ----------- | ----------- | -------------------------------- |
| core-icu          | 4,632  | 4,776 | 4,879 | 4,727       | 4,977       | —                                |
| core-icu-cdn      | 5,120  | 5,269 | 5,372 | 5,217       | 5,480       | —                                |
| core-icu-devtools | 5,090  | 5,232 | 5,336 | 5,189       | 5,443       | +456 / +457 over core-icu (+463) |
| react-icu-cdn     | 5,656  | 5,805 | 5,918 | 5,760       | 6,037       | +536 / +546 (+544 → +557)        |
| vue-icu-cdn       | 5,816  | 5,965 | 6,069 | 5,947       | 6,191       | +696 / +697 (+731)               |
| solid-icu-cdn     | 5,930  | 6,074 | 6,184 | 5,979       | 6,308       | +805 / +812 (+828)               |
| svelte-icu-cdn    | 6,402  | 6,548 | 6,655 | 6,507       | 6,789       | +1,279 / +1,283 (+1,356)         |

The rows without a ceiling that B pushed over their budget are re-baselined to B, budget
`ceil(B × 1.05)`:

| row                           | before | A     | B     | old budget | new budget |
| ----------------------------- | ------ | ----- | ----- | ---------- | ---------- |
| fw-react-default              | 5,142  | 5,290 | 5,395 | 5,394      | 5,665      |
| fw-solid-default              | 5,409  | 5,552 | 5,659 | 5,610      | 5,942      |
| fw-svelte-format              | 5,692  | 5,842 | 5,946 | 5,909      | 6,244      |
| fw-next-server-default-loader | 5,373  | 5,519 | 5,623 | 5,556      | 5,905      |
| fw-next-client-default        | 6,190  | 6,338 | 6,533 | 6,445      | 6,860      |

Every other row grew within its budget and keeps its baseline. Of A over before, about +124 B is
the normalization itself and about +22 B its reporting (measured once without the `onError` report).

## 2026-11-10: lot 6a re-review fixes (owner decision)

Owner decision of 2026-11-10, measured after `TURBO_FORCE=true pnpm build`, `node --version`
v24.22.1. "Before" is B above (e47da916); "after" adds the four fixes of the re-review of f62c6d7d:
a handover remembers every slot it handed on the instance; its switch lands on the payload's locale
when the target's own catalog failed on the server; a payload's `null` caches a per-pair `Error`
(what an aborted `load(ns)` rejects with); `view()` flattens through the instance, which reports
`syntax` once per catalog object. The core grows about +83 B (core-icu 4,879 → 4,962). Measured by
taking each part out: the switch rule about 16 B, the once-per-object report cache about 26 B, the
rest the per-pair `Error` (with its marking) and the seam's `view()` call. A shared `Error` instead
saved about 23 B and still did not fit; the owner kept the fixes as built.

The ceilings and caps of the entry above do not change: every row with a ceiling fits (core-icu
4,962 ≤ 4,977; core-icu-cdn 5,456 ≤ 5,480; core-icu-devtools 5,418 ≤ 5,443, +456 over core-icu ≤
+463; react-icu-cdn 5,996 ≤ 6,037, +540 ≤ +557; vue-icu-cdn 6,150 ≤ 6,191; solid-icu-cdn 6,257 ≤
6,308; svelte-icu-cdn 6,736 ≤ 6,789). The rows without a ceiling that no longer fit are re-baselined
to the measurement, budget `ceil(after × 1.05)`:

| row                     | before | after | old budget | new budget |
| ----------------------- | ------ | ----- | ---------- | ---------- |
| core-icu-cdn-store      | 5,544  | 5,624 | 5,547      | 5,906      |
| core-icu-api            | 5,900  | 5,977 | 5,920      | 6,276      |
| core-format             | 5,547  | 5,628 | 5,553      | 5,910      |
| core-plugins            | 5,468  | 5,549 | 5,478      | 5,827      |
| fw-react-full-composite | 8,523  | 8,642 | 8,539      | 9,075      |
| fw-solid-full-composite | 8,333  | 8,406 | 8,383      | 8,827      |
| fw-svelte-default       | 6,149  | 6,230 | 6,169      | 6,542      |
| fw-vue-default          | 5,552  | 5,630 | 5,575      | 5,912      |

Every other row grew within its budget and keeps its baseline and budget.

## 2026-11-10: lot 6a model A, the CDN fallback contract, `defaultParams` (information only)

Measured after `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1. "Before" is da2ebeeb (the
re-review entry above); "after" is `feat/lot6a-payload-owner`: one ownership rule for a server
payload's slots (model A: the handed-slot history, the first-time merge and the layered-slot memo
removed; the handover's locale decision by the current payload), a CDN `fallback` that returns the
catalog itself (the `.default` unwrap removed), and the Next client provider applying the
`defaultParams` the server hands over in the same snapshot as its catalogs (`<I18nHandover defaultParams>`). Ceilings, budgets and baselines are unchanged: every row
fits its current budget (core-icu 4,974 ≤ 4,977). Rows that moved:

| row                           | before | after | delta | budget |
| ----------------------------- | ------ | ----- | ----- | ------ |
| core-compile                  | 1,790  | 1,791 | +1    | 1,956  |
| core-icu                      | 4,962  | 4,974 | +12   | 4,977  |
| core-icu-cdn                  | 5,456  | 5,445 | -11   | 5,480  |
| core-icu-cdn-store            | 5,624  | 5,614 | -10   | 5,906  |
| core-icu-api                  | 5,977  | 5,967 | -10   | 6,276  |
| core-icu-devtools             | 5,418  | 5,425 | +7    | 5,443  |
| core-format                   | 5,628  | 5,637 | +9    | 5,910  |
| core-plugins                  | 5,549  | 5,552 | +3    | 5,827  |
| react-icu-cdn                 | 5,996  | 5,989 | -7    | 6,037  |
| fw-react-default              | 5,468  | 5,486 | +18   | 5,665  |
| fw-react-full-composite       | 8,642  | 8,618 | -24   | 9,075  |
| vue-icu-cdn                   | 6,150  | 6,143 | -7    | 6,191  |
| solid-icu-cdn                 | 6,257  | 6,247 | -10   | 6,308  |
| svelte-icu-cdn                | 6,736  | 6,730 | -6    | 6,789  |
| fw-solid-default              | 5,733  | 5,750 | +17   | 5,942  |
| fw-solid-full-composite       | 8,406  | 8,396 | -10   | 8,827  |
| fw-svelte-default             | 6,230  | 6,236 | +6    | 6,542  |
| fw-svelte-full-composite      | 8,837  | 8,824 | -13   | 8,870  |
| fw-svelte-format              | 6,020  | 6,025 | +5    | 6,244  |
| fw-vue-default                | 5,630  | 5,641 | +11   | 5,912  |
| fw-vue-full-composite         | 8,370  | 8,360 | -10   | 8,406  |
| fw-next-server-default-loader | 5,698  | 5,704 | +6    | 5,905  |
| fw-next-client-default        | 6,643  | 6,662 | +19   | 6,860  |

Every other row measures as before.

## 2026-11-10: lot 6a hydration with a `null` slot and a client loader (owner decision)

Owner decision of 2026-11-10: fix the hydration mismatch and raise the ceiling it pushes over.
Scenario: a payload whose slot failed on the server (`null`) reaches the instance only through
`<I18nHandover catalogs>` at hydration, the instance has a client loader and no catalog of the
namespace's chain; the server rendered the "unavailable" branch, the hydration render read
`isLoading` true and rendered the loader (React: "Hydration failed …"). Fix: `view()` keeps the
payload's `null` pairs on the render-local state and `coming()` skips them. Measured after
`TURBO_FORCE=1 pnpm build`, `node --version` v24.22.1, twice with the same figures; "before" is
f5ec46ac. Only core-icu went over its limit: ceiling `ceil(4,984 × 1.02)` = 5,084, budget
`min(5,084, ceil(4,984 × 1.05))` = 5,084. No increment cap moved: core-icu-devtools +451 over
core-icu (cap +463), react-icu-cdn +545 (+557), vue-icu-cdn +697 (+731), solid-icu-cdn +804
(+828), svelte-icu-cdn +1,288 (+1,356).

| row                           | before | after | limit (old → new)     |
| ----------------------------- | ------ | ----- | --------------------- |
| core-icu                      | 4,974  | 4,984 | ceiling 4,977 → 5,084 |
| core-icu-cdn                  | 5,445  | 5,455 | ceiling 5,480         |
| core-icu-devtools             | 5,425  | 5,435 | ceiling 5,443         |
| react-icu-cdn                 | 5,989  | 6,000 | ceiling 6,037         |
| vue-icu-cdn                   | 6,143  | 6,152 | ceiling 6,191         |
| solid-icu-cdn                 | 6,247  | 6,259 | ceiling 6,308         |
| svelte-icu-cdn                | 6,730  | 6,743 | ceiling 6,789         |
| fw-next-server-default-loader | 5,704  | 5,712 | budget 5,905          |
| fw-next-client-default        | 6,680  | 6,723 | budget 6,860          |

Every other row moved by at most +41 B (fw-react-full-composite 8,636 → 8,677) within its budget
and keeps its baseline and budget.

## 2026-11-11: `defaultParams` removed (information only)

Owner decision of 2026-11-11: `defaultParams` and `setDefaultParams()` leave the 0.8 API. Measured
after `TURBO_FORCE=1 pnpm build`, `node --version` v24.22.1, lot 6a 559247a8 → 5e9f29c0: core-icu
4,988 → 4,912 (−76), core-icu-cdn 5,459 → 5,378 (−81), core-icu-devtools 5,440 → 5,364 (−76),
react-icu-cdn 6,004 → 5,922 (−82), vue-icu-cdn 6,156 → 6,077 (−79), solid-icu-cdn 6,263 → 6,177
(−86), svelte-icu-cdn 6,744 → 6,664 (−80), fw-react-full-composite 8,736 → 8,470 (−266),
fw-next-server-default-loader 5,800 → 5,639 (−161), fw-next-client-default 6,811 → 6,496 (−315);
every other row −69…−90 B or unchanged. Limits unchanged: the owner decides whether to lower them.

## 2026-11-10: lot 6b, `withComvi({ types })` — the plugin row is Node tooling

`withComvi({ types })` writes the typed-translations declaration while next.config loads, through
the workspace-private typegen, which the plugin inlines and imports statically. `fw-next-plugin-node`
measures that whole graph: 121 B (lot 6a, no typegen) → **11,720 B min+gz, 29,614 B min**, measured
with `pnpm size` under `node --version` v24.22.1 (the CI Node) after `TURBO_FORCE=true pnpm build`
on lot 6a at e47da916. The first measurement, before lot 6a's nested-catalog rule reached typegen,
was 11,557 B min+gz / 29,228 B min (ceiling 11,789); the difference, 163 B, came with that change. No other row moved.

The row is Node tooling, never shipped to a browser: the plugin runs from next.config and no app
or browser bundle imports it. The owner accepted the weight of a Node tool on 2026-11-10 and ruled
out code splitting for the sake of the row (measured for the decision: a dynamic `import()` reads
11,814 B in this harness, which bundles without splitting). By the owner-accepted growth rule the
ceiling is set from this final measurement, by the owner's word of 2026-11-10:

| row                 | before       | lot 6b            | ceiling                        | budget                                         |
| ------------------- | ------------ | ----------------- | ------------------------------ | ---------------------------------------------- |
| fw-next-plugin-node | 121 (b. 939) | 11,720 (29,614 m) | — → 11,955 (ceil(11,720×1.02)) | 986 → 11,955 (min(ceiling, ceil(11,720×1.05))) |

No other row's ceiling or budget changed.

## 2026-11-10: readiness scope of `useI18n()` — owner accepts the growth (two increment caps)

Owner decision 2026-11-10: the readiness-scope change (`useI18n()` flags cover `default` and the
`namespaces` option; a Vue/Solid server render of `useI18n()` waits for that set) keeps both of
its commits, and the two increment caps it overshoots are raised by the rule for owner-accepted
growth, `ceil(increment × 1.02)`, from the final measurement. No ceiling, budget or baseline moves.
Measured after `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1; "before" is 0e26dde0 (lot
6a), "after" is `feat/ready-loading-scope` with both commits.

| row           | before         | after          | old cap | new cap                   |
| ------------- | -------------- | -------------- | ------- | ------------------------- |
| react-icu-cdn | 5,989 (+544 B) | 6,012 (+567 B) | +557 B  | +579 B (ceil(567 × 1.02)) |
| solid-icu-cdn | 6,247 (+802 B) | 6,275 (+830 B) | +828 B  | +847 B (ceil(830 × 1.02)) |

Other rows the change touches (information; each within its ceiling, cap and budget):

| row                      | before | after | budget / ceiling / cap          |
| ------------------------ | ------ | ----- | ------------------------------- |
| vue-icu-cdn              | 6,143  | 6,168 | 6,191 / 6,191 / +731 (+723)     |
| svelte-icu-cdn           | 6,730  | 6,749 | 6,789 / 6,789 / +1,356 (+1,304) |
| fw-react-default         | 5,486  | 5,511 | 5,665                           |
| fw-react-full-composite  | 8,618  | 8,643 | 9,075                           |
| fw-vue-default           | 5,641  | 5,670 | 5,912                           |
| fw-vue-full-composite    | 8,360  | 8,388 | 8,406                           |
| fw-solid-default         | 5,750  | 5,773 | 5,942                           |
| fw-solid-full-composite  | 8,396  | 8,425 | 8,827                           |
| fw-svelte-default        | 6,236  | 6,259 | 6,542                           |
| fw-svelte-full-composite | 8,824  | 8,846 | 8,870                           |
| fw-next-client-default   | 6,662  | 6,685 | 6,860                           |

Every other row measures as before.

Re-measured after the rebase onto lot 6a 6454408d (the null-slot fix: core-icu 4,984 B), same
Node: react-icu-cdn 6,024 (+569 ≤ +579), solid-icu-cdn 6,286 (+831 ≤ +847), vue-icu-cdn 6,177
(+722 ≤ +731), svelte-icu-cdn 6,763 (+1,308 ≤ +1,356), fw-next-client-default 6,750 (≤ 6,860). No
cap, ceiling or budget changed.

## 2026-11-11: two Vue limits on the restacked tree (owner decision)

Owner decision of 2026-11-11. Cause: the Vue 3.5.0 native rich tag fix (#173) and the readiness
scope of `useI18n()` (#172) together; each fit alone. Measured on `feat/ready-loading-scope`
restacked on `fix/vue-native-rich-and-vanilla-tag-type` (lot 6a c499fdf0 + #173 0101c657 + #172),
`TURBO_FORCE=1 pnpm build`, `node --version` v24.22.1, two runs with the same figures. Only these
two limits change; every other row fits.

| row                   | measured                       | limit (old → new)                            |
| --------------------- | ------------------------------ | -------------------------------------------- |
| vue-icu-cdn           | 6,191 (+732 over core-icu-cdn) | increment cap +731 → +747 = ceil(732 × 1.02) |
| fw-vue-full-composite | 8,409 (18,018 min)             | budget 8,406 → 8,830 = ceil(8,409 × 1.05)    |

vue-icu-cdn's ceiling (6,191) is not changed: the row measures exactly at it. fw-vue-full-composite
has no ceiling; its baseline is the measurement above.

## 2026-11-11: lot 7, Nuxt on the 0.8 core (owner-approved ceilings)

Owner decision of 2026-11-11. The three 0.7 rows (`fw-nuxt-client-default`, `fw-nuxt-full-composite`,
`fw-nuxt-i18n` of 0.7) named entries that no longer exist (`loadMessages`, `@comvi/core/icu`,
`/loader`, `/plugins`) and are replaced by four rows of the 0.8 entries. Measured on `lot7/nuxt`
@ `7ebe639b` (the click records no cookie, form B; the server query's first value; `83831cb3`: 10,239 / 10,817; `49db80b6`: 10,231 / 10,805), `TURBO_FORCE=true pnpm build`, `node --version` v24.22.1, two runs with the same
figures. Budget = min(ceiling, ceil(measured × 1.05)), which is the ceiling for all four.

| row            | measured (min / min+gz) | ceiling = budget |
| -------------- | ----------------------- | ---------------- |
| fw-nuxt-client | 23,383 / 10,368         | 10,436           |
| fw-nuxt-server | 24,612 / 10,898         | 11,022           |
| fw-nuxt-module | 9,025 / 3,467           | 3,537            |
| fw-nuxt-i18n   | 1,190 / 716             | 731              |

`fw-nuxt-client` is the FULL graph: core + `@comvi/vue` + the Nuxt runtime (plugin, route
middleware), the routing composables, the `useFormat` formatters and the SEO helper
`useLocaleHead`, `<T>` and `<NuxtLinkLocale>`. It is not the minimal weight of an app that calls
only `t()`. `fw-nuxt-server` is for the record (no transfer cost); `fw-nuxt-module` is Node tooling.

No optimisation pass in lot 7 (owner). Recorded candidates:

- the `Accept-Language` parser (`resolveAcceptLanguage` of the vendored locale-routing) is in the
  client bundle, which never has the header: a concrete candidate for a local reduction;
- the `lang` / `dir` derivation exists twice (the plugin's `comvi.head` and `useLocaleHead()`):
  deferred to the agreed SEO lot.

API and behaviour are not changed for bytes.

## 2026-11-12: lot 7, the `fw-nuxt-client` ceiling raised (owner)

Owner decision of 2026-11-12. `<NuxtLinkLocale locale>` no longer writes the cookie on click: it
keeps its locale in memory for the navigation it starts, and the middleware records the cookie
after the switch lands (form B). An independent review on a real vue-router then required: a link
to the URL on screen switches the instance directly (the router runs no guard for a duplicate);
the target ends with its own navigation through one `afterEach` that skips a cancellation and an
`onError` for a guard that throws; it matches a redirecting route record and ignores a trailing
slash; it is read only with the cookie enabled. Together with the server's first query value the
client row moved 10,239 → 10,491 B (form B +108, the query value +21, the review fixes +123) and
no longer fit 10,436. The owner raised that ceiling only, to ceil(final measured × 1.02); the
server, module and `/i18n` ceilings stay. Measured on `lot7/nuxt` @ `cc655b4c`,
`TURBO_FORCE=true pnpm build`, `node --version` v24.22.1, two runs with the same figures.

| row            | measured (min / min+gz) | ceiling (old → new)                   | budget = min(ceiling, ceil(× 1.05)) |
| -------------- | ----------------------- | ------------------------------------- | ----------------------------------- |
| fw-nuxt-client | 23,680 / 10,491         | 10,436 → 10,701 = ceil(10,491 × 1.02) | 10,701                              |
| fw-nuxt-server | 24,877 / 11,010         | 11,022 (unchanged)                    | 11,022                              |
| fw-nuxt-module | 9,024 / 3,465           | 3,537 (unchanged)                     | 3,537                               |
| fw-nuxt-i18n   | 1,190 / 716             | 731 (unchanged)                       | 731                                 |

Closing check, `lot7/nuxt` @ `1ebff22f` (same build, Node v24.22.1, two runs): the middleware's own
redirect ends the link's target, and a link to the page on screen switches on the router's
`duplicated` report instead of a string compare, which removes code. `fw-nuxt-client` 10,491 →
**10,456** (23,658 min), `fw-nuxt-server` 11,010 → **10,977** (24,858 min); module and `/i18n`
unchanged. Ceilings unchanged (client 10,701 stays as set from 10,491).

## 2026-11-18: lot 7 PR 2, the `fw-nuxt-module` ceiling raised (owner)

Owner decision of 2026-11-18. `comvi.types` inlines the typegen generator into `dist/module.mjs`,
as `@comvi/next/plugin` does (lot 6b): no code splitting. The row moved 3,465 → 14,394 B with the
first form; the owner set the ceiling to ceil(14,394 × 1.02) = 14,682. After the review fixes (the
file follows `typesDir`; a settings error in `nuxt dev` is reported) it measures 14,417. The client,
server and `/i18n` rows are unchanged. Measured on `lot7/nuxt-typegen` @ `72dedd66`,
`TURBO_FORCE=true pnpm build`, `node --version` v24.22.1, two runs with the same figures.

| row            | measured (min / min+gz) | ceiling (old → new)                  | budget = min(ceiling, ceil(× 1.05)) |
| -------------- | ----------------------- | ------------------------------------ | ----------------------------------- |
| fw-nuxt-client | 23,895 / 10,534         | 10,701 (unchanged)                   | 10,701                              |
| fw-nuxt-server | 24,827 / 10,974         | 11,022 (unchanged)                   | 11,022                              |
| fw-nuxt-module | 37,667 / 14,417         | 3,537 → 14,682 = ceil(14,394 × 1.02) | 14,682                              |
| fw-nuxt-i18n   | 1,190 / 716             | 731 (unchanged)                      | 731                                 |

Measured once and not shipped: with the generator as a lazily imported chunk, `module.mjs` alone was
3,889 B (still over 3,537).

## 2026-11-22: B8, `getAlternates` in `@comvi/next/routing` (no row)

`getAlternates(routing, { locale, href })` lives in its own file, `routing/alternates.ts`, and runs
only in `generateMetadata`. No size fixture imports `@comvi/next/routing`, so no row can see it, and
none was added. The four Next rows read the same before and after (`fw-next-server-default-loader`
5,639, `fw-next-client-default` 6,521, `fw-next-plugin-node` 11,698, `fw-next-middleware-edge`
2,045 B min+gz); that says only that the graphs they measure are unchanged, not that an app's
client or middleware bundle stays free of the function. The gate for that is smoke scenario 10
(`scripts/test-apps-smoke/next.spec.ts`): the string `getAlternates: unknown locale` must not
appear in any chunk under `.next/static` of either Next stand, whose pages call `getAlternates`.

Its own weight, measured with `measureFixture` (this script's esbuild settings, `next` external)
on an entry that imports from `@comvi/next/routing` and re-exports, Node v24.22.1, two runs with
the same figures:

| entry                                        | min / min+gz |
| -------------------------------------------- | ------------ |
| `getAlternates` alone                        | 1,021 / 594  |
| `createGetPathname` alone                    | 912 / 532    |
| both                                         | 1,327 / 667  |
| `getAlternates` added to `createGetPathname` | +415 / +135  |

Most of the 594 B is `buildLocalizedPath` and the `pathnames` lookup, which `getPathname` and
`<Link>` already carry; the function itself is the +135 B.

## 2026-11-24: stage B of 0.8 — owner accepts the growth (P6)

Owner decision of 2026-11-24 (P6 of the 0.8 finish plan), taken once for the whole of stage B and
measured on the integrated tree, not per pull request. Ten ceilings move by the ×1.02 rule, two rows
without a ceiling get a new budget by the ×1.05 rule, and three binding increment caps move by the
×1.02 rule. No other limit is raised for headroom, and no further byte reduction is sought in these
changes. Measured on the local integration of the stage-B rows (B1, B11, B17, B3, B12, B8, B18) at
`c2e45dd8` against the stage base `79bbea72`, `node --version` v24.22.1.

What the bytes are: B12 (a never-closed opening tag is text, a closing tag closes the nearest open
tag of the same name, the depth limit of 200) is about +146 B in every graph with the ICU compiler;
B3 (the error that names two copies of `@comvi/core` and both versions) is about +26 B in core and
30–35 B more in each binding; B1 is +12 B; the two speed fixes are +1…+6 B together.

| row                      | base (min+gz) | measured (min / min+gz) | ceiling (old → new)                   | budget (old → new)                 |
| ------------------------ | ------------- | ----------------------- | ------------------------------------- | ---------------------------------- |
| core-icu                 | 4,912         | 10,474 / 5,098          | 5,084 → 5,200 = ceil(5,098 × 1.02)    | 5,084 → 5,200                      |
| core-icu-cdn             | 5,378         | 11,488 / 5,555          | 5,480 → 5,667 = ceil(5,555 × 1.02)    | 5,480 → 5,667                      |
| core-icu-devtools        | 5,364         | 11,441 / 5,539          | 5,443 → 5,650 = ceil(5,539 × 1.02)    | 5,443 → 5,650                      |
| react-icu-cdn            | 5,948         | 12,739 / 6,161          | 6,037 → 6,285 = ceil(6,161 × 1.02)    | 6,037 → 6,285                      |
| vue-icu-cdn              | 6,115         | 13,049 / 6,328          | 6,191 → 6,455 = ceil(6,328 × 1.02)    | 6,191 → 6,455                      |
| solid-icu-cdn            | 6,206         | 13,335 / 6,413          | 6,308 → 6,542 = ceil(6,413 × 1.02)    | 6,308 → 6,542                      |
| svelte-icu-cdn           | 6,691         | 14,783 / 6,903          | 6,789 → 7,042 = ceil(6,903 × 1.02)    | 6,789 → 7,042                      |
| fw-nuxt-client           | 10,534        | 24,229 / 10,735         | 10,701 → 10,950 = ceil(10,735 × 1.02) | 10,701 → 10,950                    |
| fw-nuxt-server           | 10,974        | 25,158 / 11,176         | 11,022 → 11,400 = ceil(11,176 × 1.02) | 11,022 → 11,400                    |
| fw-nuxt-module           | 14,545        | 38,348 / 14,772         | 14,682 → 15,068 = ceil(14,772 × 1.02) | 14,682 → 15,068                    |
| fw-react-default         | 5,449         | 11,666 / 5,679          | none                                  | 5,665 → 5,963 = ceil(5,679 × 1.05) |
| fw-svelte-full-composite | 8,785         | 19,752 / 8,982          | none                                  | 8,870 → 9,432 = ceil(8,982 × 1.05) |

Increment caps over `core-icu-cdn` (5,555 B):

| row           | measured increment | cap (old → new)              |
| ------------- | ------------------ | ---------------------------- |
| react-icu-cdn | +606               | 579 → 619 = ceil(606 × 1.02) |
| vue-icu-cdn   | +773               | 747 → 789 = ceil(773 × 1.02) |
| solid-icu-cdn | +858               | 847 → 876 = ceil(858 × 1.02) |

The `svelte-icu-cdn` cap (1,356; measured +1,348) and the `core-icu-devtools` cap (463; measured
+441) hold and are unchanged. Every other row is inside its limit and keeps its baseline and budget.

Accepted with the same decision: compiling a message with tags is slower (rich text about +6…+10 %,
five flat tags about +11 %, measured as ranges on a loaded machine; plain and plural messages and
rendering are unchanged). It is the cost of the one-pass tag stack of B12, paid once per message at
its first compile. This is one narrow accepted trade, not a looser performance threshold: the
standard performance A/B before the release stays.

## 2026-11-26: handled rejection with `onError` — owner accepts the growth

Owner decision of 2026-11-26, a narrow exception to the 0.8 code freeze: the SDK marks a reported
rejection of `setLocale()`/`load()` handled when the app passed `onError`; accepted by the owner
2026-11-26. The core keeps, per pair, the failure it last reported, and marks the promise it
returned only when `onError` got that failure's report. The owner approved core growth up to +68 B
min+gz and three new budgets, ceil(measured × 1.05); no other limit moves. Measured on
`fix/core-handled-rejection-with-onerror` against `origin/next` @ `2c1989db`, `pnpm build`,
`node --version` v24.22.1, two runs with the same figures.

| row                           | before (min+gz) | measured (min / min+gz) | budget (old → new)                 |
| ----------------------------- | --------------- | ----------------------- | ---------------------------------- |
| fw-solid-default              | 5,936           | 12,362 / 6,003          | 5,942 → 6,304 = ceil(6,003 × 1.05) |
| fw-vue-default                | 5,850           | 12,078 / 5,918          | 5,912 → 6,214 = ceil(5,918 × 1.05) |
| fw-next-server-default-loader | 5,876           | 12,300 / 5,935          | 5,905 → 6,232 = ceil(5,935 × 1.05) |

The core rows grow by +54…+68 B and stay inside their limits (`core-icu` 5,104 → 5,172 of 5,200,
`core-icu-cdn` 5,561 → 5,628 of 5,667, `core-icu-devtools` 5,544 → 5,607 of 5,650). A version that
marks every rejection when `onError` is set (+26 B on `core-icu`) was measured and not shipped: it
also hides rejections `onError` never heard of, and `fw-solid-default` (6 B of headroom) was red
with it too.

## 2026-11-26: three readiness booleans on `useI18n()` — owner accepts the growth (three increment caps)

Owner decision of 2026-11-26, a narrow exception to the 0.8 code freeze: `useI18n()` returns
`isReady`, `isLoading` and `isFetching`. `isFetching` is the 0.8 flag that was called `isLoading`
(a load of the component's namespaces is in flight or expected), and `isLoading` is now
`!isReady && isFetching`, the answer to "show the placeholder?". The derived field costs +16…+19 B
min+gz in each binding graph, and three binding increments go over their caps by 3–5 B. The owner
raised the three caps by the rule for owner-accepted growth, `ceil(increment × 1.02)`, from the
final measurement; the code keeps its plain form. No ceiling, budget or baseline moves. Measured
after `pnpm build`, `node --version` v24.22.1; "before" is 6c344b44 (`integration/stage-d` with
`next` @ feb71283), "after" is `feat/readiness-three-booleans` @ 00015d6b. The CI run of that
commit prints the same three increments.

| row            | before | after | increment (before → after) | cap (old → new)                    |
| -------------- | ------ | ----- | -------------------------- | ---------------------------------- |
| react-icu-cdn  | 6,234  | 6,250 | +606 → +622                | 619 → 635 = ceil(622 × 1.02)       |
| solid-icu-cdn  | 6,492  | 6,509 | +864 → +881                | 876 → 899 = ceil(881 × 1.02)       |
| svelte-icu-cdn | 6,968  | 6,987 | +1,340 → +1,359            | 1,356 → 1,387 = ceil(1,359 × 1.02) |

Other rows the change touches (information; each within its ceiling, cap and budget):

| row                      | before | after  | budget / ceiling / cap      |
| ------------------------ | ------ | ------ | --------------------------- |
| vue-icu-cdn              | 6,396  | 6,413  | 6,455 / 6,455 / +789 (+785) |
| fw-react-default         | 5,747  | 5,764  | 5,963                       |
| fw-react-full-composite  | 8,757  | 8,773  | 9,075                       |
| fw-vue-default           | 5,918  | 5,934  | 6,214                       |
| fw-vue-full-composite    | 8,596  | 8,613  | 8,830                       |
| fw-solid-default         | 6,003  | 6,022  | 6,304                       |
| fw-solid-full-composite  | 8,614  | 8,632  | 8,827                       |
| fw-svelte-default        | 6,480  | 6,501  | 6,542                       |
| fw-svelte-full-composite | 9,042  | 9,064  | 9,432                       |
| fw-next-client-default   | 6,831  | 6,847  | 6,860                       |
| fw-nuxt-client           | 10,791 | 10,809 | 10,950                      |
| fw-nuxt-server           | 11,247 | 11,263 | 11,400                      |

Every core row is byte-identical before and after (`core-icu-cdn` 5,628 B). A version with the two
expressions written twice in each binding was measured on a prototype and not shipped: it fits the
React and Svelte caps, the Solid one still needs a raise, and the code reads worse.

## 2026-11-29: the E4 fix — owner accepts the growth (one increment cap)

Owner decision of 2026-11-29, inside the approved exception E4 (`setLocale()` / `load()` return
`Promise<Error | undefined>`): two fixes the owner reproduced on the built SDK. `load(ns)` decides its
result for the locale on screen when the call was made (it read the locale at settlement), and the
failure wrapper wraps a reason with any `then` property, a getter included (promise resolution read a
`then` getter a second time). The `vue-icu-cdn` increment over `core-icu-cdn` goes over its cap by
1 B; the owner raised it by the rule for owner-accepted growth, `ceil(increment × 1.02)`, from the
final measurement. No ceiling, budget or baseline moves. Measured after `pnpm build`,
`node --version` v24.22.1; "before" is `integration/stage-d` @ b1b46a85, "after" is
`fix/e4-entry-locale-and-thenable` with both fixes.

| row         | before (min+gz) | after (min / min+gz) | increment (before → after) | cap (old → new)              |
| ----------- | --------------- | -------------------- | -------------------------- | ---------------------------- |
| vue-icu-cdn | 6,404           | 13,180 / 6,407       | +788 → +790                | 789 → 806 = ceil(790 × 1.02) |

The entry-locale fix alone measures +786; the `then` check adds the rest. Every other row and cap is
inside its limit (`core-icu-cdn` 5,616 → 5,617, `react-icu-cdn` +621 → +629 of +635,
`solid-icu-cdn` +875 → +876 of +899, `svelte-icu-cdn` +1,355 → +1,358 of +1,387,
`fw-next-client-default` 6,836 → 6,842 of 6,860).

## 2026-11-30: lot 0a (one package per framework) — provisional working ceiling

Owner's word of 2026-11-30: `fw-next-client-default` gets a provisional working ceiling of
7,116 B (was 6,860; measured 6,842 on `integration/stage-d` @ e9b93524) for the work of lot 0a
(COM-220: `@comvi/next` root export, Next provider, binding roots). This is not a final budget:
at release the ceiling is recomputed as the final measurement × 1.02. No other row moves.
`node --version` v24.22.1.

Measured at the end of lot 0a (branch `lot0/one-package`), after `pnpm build`, `node --version`
v24.22.1; "before" is `integration/stage-d` @ e9b93524 built from a clean export of that commit.
No budget, ceiling, cap or baseline moves but the two lines below.

| row                           | before | after | budget / cap                      |
| ----------------------------- | ------ | ----- | --------------------------------- |
| fw-next-client-default        | 6,842  | 6,910 | 7,116 (provisional, owner)        |
| fw-next-server-default-loader | 5,931  | 5,929 | 6,232                             |
| fw-react-root-create-only     | —      | 5,161 | 5,420 (new); +0 B over core-icu ✓ |
| react-icu-cdn                 | 6,246  | 6,240 | 6,285; +623 of +635               |
| fw-react-default              | 5,757  | 5,752 | 5,963                             |
| fw-react-full-composite       | 8,770  | 8,772 | 9,075                             |
| vue-icu-cdn                   | 6,407  | 6,404 | 6,455; +787 of +806               |
| solid-icu-cdn                 | 6,493  | 6,494 | 6,542; +877 of +899               |
| svelte-icu-cdn                | 6,975  | 6,982 | 7,042; +1,365 of +1,387           |

The row keeps the rule `budget = min(ceiling, ceil(baseline × 1.05))` that `run.test.mjs` of the
snippet gate checks for every row: the owner's provisional figure is the row's `ceilingBytes`
(7,116), its baseline is the lot's final measurement (6,533 → 6,910, 2026-11-30), so the budget is
min(7,116, 7,256) = 7,116.

The `fw-next-client-default` increment is **+68 B** (6,842 → 6,910): the payload boundary's join
of an ancestor's instance and `<I18nClientOptions>`' context read. At release its ceiling is
recomputed as the final measurement × 1.02 (6,910 × 1.02 → 7,049 today).

- **The Next rows measure the root.** `fw-next-server-default-loader` resolves `@comvi/next`
  under `react-server` (a row's own `conditions`, new in `size-check.mjs`);
  `fw-next-client-default` reaches the internal payload boundary by its published file (a row's
  `files`: a client reference, which Next follows by file path, not through `exports`).
- **New row `fw-react-root-create-only`** (brief §6): an app that imports only `createI18n` from
  the `@comvi/react` root, the code of `core-icu.ts`. Its increment over `core-icu` is capped at
  0 B, so no loader, plugin, format or binding code may reach it; budget ceil(5,161 × 1.05) =
  5,420 by the rule for a new row. Seen red with `@comvi/react`'s `sideEffects` set to `true`
  (+133 B over core-icu).
- **Not shipped: the production arm of the two-copies error.** Its smallest form (one short code,
  `E_COMVI_REACT_CONTEXT`, thrown when a hook finds no provider of its own copy) measured
  `react-icu-cdn` 6,273 B, +656 over `core-icu-cdn` against the cap +635 (+27 B over the
  branch without it). Budgets move only on the owner's word, so production keeps the old
  behaviour (a TypeError on the empty context); development names the two copies.

## 2026-11-30: lot 0c (review fixes of lot 0), Node v24.22.1

No budget moved. Measured against `ef8fa166`:

| Row                              | Before | After | Why                                                            |
| -------------------------------- | -----: | ----: | -------------------------------------------------------------- |
| fw-next-server-default-loader    |  5,929 | 5,860 | esbuild now resolves what it reaches itself with the row's     |
|                                  |        |       | conditions: `server-only` was measured as its throwing default |
|                                  |        |       | half (−74 B); the lot's own changes +5 B                       |
| fw-next-client-default           |  6,902 | 6,945 | the fixture renders `<I18nClientOptions>`, as every app does   |
| fw-solid-root-create-only (new)  |      — | 5,161 | +0 over core-icu (−2), budget ceil(5,161 × 1.05) = 5,420       |
| fw-svelte-root-create-only (new) |      — | 5,163 | +0 over core-icu, budget ceil(5,163 × 1.05) = 5,422            |

- **A row's `files` entry must be a client reference.** `size-check.mjs` refuses a file that no
  server module of its package imports by path, so `fw-next-client-default` cannot name an
  internal file by hand. Seen red with `dist/client/context.js` (imported by client modules
  only).
- **No Vue row.** `@comvi/vue`'s `createI18n` is the binding's own (the instance is also the
  Vue plugin), so an app that imports only it carries binding code: 5,557 B, +394 over
  `core-icu`. Not added with a cap it fails; the owner decides.
- Seen red: both new rows with the binding's `sideEffects` set to `true` (Solid +141 B, Svelte
  +86 B over core-icu).

## 2026-11-30: lot 0d (lifecycle of the Next client boundary), Node v24.22.1

No budget moved: every row is within its budget and ceiling. Provisional, owner 30.11.2026 —
final ceilings are set by the owner at release. Measured against `b220ac6c`:

| Row                     | Before | After | Why                                                         |
| ----------------------- | -----: | ----: | ----------------------------------------------------------- |
| fw-next-client-default  |  6,945 | 7,114 | the boundary's new lifecycle (+169; per part below)         |
| fw-react-full-composite |  8,775 | 8,818 | `<I18nHandover>`: outer-first commits and the nested `null` |
|                         |        |       | rule (+43)                                                  |

`react-icu-cdn` (no handover in its graph), `core-icu` and every other row: unchanged.

What each part costs, measured by taking that part alone out of the final code (gzip is not
additive, so the parts do not sum to the total):

| Part                                                                 | fw-next-client-default | fw-react-full-composite |
| -------------------------------------------------------------------- | ---------------------: | ----------------------: |
| a nested `null` keeps a catalog in place (`put` check + `view` keep) |                    +22 |                     +16 |
| outer-first commit order (`up()` call; `put` as the context's third) |                     +6 |                      +5 |
| `detect()` not set up (`p.name != "detect"`)                         |                    +10 |                       — |
| setup failure tears the earlier plugins down and rethrows            |                    +11 |                       — |
| each teardown in its own `try`, rethrown asynchronously              |                     +8 |                       — |
| no pinned namespace (`namespaces: []`)                               |                     +5 |                       — |
| the rest: `Joined`/`Owner` chosen on every render, the four options  |                   ~107 |                     ~22 |
| picked by name, plugins set up in an effect with their teardowns     |                        |                         |

The development-only parts (the unknown-option, `detect()` and `setLocale()` warnings, the
server provider's `loading` / `suspense` error) cost no production bytes.

## 2026-11-30: lot K1 (core runtime contracts, COM-219), Node v24.22.1

**Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.** Eleven rows
rebaselined (budget = ceil(measured × 1.05); a row with a ceiling gets the same number as its
ceiling); no increment cap moved. Measured per commit against `ee1dd24a`, min+gz bytes:

| Row                | Before | F1–F6 | D1–D7 |    C7 | Store | devtools | After |    Δ |
| ------------------ | -----: | ----: | ----: | ----: | ----: | -------: | ----: | ---: |
| core-compile       |  1,942 |     — | 1,953 |     — |     — |        — | 1,953 |  +11 |
| core-icu           |  5,163 | 5,142 | 5,251 | 5,255 |     — |        — | 5,255 |  +92 |
| core-icu-cdn       |  5,617 | 5,596 | 5,703 | 5,712 |     — |        — | 5,712 |  +95 |
| core-icu-cdn-store |  5,786 | 5,767 | 5,875 | 5,885 |     — |        — | 5,885 |  +99 |
| core-icu-api       |  6,183 | 6,162 | 6,268 | 6,276 |     — |        — | 6,276 |  +93 |
| core-icu-devtools  |  5,597 | 5,579 | 5,685 | 5,693 |     — |    5,691 | 5,691 |  +94 |
| core-devtools      |    639 |   639 |   639 |   639 |     — |      637 |   637 |   −2 |
| core-format        |  5,849 | 5,832 | 5,946 | 5,960 |     — |        — | 5,960 | +111 |
| core-plugins       |  5,739 | 5,723 | 5,829 | 5,835 |     — |        — | 5,835 |  +96 |
| react-icu-cdn      |  6,240 | 6,219 | 6,321 | 6,333 |     — |        — | 6,333 |  +93 |
| vue-icu-cdn        |  6,404 | 6,393 | 6,505 | 6,510 |     — |        — | 6,510 | +106 |
| solid-icu-cdn      |  6,494 | 6,477 | 6,583 | 6,595 |     — |        — | 6,595 | +101 |
| svelte-icu-cdn     |  6,982 | 6,964 | 7,064 | 7,072 |     — |        — | 7,072 |  +90 |
| fw-svelte-default  |  6,500 |     ? | 6,585 | 6,594 |     — |        — | 6,594 |  +94 |
| fw-svelte-format   |  6,230 |     ? | 6,317 | 6,328 |     — |        — | 6,328 |  +98 |

"—": unchanged by that commit; "?": not recorded at that commit. Every other `fw-*` row moved by
the same +85…+100 B (the core is in each) and stays under its budget, except two that shrank:
`fw-next-plugin-node` 11,926 → 11,899 and `fw-nuxt-module` 14,796 → 14,774 (D: the development
default reporter no longer keeps a module-wide set, and the type generator they carry reaches it
through the scanner).

What cost the bytes:

- **F1–F6 (a fallback is not an error): −21 B.** `fallback_used` and its report call leave the
  production graph; the development warning folds out (`__DEV__`).
- **D1–D7 (read diagnostics once per instance): +109 B on core-icu.** The per-namespace memory and
  the identity check in the reporter, and the re-arm in `ing`/`Core.f`, ≈ +86 B; an env per
  namespace so the renderer's `missing_param`/`syntax` carry `ns` (D5), +23 B (measured by
  reverting only that part: 5,228 B); `ns: x?.n` in `scanner.ts`/`cache.ts`, +11 B on
  core-compile. Measured and dropped: a `Set` per namespace with the two event codes tested by
  name (instead of an object and "a report with no key is an event"), +22 B together (5,273 B).
- **C7 (`has()` with an invalid locale): +4 B.** One shared `loc()` for `t()` and `has()`.
- **Store opaque: 0 B** (types only).
- **devtools default version: −2 B** (`VERSION` is already in the module; `"latest"` leaves).

## 2026-12-01: lot K1 review fixes, Node v24.22.1

**Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.** Against
`9ca59181` (the end of lot K1), min+gz bytes:

| Row               | Before | Items 1, 2, 3, 8, 9 | Item 5 | Item 6 | Item 4 | After |    Δ |
| ----------------- | -----: | ------------------: | -----: | -----: | -----: | ----: | ---: |
| core-icu          |  5,255 |               5,347 |  5,353 |  5,357 |      — | 5,357 | +102 |
| core-icu-cdn      |  5,712 |               5,803 |  5,809 |  5,814 |      — | 5,814 | +102 |
| core-icu-api      |  6,276 |               6,377 |  6,384 |  6,391 |  6,392 | 6,392 | +116 |
| core-icu-devtools |  5,691 |               5,786 |  5,792 |  5,797 |      — | 5,797 | +106 |
| core-plugins      |  5,835 |               5,926 |  5,933 |  5,939 |      — | 5,939 | +104 |
| react-icu-cdn     |  6,333 |               6,427 |  6,437 |  6,444 |      — | 6,444 | +111 |

Every other row that holds the core moved by the same +89…+116 B. Rebaselined (budget =
ceil(measured × 1.05), a ceiling with it): `core-icu-cdn-store` (budget 5,906 → 6,292),
`core-icu-api` (6,276 → 6,712), `fw-solid-full-composite` (8,827 → 9,293),
`fw-next-client-default` (7,116 → 7,499), `fw-nuxt-client` (10,950 → 11,537), `fw-nuxt-server`
(11,400 → 12,033). Two increment caps moved by gzip framing alone (no binding code changed):
`vue-icu-cdn` +806 → +808 over `core-icu-cdn`, `fw-svelte-root-create-only` +0 → +1 over
`core-icu` (its siblings measure +0 and −1); its budget follows its new baseline by the rule (5,422 → 5,626).

What cost the bytes (on core-icu; the per-item figures are measured by reverting only that item
from the commit that holds it, so they do not add up exactly):

- **Item 1, re-arm only on a real change of what a report depends on: +44 B** over the wide rule
  (forget the namespace on any `add()`/load/handover): each id keeps what it depends on (the read
  locale's chain or the answering slot), `arm()` walks the namespace's ids, `ing()`/`Core.f`
  re-arm only when the slot changed.
- **Item 2, production without `onError` records nothing: +1 B** (the no-op sink chosen before
  the dedupe). Making the two maps on first use instead of with the instance measured a further
  **+17 B** and is not shipped.
- **Item 3, ingestion reports outside the read dedupe** and the split of the reporter: the rest
  of the commit's +92 B with items 1, 2, 8 and 9 (not measured on its own).
- **Item 8, ids as JSON tuples: +11 B** over the comma join.
- **Item 9, one env per namespace kept while the joiner is the same: −5 B.**
- **Item 5, a view's failed pair is settled: +6 B. Item 6, `has()` reads own options: +4 B.**
- **Item 4, `api()` without Web Crypto bypasses the store: +1 B** on core-icu-api, 0 elsewhere.
- **Item 7, a non-compiling `has()`: not shipped.** Its smallest form (a finder passed to
  `look()`) measured **+33 B** (5,390 B), a separate loop +36 B, over the ~20 B the review allowed.

## 2026-11-30: lot K3 (typegen and CLI contracts), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Two Node-tooling
rows that inline `@comvi/typegen` moved; no browser row moved. Measured on `ee1dd24a` and after
each typegen commit of the lot:

| Row                 | Before | Reserved names | Tag = param | Bad response | Catalog twice |  After | Budget = ceiling        |
| ------------------- | -----: | -------------: | ----------: | -----------: | ------------: | -----: | ----------------------- |
| fw-next-plugin-node | 11,926 |           +184 |         +71 |          +21 |           +60 | 12,262 | 11,955 → 12,876 (×1.05) |
| fw-nuxt-module      | 14,796 |           +166 |         +79 |          +24 |           +63 | 15,128 | 15,068 → 15,885 (×1.05) |

- **Reserved names** (COM-214): the list of 17 names with the reason each one never reaches a
  message, and the error that names the param or tag (`emit.ts`).
- **Tag = param** (C4): the emitter's check that a tag is not also a param of its message.
- **Bad response** (C9): `PlatformError.config`, which tells a configuration error from a bad
  platform answer.
- **Catalog twice** (C1): the directory scan's error for `<locale>.json` beside
  `default/<locale>.json`.

## 2026-12-01: lot K3 review fixes, Node v24.22.1

Provisional, owner 30.11.2026. No budget moved: both rows stay under the budgets the lot K3 entry
set. Measured after each typegen commit of the review fixes, from `375a5efa`:

| Row                 | Before | Template (A3) | Wording (B8) | Error code (C10) | Project id (C13) |  After | Budget |
| ------------------- | -----: | ------------: | -----------: | ---------------: | ---------------: | -----: | -----: |
| fw-next-plugin-node | 12,262 |           +12 |          +62 |              +68 |              +31 | 12,435 | 12,876 |
| fw-nuxt-module      | 15,128 |           +12 |          +70 |              +94 |              +29 | 15,333 | 15,885 |

- **Template**: `.{extension}` read as `.json` in the directory reader.
- **Wording**: the reasons a reserved name is refused (a portability rule, `default` a future
  option).
- **Error code**: `PlatformError.code` and `.route`, read from the error answer's body.
- **Project id**: the lookup requires a positive safe integer.

## 2026-12-01: lot 0e (second review round: provider, handover, types, gates), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured against
`0e45e9e6`. Three rows would fail and are rebaselined to what was measured (budget = ceiling =
the measured size; the cap of `core-icu-devtools` to the measured increment):

| Row                    | Before | After | Budget / ceiling / cap           |
| ---------------------- | -----: | ----: | -------------------------------- |
| fw-next-client-default |  7,114 | 7,255 | 7,116 → 7,255 / 7,116 → 7,255    |
| core-devtools          |    639 |   669 | 644 → 669 / 644 → 669            |
| core-icu-devtools      |  5,597 | 5,625 | 5,650 unchanged; cap +463 → +465 |

Rows that moved within their budgets: `fw-react-full-composite` 8,818 → 9,000,
`react-icu-cdn` 6,240 → 6,249 (+9; +628 over `core-icu-cdn` within its +635 cap),
`fw-react-default` 5,752 → 5,773, `core-plugins` 5,739 → 5,745, `fw-solid-full-composite`
8,639 → 8,669, `fw-svelte-full-composite` 9,069 → 9,096, `fw-vue-full-composite` 8,606 → 8,629
(the composites carry `devtools()`: item 7), and ±1–4 B on `core-icu` (5,163 → 5,160) and the
rows built on it (the `VER` export of item 6 moves the chunking).

What each item cost, measured commit by commit (each row rebuilt from that commit's sources):

| Item                                                                     | fw-next-client-default | fw-react-full-composite | other                                    |
| ------------------------------------------------------------------------ | ---------------------: | ----------------------: | ---------------------------------------- |
| 1 a joined boundary passes its keep policy explicitly                    |                    +16 |                     +13 |                                          |
| 2 the owner's switch honours a joined page's failure of the same commit  |                    +75 |                     +77 |                                          |
| 3 a payload back to the published locale supersedes a switch in flight   |                    +40 |                     +40 |                                          |
| 4 plugins on the outermost provider only                                 |                     +3 |                       0 |                                          |
| 5 plugins set up in the commit (the handover's `useCommit`, re-exported) |                     −4 |                       0 |                                          |
| 6 `detect()` marked with `Symbol.for("comvi")`, filtered by it           |                     −4 |                      +5 | core-plugins +6, react-icu-cdn +4        |
| 7 a `devtools()` teardown clears the marking hook it set                 |                      0 |                     +28 | core-devtools +30, core-icu-devtools +28 |
| 9 a provider of the same instance keeps the handover chain               |                    +15 |                     +19 | react-icu-cdn +5, fw-react-default +15   |
| 10 (development only), 11 (types), 14 (texts)                            |                      0 |                       0 |                                          |
| total                                                                    |                   +141 |                    +182 |                                          |

Item 8 (deliver an owner's construction reports after the commit) was tried in two forms and
measured +41 B on `fw-next-client-default` (7,240 → 7,281), over the ~30 B the brief allows: not
done, the README states the limit instead.

## 2026-12-01: lot K4 (binding behaviour and Nuxt packaging), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured against
`0e45e9e6`. Three rows were rebaselined to what was measured (budget = ceiling = measured, which is
`min(ceiling, ceil(baseline × 1.05))`); every other row moved within its budget.

| Row                      | Before |  After | Why                                                                      | Budget          |
| ------------------------ | -----: | -----: | ------------------------------------------------------------------------ | --------------- |
| fw-nuxt-module           | 14,796 | 15,110 | the `comvi.namespaces` build check: reading `types.from` (+183), then    | 15,068 → 15,110 |
|                          |        |        | inline `messages` as `default`, the empty-inventory read, every unknown  |                 |
|                          |        |        | name and the two actionable messages (+131)                              |                 |
| fw-next-client-default   |  7,114 |  7,127 | React `<T>`: an own-prop check for a tag's name (`toString`) (+13)       | 7,116 → 7,127   |
| react-icu-cdn            |  6,240 |  6,254 | the same React check (+14); over core-icu-cdn +623 → +637                | cap +635 → +637 |
| fw-react-default         |  5,752 |  5,766 | the same React check (+14)                                               | unchanged       |
| fw-react-full-composite  |  8,818 |  8,832 | the same React check (+14)                                               | unchanged       |
| svelte-icu-cdn           |  6,982 |  6,991 | Svelte `<T>`: a value prop beats a `components` entry (+9)               | unchanged       |
| fw-svelte-default        |  6,500 |  6,513 | the same Svelte condition (+13)                                          | unchanged       |
| fw-svelte-full-composite |  9,069 |  9,081 | the same Svelte condition (+12)                                          | unchanged       |
| fw-vue-full-composite    |  8,606 |  8,620 | `useFormat()`: the mount flag as a `shallowRef`, no read for an explicit | unchanged       |
|                          |        |        | `now` (+14)                                                              |                 |
| fw-nuxt-client           | 10,798 | 10,813 | the same Vue change (+15)                                                | unchanged       |
| fw-nuxt-server           | 11,253 | 11,266 | the same Vue change (+13)                                                | unchanged       |

The Nuxt rows now reach the runtime files by path (`files`): `@comvi/nuxt` exports only `.` and
`./i18n`; the bytes of the same graph did not change with that.

## 2026-11-30: lot A (routing foundation, F0–F9), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Before: `ee1dd24a`
(clean install and build, `pnpm size`); after: the lot's last commit. Three rows rebaselined to
the measured value: budget = ceiling = ceil(measured × 1.05).

| Row                     | Before |  After |    Budget → new | What cost the bytes                                                                                                                                                                                                                                                                                            |
| ----------------------- | -----: | -----: | --------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-middleware-edge |  2,118 |  3,517 |   2,148 → 3,693 | `checkRoutingOptions` (unknown and later keys, nested keys, the key lists, the error constructor; production messages are codes only) +639; `validatePathnames` +510; `selectLocale`, the compiled `pathnames` table, `encodePath`, `redirectOn` +250. Over the owner's working ceiling of 3,000 for this row. |
| fw-next-client-default  |  6,945 |  7,294 |   7,116 → 7,659 | the routing provider's browser write of the cookie after a navigation lands on a prefixed URL (contract 2.4, "the client write in Next": `cookieAfterNavigation`, `writeLocaleCookie`, the cookie serializer) +335; the rest +14                                                                               |
| fw-nuxt-module          | 14,796 | 15,888 | 15,068 → 16,683 | `checkRoutingOptions` and `validatePathnames` with the full error texts, the module key list, the layer scan for `comvi.i18n` (Node tooling, not shipped to a browser)                                                                                                                                         |
| fw-nuxt-client          | 10,798 | 10,718 |       unchanged | the `from` heuristic and the `keep` bookkeeping are gone; `selectLocale` and `switchPath` added; Nuxt uses the map-free `prefixPath` (−80 net)                                                                                                                                                                 |
| fw-nuxt-server          | 11,253 | 11,191 |       unchanged | the same (−62 net)                                                                                                                                                                                                                                                                                             |

- Tried and kept: error texts in Next's production build are the code alone, the full sentence
  under the `development` condition (contract 5.12): −302 B on the edge row. The allowed-key lists
  are written out rather than spread (a spread array is kept in a bundle that does not use it):
  −101 B on the client row.
- Option the owner has (contract 2.4): if the client row's +335 B for the browser write is not
  worth it, that one row becomes named difference No. 2 ("a link that bypasses Comvi's API does not
  update the cookie in Next until the next document load").

## 2026-12-01: lot B1 (localized pathnames: the shared core), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Before: `253023e0`
(lot A merged onto the 0.8 base; `pnpm size` green on every row, so the "size after merge" step
changed nothing); after: the lot's last commit. Three rows rebaselined to the measured value:
budget = ceiling = ceil(measured × 1.05).

| Row                     | Before |  After |    Budget → new | What cost the bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | -----: | -----: | --------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-middleware-edge |  3,517 |  5,541 |   3,693 → 5,819 | validation of design note B.2 (the template parser, `shape`, `overlap`, `optional_shadow`, `unprefixed_overlap`, `dot_segment`, `segment`, `optional_not_last`, the pairwise walk): +727 (validation 506 → 1,233 by leave-one-out); the matcher (compile with pattern lists, `resolvePath` to the fixed point, `resolveHref`, `pathOf`, `canonicalOf`, `slugLocale`, `toCanonical`, `toLocalized`): +734 (497 → 1,231); the URL generator behind `prefixPath` (`finishUrl`, `prefixUse`, `impliedLocale`) +126; `selectLocale`'s `via`/`ok`/`scope` +49; the prefix seam and the suffix helper +31. Over the owner's working ceiling of 3,000 for this row. |
| fw-nuxt-server          | 11,191 | 11,404 | 11,400 → 11,975 | `prefixPath` is now `finishUrl` (+126), `selectLocale`'s `via`/`ok`/`scope` (+49), the prefix seam and the suffix helper (+31); Nuxt does not route `pathnames` yet, so no matcher or validation ships to its runtime                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| fw-nuxt-module          | 15,888 | 16,871 | 16,683 → 17,715 | the vendored validation (parser and the B.2 rules) the module runs at build time, the dev-only fix texts (Node tooling, not shipped to a browser)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| fw-nuxt-client          | 10,718 | 10,931 |       unchanged | the same three as fw-nuxt-server (+213); 19 B under the budget                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| fw-next-client-default  |  7,460 |  7,478 |       unchanged | `prefixPath` through `finishUrl` in the link helpers, net of `buildLocalizedPath` removed (+18)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

The parts are measured on the core functions each row imports (esbuild, minify, gzip level 9),
taking one part out at a time; gzip is not additive, so the parts do not sum to the row.

- Tried and kept: the fix texts of the new codes moved to a development-only table
  (`ROUTING_FIXES`, dropped with `ROUTING_ERRORS` in Next's production build) and the parser's
  per-reason texts folded into one: −287 B on the edge row. One-letter fields on the compiled map
  and the parsed path (property names are not mangled): −42 B.

## 2026-12-01: lot A, review fixes (items 1–20), Node v24.22.1

No budget moved (every row within the lot A budgets). Provisional, owner 30.11.2026 — final
ceilings are set by the owner at release. Before: `bf14d33a`; after: the review's last commit.

| Row                     | Before |  After | What moved it                                                                                                                                                                                    |
| ----------------------- | -----: | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| fw-next-middleware-edge |  3,517 |  2,561 | item 9: the option and pathnames checks run in the development build only (−1,151 measured on that change alone: 3,712 → 2,561); items 1–3 (query sync on a redirect, document-only cookie) +195 |
| fw-next-client-default  |  7,294 |  7,403 | item 4: the committed locale outside the provider, basePath, isAppNavigation, one Secure policy +99; item 15 (prefetch options forwarded) +10                                                    |
| fw-nuxt-client          | 10,718 | 10,518 | item 6: the in-memory click target and the link's click handler removed; items 1, 2, 5 added (query sync, leading `\`, the commit-time write)                                                    |
| fw-nuxt-server          | 11,191 | 10,979 | the same, and item 3 (isDocumentRequest)                                                                                                                                                         |
| fw-nuxt-module          | 15,888 | 16,093 | items 10–12: defaultLocale membership, `true` values, explicitly-off values, the runtime-config check (Node tooling)                                                                             |

The edge row (2,561) is now under the owner's working ceiling of 3,000; its JSON budget (3,693)
was left as lot A set it, for the owner to set at release.

## 2026-12-01: integration re-measure (routing integration: lot A review fixes merged onto lot B1), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured on
`routing/integration` after the merge and its semantic fixes, with every other gate green. Every
row that failed is rebaselined to its measured value: budget = ceiling = ceil(measured × 1.05);
an over-row cap that failed becomes ceil(measured increment × 1.05).

Where the bytes come from: the core, React, Vue, Solid and Svelte rows and `fw-next-plugin-node`
measure the same on the 0.8 base `cc5d798d` (built fresh in a separate checkout under the same
Node: core-icu 5,353, react-icu-cdn 6,476, fw-next-plugin-node 12,403, …), so they were already
red there and this integration adds no byte to them; the packages are unchanged by the routing
branches. `fw-next-client-default` (+473 over the base's 7,468) and `fw-nuxt-module` (+2,281 over
the base's 15,617) carry lot A's and lot B1's logged growth (entries above). The edge, Nuxt client
and Nuxt server rows pass within the budgets lot A and B1 set and are not moved.

| Row                           | Measured |    Budget → new | Cap                                         |
| ----------------------------- | -------: | --------------: | ------------------------------------------- |
| core-compile                  |    1,953 |       unchanged | —                                           |
| core-locale                   |      584 |       unchanged | —                                           |
| core-negotiate                |      498 |       unchanged | —                                           |
| core-icu                      |    5,353 |   5,200 → 5,621 | —                                           |
| core-icu-cdn                  |    5,818 |   5,667 → 6,109 | —                                           |
| core-icu-cdn-store            |    5,986 |   5,906 → 6,286 | —                                           |
| core-icu-api                  |    6,385 |   6,276 → 6,705 | —                                           |
| core-icu-devtools             |    5,820 |   5,650 → 6,111 | increment cap over core-icu +463 → +491     |
| core-devtools                 |      663 |       644 → 697 | —                                           |
| core-format                   |    6,048 |   5,910 → 6,351 | —                                           |
| core-plugins                  |    5,945 |   5,827 → 6,243 | —                                           |
| react-icu-cdn                 |    6,476 |   6,285 → 6,800 | increment cap over core-icu-cdn +637 → +691 |
| fw-react-default              |    5,987 |   5,963 → 6,287 | —                                           |
| fw-react-full-composite       |    9,219 |   9,075 → 9,680 | —                                           |
| fw-react-root-create-only     |    5,357 |   5,420 → 5,625 | increment cap over core-icu +0 → +5         |
| fw-solid-root-create-only     |    5,357 |   5,420 → 5,625 | increment cap over core-icu +0 → +5         |
| fw-svelte-root-create-only    |    5,357 |   5,422 → 5,625 | increment cap over core-icu +0 → +5         |
| vue-icu-cdn                   |    6,621 |   6,455 → 6,953 | —                                           |
| solid-icu-cdn                 |    6,704 |   6,542 → 7,040 | —                                           |
| svelte-icu-cdn                |    7,196 |   7,042 → 7,556 | —                                           |
| fw-solid-default              |    6,217 |       unchanged | —                                           |
| fw-solid-full-composite       |    8,873 |   8,827 → 9,317 | —                                           |
| fw-svelte-default             |    6,707 |   6,542 → 7,043 | —                                           |
| fw-svelte-full-composite      |    9,323 |       unchanged | —                                           |
| fw-svelte-format              |    6,426 |   6,244 → 6,748 | —                                           |
| fw-vue-default                |    6,133 |       unchanged | —                                           |
| fw-vue-full-composite         |    8,852 |   8,830 → 9,295 | —                                           |
| fw-next-server-default-loader |    6,063 |       unchanged | —                                           |
| fw-next-client-default        |    7,941 |   7,659 → 8,339 | —                                           |
| fw-next-plugin-node           |   12,403 | 11,955 → 13,024 | —                                           |
| fw-next-middleware-edge       |    3,877 |       unchanged | —                                           |
| fw-nuxt-client                |   10,926 |       unchanged | —                                           |
| fw-nuxt-server                |   11,395 |       unchanged | —                                           |
| fw-nuxt-module                |   17,898 | 17,715 → 18,793 | —                                           |
| fw-nuxt-i18n                  |      713 |       unchanged | —                                           |

## 2026-12-01: lot B1r and B1r2 (pathnames core review rounds), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured per
commit on `routing/integration` (before: `f59e8f1d`, the integration re-measure).

| Row                     | `f59e8f1d` | B1r `a689580e` | B1r2 `dc53049e` | Budget                                    |
| ----------------------- | ---------: | -------------: | --------------: | ----------------------------------------- |
| fw-next-middleware-edge |      3,877 |          3,919 |           4,031 | unchanged (5,819)                         |
| fw-nuxt-client          |     10,926 |         10,948 |          10,981 | **10,950 → 11,531** = ceil(10,981 × 1.05) |
| fw-nuxt-server          |     11,395 |         11,421 |          11,455 | unchanged (11,975)                        |
| fw-nuxt-module          |     17,898 |         18,360 |          18,649 | unchanged (18,793)                        |

What cost the bytes in `fw-nuxt-client` (+55 over `f59e8f1d`): `finishUrl` encoding TAB/CR/LF
and the locale prefix (B1r item 9, +22), the prefix joined before the leading-slash collapse
with empty/dot prefixes skipped (B1r2 item 1, +16), the case-insensitive locale prefix
`localeOf` (B1r2 item 5, +17). The Edge row: B1r items 1 (+44), 2 (+19), 6 (+11), 9 (+20), 17
(−206 net with the item 7 check made development-only); B1r2 items 1 (+20), 2 (+14), 4 (+61:
the `__proto__` parameter rule in the parser), 5 (+17). The module row: validation rules
(B1r 4, 5, 12, 15: +465; B1r2 2, 3, 4, 8: +289).

## 2026-12-01: lot B-Next and its fix round (localized pathnames in `@comvi/next`), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row                     |                                                    before |                                                                                                        after |             budget | what cost the bytes                                                                                                                                                                                                                                                                                                           |
| ----------------------- | --------------------------------------------------------: | -----------------------------------------------------------------------------------------------------------: | -----------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-middleware-edge | 3,699 (old fixture: a literal config, default conditions) | 6,632 (fixture in the documented shape: `defineRouting` from the root under `react-server`, a `[param]` map) |      5,819 → 6,964 | the fixture change itself: the server `defineRouting` and its build-time check (validator, error table) are in the Edge graph of every documented app (6,595 B at `b5a8aee6` with the core's round 2); the fix round's own code +37 (the `NEXT_PHASE` guard, the dotted-slug and displaced-key development warnings' imports) |
| fw-next-client-default  |                                        7,941 (`a689580e`) |                                                                                                        8,025 |  8,339 (unchanged) | lot B-Next +56 (the same-content map cache in `RoutingProvider` +52, +4 module order), the fix round +28 (one href normalization, the query-only object)                                                                                                                                                                      |
| fw-next-plugin-node     |                                                    12,403 |                                                                                                       12,520 | 13,024 (unchanged) | `withComvi` throws on Next's own `i18n` (+117)                                                                                                                                                                                                                                                                                |

## 2026-12-01: lot B-Next follow-up (the validator out of the Edge graph), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. The server
`defineRouting` checks during the build only where `process.env.NEXT_RUNTIME !== "edge"`. Next
inlines `NEXT_RUNTIME` in its middleware builds (probed): `"edge"` in Next 15's Edge middleware
(webpack), where the check and the validator fall out; `"nodejs"` in Next 16's Node-runtime
`proxy.ts` (Turbopack), where the check stays (dead at runtime: `NEXT_PHASE` is unset there).
Both rows build the documented app and define `NEXT_RUNTIME` as Next does.

| Row                                      | before |                                                        after |        budget |
| ---------------------------------------- | -----: | -----------------------------------------------------------: | ------------: |
| fw-next-middleware-edge (`"edge"`)       |  6,632 | 3,904 (−2,728: the check, the validator and its error table) | 6,964 → 4,100 |
| fw-next-proxy-node (`"nodejs"`, new row) |      — |                                                        6,631 |         6,963 |

## 2026-12-01: lot B1r3 (validator cost), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row            | before (`4ec3c616`) |  after | Budget                                    |
| -------------- | ------------------: | -----: | ----------------------------------------- |
| fw-nuxt-module |              18,649 | 19,111 | **18,793 → 20,067** = ceil(19,111 × 1.05) |

What cost the bytes (+462): the bucketed pair search of `validatePathnames` (an index of
records by first literal segment / exact literal text / leading parameter, the union index
over the namespaces sharing the unprefixed table, a memo of template pairs, and the
first-violation ordering that keeps the reported error unchanged). Measured on the validator
alone (esbuild, min+gz): 3,526 → 3,995 (+469). Every other row is unchanged; the Next rows do
not bundle the validator in production.

## 2026-12-01: B-Next after the core's round 3, Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row                | before | after |        budget | what cost the bytes                                                                                                                                                                                                    |
| ------------------ | -----: | ----: | ------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-proxy-node |  6,631 | 7,102 | 6,963 → 7,458 | the core's round-3 validator (indexed pair search and memo; +469 by the core's measure), which Next 16's Node proxy keeps (it never runs there); the inert link and the `""` handling of the adapter add 0 to this row |

The other Next rows did not move: edge 3,904, client 8,025, server 6,063, plugin 12,520.

## 2026-12-01: lot B-Nuxt (localized pathnames in `@comvi/nuxt`), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Before:
`a689580e` (routing integration after B1r); after: the lot's last commit. Three rows rebaselined to
the measured value: budget = ceiling = ceil(measured × 1.05).

| Row            | Before |  After |    Budget → new | What cost the bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | -----: | -----: | --------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-nuxt-client | 10,948 | 12,964 | 10,950 → 13,613 | measured cumulatively, one runtime file at a time over the base's: `useLocalePath` through the core's `formatUrl` (the compiled map, `resolveHref`, `pathOf`, the URL stages; the name table read `routeNameIn`) +1,362; the route middleware (`resolvePath` to the fixed point, decode and render locale, `samePath`, the trailing slash) +427; `useSwitchLocalePath` through the page identity (`currentPath`, params encoded once per segment) +115; `useLocaleHead` through `collectAlternates` +112. The validator is not in this graph (a gate bundles the client files and fails on `validatePathnames`) |
| fw-nuxt-server | 11,421 | 13,430 | 11,975 → 14,102 | the same files: +1,351, +433, +125, +100                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| fw-nuxt-module | 18,360 | 22,669 | 18,793 → 23,803 | the route table of design note C.1–C.3 with the pages it lists, the module's build errors and the core functions it pulls (`compilePathnames`, `formatUrl`, `intersects`, `parseTemplate`, `rootTail`, `localeFreeSegment`): +3,536 (the generator stubbed out: 19,133); the rest +773: the runtime template that waits for the pages, the `pages:routerOptions` file, the name tables of the generator without a map, validation with the Nuxt grammar and the unprefixed table, the `never` stub (Node tooling, not shipped to a browser)                                                                     |

Measured with `scripts/size-check.mjs`'s own `runSizeCheck` on the three rows, the runtime files
reverted to `a689580e` and put back one at a time (client 10,948 → 12,310 → 12,737 → 12,852 →
12,964; server 11,421 → 12,772 → 13,205 → 13,330 → 13,430). gzip is not additive across rows.

Re-measured after merging `routing/integration` @ `4ec3c616` (B1r round 2) into the lot, same rule:

| Row            | Integration `4ec3c616` | This lot after the merge |    Budget → new | Lot's cost |
| -------------- | ---------------------: | -----------------------: | --------------: | ---------: |
| fw-nuxt-client |                 10,981 |                   13,079 | 13,613 → 13,733 |     +2,098 |
| fw-nuxt-server |                 11,455 |                   13,546 | 14,102 → 14,224 |     +2,091 |
| fw-nuxt-module |                 18,649 |                   23,009 | 23,803 → 24,160 |     +4,360 |

The split per piece is the one above (measured before the merge); the merge adds the round-2
core (`localeOf`, case-insensitive `localeFreeSegment`, the `finishUrl` prefix rule, the new
checks) to what the lot's files pull in.

## 2026-12-01: lot B-Nuxt fix round (two reviews), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Every Nuxt row
rebaselined to its measured value (budget = ceiling = ceil(measured × 1.05)); two rows added: the
same graphs in an app WITH `comvi.pathnames` (`#build/comvi.pathnames` is `runtime/routing/with-map`).
The no-map rows measure `runtime/routing/no-map` (the prefix only: no matcher, no name table; the
vendored core's development test is `import.meta.dev !== false`, so error texts and work counters
fold away in production).

| Row                | Lot A (integration) | Lot B-Nuxt (`f8bb7c73`) | Fix round |    Budget → new |
| ------------------ | ------------------: | ----------------------: | --------: | --------------: |
| fw-nuxt-client     |              10,981 |                  13,079 |    11,678 | 13,733 → 12,262 |
| fw-nuxt-client-map |                   — |                       — |    13,776 |      new 14,465 |
| fw-nuxt-server     |              11,455 |                  13,546 |    12,128 | 14,224 → 12,735 |
| fw-nuxt-server-map |                   — |                       — |    14,189 |      new 14,899 |
| fw-nuxt-module     |              18,649 |                  23,009 |    26,159 | 24,160 → 27,467 |

What an app without a map still pays over lot A (+697 client), measured one runtime file at a
time over the integration runtime (before the round-3 inert link and `pathIn`): the no-map
implementation itself (naming rule read from the end, prefix-only URL helpers) about +225 (it
replaces inline code), `useLocaleHead` through `collectAlternates` (no hreflang under `never`)
+153, the middleware's verdict call +96, `useLocalePath` (locale check, named target from the
route) +64, `<NuxtLinkLocale>` locale check +19, `useSwitchLocalePath` +16; round 3 added the
inert link of `<NuxtLinkLocale>` and `pathIn` (with-map only) — about +120 on the no-map row.
The module row (+3,150 over the lot's) carries the fix round's build checks (aliases, unsupported
and root-optional pages, case-insensitive listing, page meta, early404, reruns) and the core's
round 3 (+462 on the integration branch).

## 2026-12-01: lot B-Nuxt fix round 2 (re-review), Node v24.22.1

Provisional, owner 30.11.2026. Measured after merging `routing/integration` @ `6c57c436` (the Next
adapter, lot C1's core additions); every Nuxt row rebaselined: budget = ceiling = ceil(measured ×
1.05). Also repaired: the merged JSON carried a B-Next note in the NAME of `fw-nuxt-client`
(moved back to `fw-next-client-default`'s note).

| Row                | Fix round 1 | Fix round 2 |    Budget → new |
| ------------------ | ----------: | ----------: | --------------: |
| fw-nuxt-client     |      11,678 |      11,845 | 12,262 → 12,438 |
| fw-nuxt-client-map |      13,776 |      14,473 | 14,465 → 15,197 |
| fw-nuxt-server     |      12,128 |      12,434 | 12,735 → 13,056 |
| fw-nuxt-server-map |      14,189 |      15,019 | 14,899 → 15,770 |
| fw-nuxt-module     |      26,159 |      27,548 | 27,467 → 28,926 |

What moved: the direct-entry spelling check in the middleware (request line, external
redirect), the cookie written once after the verdict, the inert link's custom slot and attribute
filter (both rows); `pathIn`'s round-trip read and the exact/decoded verdict (map rows); the
core's C1 additions on the integration branch (`unprefixedLocales`, new codes) in every row;
the module's page-meta key reader, alias rule, unreadable-page check and hook choice.

## 2026-12-01: lot C1-core (`false`, template hrefs, translated params), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. No row fails:
no budget changed. Measured per commit (`pnpm build && pnpm size`, min+gz bytes):

| Row                     | before (`b65ac531`) | A `false` | B template href | C translated params | D `never` | E gate fixes |  after | budget |
| ----------------------- | ------------------: | --------: | --------------: | ------------------: | --------: | -----------: | -----: | -----: |
| fw-next-middleware-edge |               3,904 |       +72 |              +3 |                  +1 |         0 |           +2 |  3,982 |  4,100 |
| fw-next-proxy-node      |               7,102 |      +112 |              +3 |                   0 |         0 |          +87 |  7,304 |  7,458 |
| fw-next-client-default  |               8,025 |        +1 |               0 |                   0 |         0 |            0 |  8,026 |  8,339 |
| fw-nuxt-client          |              10,982 |         0 |               0 |                   0 |         0 |            0 | 10,982 | 11,531 |
| fw-nuxt-server          |              11,455 |         0 |               0 |                  −2 |         0 |            0 | 11,453 | 11,975 |
| fw-nuxt-module          |              19,143 |       +37 |               0 |                   0 |         0 |          +94 | 19,274 | 20,067 |

What cost the bytes: A, the disabled-locale record (`null` in a page's values), the
outside-i18n flag, the `t: 1`/`t: 2` state after the fixed point, `pathIn`'s `t: 2` branch,
`pageUrl` (a page outside i18n never prefixed) and the two `false` checks of the validator;
B, the compiled grammar flag (`e`) the edge row keeps; E, the validator's pass of a page
outside i18n over every locale (`unprefixed_overlap` outside `never`) and `false_param` (the
proxy row and the Nuxt module keep the validator). The new functions of B and C
(`templateRef`, `encodeCaptures`, `pageUrl`, `localizedRef`, `alternatesOf`) are imported by
no adapter yet; measured alone (esbuild, min+gz, production `__DEV__`): +84 for B and +63 for
C over `resolvePath`/`pathIn`/`formatUrl`/`collectAlternates`. The Nuxt runtime rows do not
import the changed code yet (the adapter lots wire it).

## 2026-12-01: lot C1-core review round, Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. No row fails:
no budget changed. Measured per commit (`pnpm build && pnpm size`, min+gz bytes):

| Row                     | before (`266ae143`) | S2 (`0c1c2c85`) |  S4 | N1/N2 (`491dc948`) | after (`6cc18e4c`) | budget |
| ----------------------- | ------------------: | --------------: | --: | -----------------: | -----------------: | -----: |
| fw-next-middleware-edge |               3,982 |             +13 |  −1 |                  0 |              3,994 |  4,100 |
| fw-next-proxy-node      |               7,304 |             +11 |   0 |                +42 |              7,357 |  7,458 |
| fw-next-client-default  |               8,026 |               0 |  −1 |                  0 |              8,025 |  8,339 |
| fw-nuxt-client          |              10,982 |              +9 |   0 |                  0 |             10,991 | 11,531 |
| fw-nuxt-server          |              11,453 |              +8 |   0 |                  0 |             11,461 | 11,975 |
| fw-nuxt-module          |              19,274 |               0 |   0 |                +54 |             19,328 | 20,067 |

What cost the bytes: S2, the stage-4 prefix decision factored out of `finishUrl` into one
helper that `pageUrl` shares (every row that bundles `finishUrl`); N1/N2, the `false_overlap`
sentence and fix and the longer `false_param` sentence (the rows that keep the validator's
text: the Next proxy and the Nuxt module). S1, S3, N3/N4, N9 and the tests moved no row.

## 2026-12-01: lot C1-Nuxt (`false`, `never` + `pathnames`, params, `useLocaleParams`), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Four rows
rebaselined to the measured value (budget = ceiling = ceil(measured × 1.05)); `fw-nuxt-module`
moved within its budget. The four runtime fixtures now import `#build/comvi.pathnames`'s module
as a namespace (`import * as routing`), as the template's `export *` does, instead of listing
its exports by name (the list went stale when the routing API changed): at the lot's start that
alone is +82 / +94 / +79 / +109 B (client / client-map / server / server-map). Measured with
`runSizeCheck` on the Nuxt rows, `packages/nuxt/src` checked out at each lot commit and built
(the fixtures as at the end):

| Step (commit)                                                             |     client | client-map |     server | server-map |     module |
| ------------------------------------------------------------------------- | ---------: | ---------: | ---------: | ---------: | ---------: |
| start (`1e9bbefa`, integration 266ae143 merged)                           |     11,927 |     14,567 |     12,513 |     15,128 |     27,677 |
| A build: `false` routes, `false_nested`, core U (`642777a8`)              |          0 |          0 |          0 |          0 |       +299 |
| A middleware: t 1 / t 2, reselection, 404 (`392ded42`)                    |       +280 |       +217 |       +265 |       +210 |          0 |
| A composables/head: `routeUrl`, `alternatesOf`, inert switch (`2a05693c`) |         −3 |       +124 |         −4 |       +127 |          0 |
| B `never` + `pathnames`: slug, `___default` names (`1c96a677`)            |        +66 |       +127 |        +60 |       +131 |        +74 |
| C params: `encodeCaptures`, template form (`ec735cd0`)                    |        +53 |       +110 |        +56 |       +125 |          0 |
| C `useLocaleParams` (`0d0f0dd7`)                                          |       +150 |       +225 |       +126 |       +188 |         +7 |
| fixes from the real app (`8b6d809a`)                                      |        +34 |        +41 |        +30 |        +39 |          0 |
| core review round merged (`6d932f76`)                                     |         −2 |       +191 |        +12 |       +184 |       +332 |
| review pick-up: reselection by `pageUrl` (`d6cfbbc6`)                     |        +17 |         +8 |        +10 |        +13 |          0 |
| **end**                                                                   | **12,522** | **15,610** | **13,068** | **16,145** | **28,389** |

Budgets: client 12,438 → 13,149; client-map 15,197 → 16,391; server 13,056 → 13,722; server-map
15,770 → 16,953; module 28,926 (unchanged). An app without a map still ships no matcher (the
esbuild graph gate and the client text checks are unchanged and green); what it pays is the
middleware's 5.3 branches, `useLocaleParams` (consulted by the switch, the link and the head) and
the `alternates`/`routeUrl` seam.

After the table above (same day, same method, no budget changed):

| Step (commit)                                                                                                                                     |     client | client-map |     server | server-map |     module |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: | ---------: | ---------: | ---------: | ---------: |
| docs-snippets and smoke only (`780c749b`)                                                                                                         |     12,522 |     15,610 |     13,068 |     16,145 |     28,389 |
| core `hasUrl` merged (`fb19f8e6`)                                                                                                                 |          0 |        +26 |          0 |        +25 |        +23 |
| values validated per locale (production: no URL; development: thrown where given), inert `to=""` (`18b9f131`, with `pageUrl` for the reselection) |        +24 |       +206 |        +20 |       +193 |          0 |
| the reselection through the core's `hasUrl` instead of `pageUrl`                                                                                  |          0 |        +11 |          0 |        +15 |          0 |
| **end**                                                                                                                                           | **12,546** | **15,853** | **13,088** | **16,378** | **28,412** |

In the Nuxt graphs `pageUrl` stays (the links and the head need the URL string), so `hasUrl` adds its
own small function rather than saving the encoder: +11 / +15 B on the map rows.

## 2026-12-01: lot C1-Next (`false`, template hrefs, translated params in `@comvi/next`), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured per
commit (`packages/next/src` and `packages/locale-routing/src` of that commit, built, then
`node scripts/size-check.mjs`; min+gz bytes):

| Row                           | before (`266ae143`) | A `false` (middleware) | B navigation | E core `unprefixedLocales` | C template href | D LocaleParams | core review merge |  after |        budget |
| ----------------------------- | ------------------: | ---------------------: | -----------: | -------------------------: | --------------: | -------------: | ----------------: | -----: | ------------: |
| fw-next-middleware-edge       |               3,982 |                   +227 |            0 |                         −2 |               0 |              0 |               +12 |  4,219 | 4,100 → 4,430 |
| fw-next-proxy-node            |               7,304 |                   +230 |            0 |                         −2 |               0 |              0 |               +54 |  7,586 | 7,458 → 7,966 |
| fw-next-client-default        |               8,026 |                      0 |            0 |                          0 |               0 |            +86 |                −2 |  8,110 |         8,339 |
| fw-next-server-default-loader |               6,063 |                      0 |            0 |                          0 |               0 |              0 |                 0 |  6,063 |         6,232 |
| fw-next-plugin-node           |              12,520 |                      0 |            0 |                          0 |               0 |              0 |                 0 | 12,520 |        13,024 |

What cost the bytes: A, the middleware's 5.3 branch (the `t: 1`/`t: 2` decision before the
header and the cookie, the bypass comparison, the one reselection with `pathIn` as its `ok`, and
the `/_not-found` rewrite with its locale header); D, the client's parameter store in the
routing provider (`useSyncExternalStore`, subscribe/set) that `<LocaleParams>` and
`useSwitchLocalePath` share; the merge, the core review round (the URL-level identity rule and
the reselection's error paths). B and C add 0 to these rows because no row's fixture renders a
`<Link>`, calls the router or `getPathname` with a template (the client fixture renders the
provider only). Budgets: ceil(measured × 1.05), ceiling = budget.

After the core's review round (`56a5fff7`, merged: +0 on these rows), the middleware's
reselection follows the core runner's recipe, `ok = l => pageUrl(c, { ...routing, locales },
r, l) !== ""`, in place of `pathIn` (commit `87da38b6`):

| Row                     | before | after |        budget | what cost the bytes                                                                                                                                                                                                  |
| ----------------------- | -----: | ----: | ------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-middleware-edge |  4,219 | 4,913 | 4,430 → 5,159 | `pageUrl` brings `localizedRef` and the parameter encoder with its error paths (`routingError`) into the Edge graph, which the middleware never calls with values (+694); a core request asks for a value-free entry |
| fw-next-proxy-node      |  7,586 | 8,190 | 7,966 → 8,600 | the same (+604)                                                                                                                                                                                                      |

## 2026-12-01: lot C1-Next fix round, Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row                     | before | item 12 `hasUrl` | item 7 404 URL | other items | after |        budget |
| ----------------------- | -----: | ---------------: | -------------: | ----------: | ----: | ------------: |
| fw-next-middleware-edge |  4,913 |             −565 |            +22 |           0 | 4,370 | 5,159 → 4,589 |
| fw-next-proxy-node      |  8,190 |             −480 |            +24 |           0 | 7,734 | 8,600 → 8,121 |
| fw-next-client-default  |  8,110 |                0 |              0 |          +2 | 8,112 |         8,339 |

Item 12: the reselection asks the core's value-free `hasUrl` instead of `pageUrl`, so the Edge
graph loses `localizedRef`, the parameter encoder and its error text. Item 7: the 404 target is
built as a plain URL with the base path and the query. The client fixture renders the provider
only: the navigation items (BLOCKER, 1, 2, 5, 6, 11) add bytes no fixture measures. Budgets
lowered to ceil(measured × 1.05).

## 2026-12-01: lot C1-Nuxt fix round, Node v24.22.1

Provisional, owner 30.11.2026. Same method as the C1-Nuxt table (the Nuxt rows, `packages/nuxt/src`
at each commit, the fixtures as at the end). Four rows rebaselined (budget = ceiling =
ceil(measured × 1.05)); `fw-nuxt-module` within budget.

| Step (commit)                                                                                  |     client | client-map |     server | server-map |     module |
| ---------------------------------------------------------------------------------------------- | ---------: | ---------: | ---------: | ---------: | ---------: |
| start (`4492326a`; the integration merge `84fc8338` moved nothing)                             |     12,546 |     15,853 |     13,088 |     16,378 |     28,412 |
| S3 no `/undefined`: 404 when the rendered locale has no URL (`2083c4f7`)                       |        +11 |        +26 |        +23 |        +25 |          0 |
| S4 Accept-Language among the allowed locales (`56ef976a`)                                      |         +8 |         +8 |         +9 |         +7 |          0 |
| S8 numbers in params (`183ee849`)                                                              |          0 |        +59 |          0 |        +60 |          0 |
| S5 the reselection's followed run writes no cookie (`0a3f23f0`)                                |        +52 |        +48 |        +52 |        +52 |          0 |
| S1/S2/N4 useLocaleParams per component, any page through the router, dev re-check (`bb4df7ea`) |       +595 |       +583 |       +635 |       +624 |          0 |
| S1c parent values while active (`9da508a4`)                                                    |         +2 |         +2 |         +3 |         +2 |          0 |
| S6/S7 a nested section out of i18n (`eca2dc4c`)                                                |          0 |          0 |          0 |          0 |       +123 |
| S9 the 5.3 branch and the slug read behind `#build/comvi.pathnames` (`42a2a5d0`)               |        −17 |       +143 |        −17 |       +145 |          0 |
| N2 inert slot props (`4be74d7a`)                                                               |        +20 |        +18 |        +20 |        +20 |          0 |
| N6 no dead never records (`c00ef3c0`)                                                          |          0 |          0 |          0 |          0 |       +118 |
| N5 no cookie in the error app (`33436bf2`)                                                     |         −1 |          0 |         +6 |         +6 |          0 |
| **end**                                                                                        | **13,216** | **16,740** | **13,819** | **17,319** | **28,653** |

Budgets: client 13,149 → 13,877; client-map 16,391 → 17,577; server 13,722 → 14,510; server-map
16,953 → 18,185. What an app without a map pays for S2 (useLocaleParams off the map: the
component-bound slot, the merge over the route's params, the router resolution, the head
override): about +595 B of the +670. S9 moved the 5.3 branch out of the no-map graph (−17 B on
the no-map rows; the map rows carry it, +143/+145). The fixtures keep the namespace import: an
app's bundle keeps every export of `#build/comvi.pathnames` that a runtime file imports, which
is all of them.

After the merge of `routing/integration` @ `21763972` (Next's D2, the core's 5.7/5.9 checks):
`fw-nuxt-module` 28,653 → 28,942 (+289, the vendored core the module bundles), budget 28,926 →
30,390. The Nuxt runtime rows did not move. `fw-next-middleware-edge` (4,616 vs 4,589) and
`fw-next-proxy-node` (8,177 vs 8,121) fail on the integration branch itself (`packages/next` and
`packages/locale-routing` are identical to it): left to the Next lot.

## 2026-12-01: lot D2 (core + Next: 5.7 `trailingSlash`, 5.9 `redirectStatusCode`, 5.1 `createRedirect`, X1, X2), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured per
commit on `routing/integration` (the core and the adapter checked out at each commit, built,
`node scripts/size-check.mjs`); before = `23aebb5c`.

| Row                           | before | A core | A Next | B core | B Next |   C |  X1 | X2, D |  after |        budget |
| ----------------------------- | -----: | -----: | -----: | -----: | -----: | --: | --: | ----: | -----: | ------------: |
| fw-next-middleware-edge       |  4,370 |    +67 |    +81 |     −1 |    +99 |   0 | +21 |     0 |  4,637 | 4,589 → 4,869 |
| fw-next-proxy-node            |  7,734 |   +127 |   +172 |    +53 |    +91 |   0 | +30 |     0 |  8,207 | 8,121 → 8,618 |
| fw-next-client-default        |  8,112 |     −1 |     +1 |     −1 |      0 |   0 |   0 |     0 |  8,111 |         8,339 |
| fw-next-server-default-loader |  6,063 |      0 |      0 |      0 |      0 |   0 |   0 |     0 |  6,063 |         6,232 |
| fw-next-plugin-node           | 12,520 |      — |      — |      — |      — |   — |   — |     — | 12,520 |        13,024 |
| fw-nuxt-client                | 10,991 |        |        |        |        |     |     |       | 11,076 |        11,531 |
| fw-nuxt-server                | 11,463 |        |        |        |        |     |     |       | 11,537 |        11,975 |
| fw-nuxt-module                | 19,328 |        |        |        |        |     |     |       | 19,430 |        20,067 |
| fw-nuxt-i18n                  |    713 |        |        |        |        |     |     |       |    713 |           731 |

- A core: stage 5 of `finishUrl` (the slash policy) in every graph that finishes a URL; in the
  proxy row also `checkRoutingOptions`'s value check of `trailingSlash` and
  `ADAPTER_LATER_KEYS` (the server `defineRouting`'s build-time check stays in that bundle).
- A Next: the middleware's `locationOf` (a plain URL on the base path when the policy is set)
  and the policy on the redirect to a page outside i18n; in the proxy row also
  `checkFrameworkSlash` with the `slash_mismatch` text.
- B core: `redirectStatusCode`'s value check and `REDIRECT_STATUSES` (proxy row: the
  build-time check). B Next: `redirectStatus`, the cookie decision moved before the response,
  `dropsPrefix`.
- C: `createRedirect` is in the server build only; no fixture imports it (0 on every row).
- X1: the reselection's `candidates` (`locales.filter(ok)`) and the reader's second argument.
- Nuxt rows: measured at `23aebb5c` and at the final commit only (the vendored core: stage 5,
  the value checks, `ADAPTER_LATER_KEYS`, `redirectStatus` where reached, the two error texts);
  within budget, not rebaselined.
- `fw-next-plugin-node` was not walked per commit (the plugin is unchanged): the figure is the
  final run's.

## 2026-12-01: lot D2-Nuxt (5.7 `trailingSlash`, 5.9 `redirectStatusCode`, layers, X1), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured per
commit (`packages/nuxt/src` at each commit, `pnpm --filter @comvi/nuxt build`,
`node scripts/size-check.mjs`); start = the merge of `routing/integration` @ `cfba2c1d`
(`0c7eb630`; +85/+85/+75/+72/0 over `f8fc11ca` from the vendored core). Every row within
budget: nothing rebaselined.

| Step (commit)                                                       |     client | client-map |     server | server-map |     module |
| ------------------------------------------------------------------- | ---------: | ---------: | ---------: | ---------: | ---------: |
| start (`0c7eb630`)                                                  |     13,301 |     16,812 |     13,894 |     17,391 |     28,942 |
| X1 the reader takes the core's candidates (`21ec522b`)              |         −2 |         −3 |          0 |         −3 |          0 |
| A `trailingSlash` in every URL, settle ignores a slash (`c6d8cf77`) |        +66 |        +75 |        +70 |        +68 |       +195 |
| `""` is no URL in `localePath` (`4564623c`)                         |         +4 |         +3 |         +5 |         +3 |          0 |
| B `redirectStatus` for every redirect (`0c172eb2`)                  |        +93 |        +80 |        +92 |        +96 |        +29 |
| B a path-locale redirect defers the cookie (`82c924cd`)             |        +27 |        +17 |        +15 |        +28 |          0 |
| D layers: lookup in `_layers`, `layer_merge` (`e2a2f224`)           |          0 |          0 |          0 |          0 |       +283 |
| **end**                                                             | **13,489** | **16,984** | **14,076** | **17,583** | **29,449** |

- A (runtime): the policy threaded into every `RoutingShape` and `switchPath`, stage 5 on the
  router's URLs of `useLocaleParams`, `bare()` in `settle` (both implementations), the outside-i18n
  URL through `finishUrl`. A (module): the value check, `checkRouterSlash` and `slash_strict`.
- B (runtime): `redirectStatus` and `LocaleVia` in the middleware, the `writes` record and
  `dropsPrefix`; the deferral reuses the follow-up mark. B (module): the status value check.
- D is build-time only (module row). An app without a map pays A and B in the middleware and the
  link helpers (+188 B client), no map-only part.

## 2026-12-01: lot D2 fix round (core + Next), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured per
commit (core and adapter sources checked out at each commit, built, `size-check`); before =
`cfba2c1d`. Every row stays within its budget: nothing rebaselined.

| Row                           | before | B1, S1 |  S3 |  S2 |  S5 |  N1 | N2, N3 | gaps (dropsPrefix) |  after | budget |
| ----------------------------- | -----: | -----: | --: | --: | --: | --: | -----: | -----------------: | -----: | -----: |
| fw-next-middleware-edge       |  4,637 |      0 |   0 | +22 |   0 | +34 |      0 |                 +2 |  4,695 |  4,869 |
| fw-next-proxy-node            |  8,207 |      0 |   0 | +24 |   0 |  +9 |    +55 |                 +5 |  8,300 |  8,618 |
| fw-next-server-default-loader |  6,063 |     −4 |   0 |   0 |   0 |   0 |      0 |                  0 |  6,059 |  6,232 |
| fw-next-client-default        |  8,111 |      0 |   0 |   0 |   0 |   0 |      0 |                  0 |  8,111 |  8,339 |
| fw-nuxt-client                | 11,076 |        |     |     |     |     |        |                    | 11,085 | 11,531 |
| fw-nuxt-server                | 11,537 |        |     |     |     |     |        |                    | 11,546 | 11,975 |

- B1: the bare `next/headers` and `next/navigation` names are shorter (−4).
- S2: `keepsPrefix` in the cookie decision. N1: `REDIRECT_STATUSES.includes` in
  `redirectStatus` (Edge) and the boolean test of `trailingSlash` in `finishUrl`. N2, N3: the
  build-time check's `__NEXT_MANUAL_TRAILING_SLASH` read and the unset branch of
  `checkFrameworkSlash` (proxy row only: the check stays in that bundle). Gaps: `dropsPrefix`
  through `prefixUse`.
- S5 adds 0 to every row (no fixture renders `<Link>` or calls `getPathname`).
- Nuxt rows: at `cfba2c1d` and the final commit only (+9 each: N1 in the vendored core).

## 2026-12-01: lot D2-Nuxt fix round, Node v24.22.1

Provisional, owner 30.11.2026. Same method (per commit, `packages/nuxt/src` at each commit).
Start = `d82402a9` (13,489 / 16,984 / 14,076 / 17,583 / 29,449). All within budget; nothing
rebaselined.

| Step (commit)                                                 |     client | client-map |     server | server-map |     module |
| ------------------------------------------------------------- | ---------: | ---------: | ---------: | ---------: | ---------: |
| S2 `SET_ASIDE` off the entry (`967c43d9`)                     |          0 |          0 |          0 |          0 |         +2 |
| S1 every array option from two layers (`60e2b78d`)            |          0 |          0 |          0 |          0 |        +75 |
| N6 `getPathname("")` (`f2be258e`; no fixture imports it)      |          0 |          0 |          0 |          0 |          0 |
| N2 required `locales`/`defaultLocale` (`aec2950c`)            |          0 |          0 |          0 |          0 |        +80 |
| N7 dev-only strict warning (`f99dfccb`; folded in production) |         −1 |          0 |          0 |          0 |          0 |
| N8 the generate warning (`7049b306`)                          |          0 |          0 |          0 |          0 |       +132 |
| merge `08166c60` (vendored core: fail-safe status and slash)  |        +39 |        +39 |        +34 |        +37 |         +8 |
| mirror S2 `dropsPrefix` by the mode (`53bdb462`)              |         +3 |         −5 |        +11 |         +5 |          0 |
| mirror S5 `{ path: "" }` is no URL (`1b2b8e14`)               |        +21 |        +19 |        +19 |        +20 |          0 |
| **end**                                                       | **13,551** | **17,037** | **14,140** | **17,645** | **29,746** |

## 2026-12-01: integration glue (Nuxt takes `trailingSlash`/`redirectStatusCode` from the core), Node v24.22.1

Measured at `81d46db2` (core and Nuxt sources at that commit, built, `size-check`) and at the
glue commits. Every other row is unchanged; nothing rebaselined.

| Row                | before |  after | delta |
| ------------------ | -----: | -----: | ----: |
| fw-next-proxy-node |  8,300 |  8,284 |   −16 |
| fw-nuxt-client     | 13,551 | 13,552 |    +1 |
| fw-nuxt-server-map | 17,645 | 17,644 |    −1 |
| fw-nuxt-module     | 29,746 | 29,634 |  −112 |

- Core: `ADAPTER_LATER_KEYS` loses its `@comvi/nuxt` entry (−16 in the proxy row, which keeps
  the build-time check; ±1 in two Nuxt runtime rows from the vendored copy's compression).
- Nuxt module: `SET_ASIDE` and the module's own copy of the two value checks removed (−112).

## 2026-12-01 — lot D1-core (`routing/d1-core`), Node v24.22.1

Measured per commit with `node scripts/size-check.mjs` after building `@comvi/next` and
`@comvi/nuxt` at each commit; before = `cfba2c1d`. Every row stays within its budget: no budget
changed. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row                           | before |    A |   B |   C |   D | E + A fix |   F |  after | budget |
| ----------------------------- | -----: | ---: | --: | --: | --: | --------: | --: | -----: | -----: |
| fw-next-middleware-edge       |  4,637 |  +33 | +68 |  +5 |   0 |        +3 | +15 |  4,761 |  4,869 |
| fw-next-proxy-node            |  8,207 | +119 | +94 |  +4 |   0 |        +3 |  +9 |  8,436 |  8,618 |
| fw-next-client-default        |  8,111 |   +4 | +33 |   0 |   0 |         0 |   0 |  8,148 |  8,339 |
| fw-next-server-default-loader |  6,063 |    0 |   0 |   0 |   0 |         0 |   0 |  6,063 |  6,232 |
| fw-nuxt-client                | 11,076 |  +38 | +51 |  +7 |   0 |        +3 | +16 | 11,191 | 11,531 |
| fw-nuxt-server                | 11,537 |  +42 | +53 |  +6 |   0 |        +2 | +20 | 11,660 | 11,975 |
| fw-nuxt-module                | 19,430 |  +92 | +61 |   0 |   0 |         0 |   0 | 19,583 | 20,067 |
| fw-nuxt-i18n                  |    713 |    0 |   0 |   0 |   0 |         0 |   0 |    713 |    731 |

- A (5.11): the fourth row of `prefixUse`, `hasPrefixes`/`impliesDefault` in `selectLocale` and
  `finishUrl`; proxy and module rows also `ADAPTER_LATER_VALUES` and the per-adapter mode list
  of `checkRoutingOptions` (the build-time check).
- B (5.6): the prefix seam (`localeOf`/`prefixOf` with a map) in the parse, `finishUrl` and S2;
  proxy and module rows also `checkLocalePrefixes`' code path through `validatePathnames`'
  `prefixes` and the two error texts.
- C (5.4): only `selectLocale`'s scope as candidates; no domains code in any row (the adapters do
  not import it yet; `zero-bytes.test.ts` gates that the base Edge set carries none).
- D: 0 — alternates with domains and the `Link` header are their own module.
- E + A fix: `prefixUse` as an explicit table again (an unknown mode has no prefix).
- F: `selectLocale` skips an answer outside the host's scope.
- Item E's four bundles (core only, the Next middleware's core import + `routingPlugins`,
  `incomingOp`; esbuild min+gz, production): base 7,409; + `domains` 7,772 (+363);
  - `alternateLinks` 7,943 (+534); both 8,244 (+835).

## 2026-12-01 — lot D1-core review round, merged with integration `6f97eed9`, Node v24.22.1

Measured at the head of `routing/d1-core` after merging integration `6f97eed9` (before = the
integration glue entry above; the Next client row from the D2 fix round). The review round was
not measured per commit. Two Next rows rebaselined; provisional, owner 30.11.2026 — final
ceilings are set by the owner at release.

| Row                     | integration |     D1 | delta | budget        |
| ----------------------- | ----------: | -----: | ----: | ------------- |
| fw-next-middleware-edge |       4,695 |  4,876 |  +181 | 4,869 → 5,120 |
| fw-next-proxy-node      |       8,284 |  8,704 |  +420 | 8,618 → 9,140 |
| fw-nuxt-client          |      13,552 | 13,657 |  +105 | 13,877        |
| fw-nuxt-client-map      |      17,037 | 17,257 |  +220 | 17,577        |
| fw-nuxt-server          |      14,140 | 14,267 |  +127 | 14,510        |
| fw-nuxt-server-map      |      17,644 | 17,850 |  +206 | 18,185        |
| fw-nuxt-module          |      29,634 | 30,356 |  +722 | 30,390        |

- Edge (+181): the D1 core the base middleware reaches — `prefixUse`'s fourth row with
  `hasPrefixes`/`impliesDefault`, the prefix seam in the parse and `finishUrl`, `selectLocale`'s
  scope candidates and skip, `hasUrl`'s `dest`. No domains or header code (`zero-bytes.test.ts`).
- Proxy (+420): the same plus the build-time check of the server `defineRouting`
  (`ADAPTER_LATER_VALUES`, the per-adapter mode list, `validatePathnames`' prefix and domain
  detail texts).
- Nuxt runtime rows: the vendored core's same base code; the map rows also the prefix seam in
  the matcher's callers. Module (+722): the vendored core's build-time checks the module reaches
  (`checkRoutingOptions` with the value list, `validatePathnames`' new options).
- Item E's core-only bundles (esbuild min+gz, production): middleware base 7,567, + `domains`
  8,053 (+486, its runtime: scope, destOf, host), + `alternateLinks({ origin })` 8,169 (+602),
  both 8,612; client navigation base 4,309 (of which `routingDest` +38), + `domains` 4,805
  (+496). What a no-domains app pays for the wiring: `incomingOp` +31 and `routingPlugins` +117
  (middleware 7,419 → 7,450 → 7,567).

## 2026-12-01: lot K2 merged with release/0.8-base (cc5d798d), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Lot K2 adds **0 B**
to every row: `pnpm size` on `release/0.8-base` @ cc5d798d alone (fresh install and build, a separate
checkout) measures the same 26 rows red with the same bytes, row for row, as the merged head. K2
changes types only. The bytes come from the lots merged into the base since their own logs (K1
review fixes, 0e, K3, K4 and their integration merges); this entry does not attribute them per
element, which needs a per-lot A/B the base owner can run. Each failing row is rebaselined to what was
measured: budget = ceiling = measured (= `min(ceiling, ceil(baseline × 1.05))`), and an increment
cap to the measured increment.

| Row                        | Baseline before | Budget before | Measured | Budget / cap after                           |
| -------------------------- | --------------: | ------------: | -------: | -------------------------------------------- |
| core-icu                   |           5,098 |         5,200 |    5,353 | 5353                                         |
| core-icu-cdn               |           5,555 |         5,667 |    5,818 | 5818                                         |
| core-icu-cdn-store         |           5,624 |         5,906 |    5,986 | 5986                                         |
| core-icu-api               |           5,977 |         6,276 |    6,385 | 6385                                         |
| core-icu-devtools          |           5,539 |         5,650 |    5,820 | 5820; cap +463 -> +467 over core-icu         |
| core-devtools              |             639 |           644 |      663 | 663                                          |
| core-format                |           5,628 |         5,910 |    6,048 | 6048                                         |
| core-plugins               |           5,549 |         5,827 |    5,945 | 5945                                         |
| react-icu-cdn              |           6,161 |         6,285 |    6,476 | 6476; cap +637 -> +658 over core-icu-cdn     |
| fw-react-default           |           5,679 |         5,963 |    5,987 | 5987                                         |
| fw-react-full-composite    |           8,642 |         9,075 |    9,219 | 9219                                         |
| fw-react-root-create-only  |           5,161 |         5,420 |    5,357 | unchanged budget; cap +0 -> +4 over core-icu |
| fw-solid-root-create-only  |           5,161 |         5,420 |    5,357 | unchanged budget; cap +0 -> +4 over core-icu |
| fw-svelte-root-create-only |           5,163 |         5,422 |    5,357 | unchanged budget; cap +0 -> +4 over core-icu |
| vue-icu-cdn                |           6,328 |         6,455 |    6,621 | 6621                                         |
| solid-icu-cdn              |           6,413 |         6,542 |    6,704 | 6704                                         |
| svelte-icu-cdn             |           6,903 |         7,042 |    7,196 | 7196                                         |
| fw-solid-full-composite    |           8,406 |         8,827 |    8,873 | 8873                                         |
| fw-svelte-default          |           6,230 |         6,542 |    6,707 | 6707                                         |
| fw-svelte-format           |           5,946 |         6,244 |    6,426 | 6426                                         |
| fw-vue-full-composite      |           8,409 |         8,830 |    8,852 | 8852                                         |
| fw-next-client-default     |           7,127 |         7,127 |    7,468 | 7468                                         |
| fw-next-plugin-node        |          11,720 |        11,955 |   12,403 | 12403                                        |
| fw-nuxt-client             |          10,735 |        10,950 |   11,010 | 11010                                        |
| fw-nuxt-server             |          11,176 |        11,400 |   11,469 | 11469                                        |
| fw-nuxt-module             |          15,110 |        15,110 |   15,617 | 15617                                        |

## 2026-12-01: merge K2 (release/0.8-base @ 1d298d4e into routing/integration), Node v24.22.1

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. The budgets
file keeps the routing side's rows and shapes. `pnpm size` on the merge measures every one of the
38 rows within its budget, and the bytes (min+gz) are identical, row for row, to `pnpm size` on
`routing/integration` @ 255f0275 alone (fresh install and build in a separate checkout, since
removed): lot K2 changes types only and adds **0 B**. No row is rebaselined. The K2 entry above
records the budgets K2 set on its own line; the routing rebaselines of the same rows (budget =
ceil(measured × 1.05)) are the ones in effect.

## 2026-12-01 — lot D1-Next (prefix_and_default, localePrefixes, domains, alternateLinks in @comvi/next)

Node v24.22.1, min+gz, each commit's `packages/next/src` built over the same core. Three rows
rebaselined, two new; provisional, owner 30.11.2026 — final ceilings are set by the owner at
release.

| Row                             | 255f0275 |   A |    B |   C mw |   D | C nav |   F | E,G |    H |  final | budget         |
| ------------------------------- | -------: | --: | ---: | -----: | --: | ----: | --: | --: | ---: | -----: | -------------- |
| fw-next-client-default          |    8,202 | +35 |  +72 |   +449 |   0 |  +107 |   0 |  +6 |    0 |  8,871 | 8,339 → 9,315  |
| fw-next-middleware-edge         |    4,876 | +39 |  +45 |   +760 | +43 |    +1 |  +8 |  −1 |    0 |  5,771 | 5,120 → 6,060  |
| fw-next-proxy-node              |    8,704 | +83 | +263 | +1,108 | +44 |    +4 |  +2 |   0 | +673 | 10,881 | 9,140 → 11,426 |
| fw-next-middleware-edge-plugins |        — |     |      |        |     |       |     |     |      |  6,475 | 6,799 (new)    |
| fw-next-client-domains          |        — |     |      |        |     |       |     |     |      | 13,481 | 14,156 (new)   |

- Of C mw's growth, the core's `domains` object (computed `[BUILTIN]` key) accounts for
  client +445, Edge +418, proxy +386: once `@comvi/next` imports it (its root exports
  `domains`), the vendored core keeps it and esbuild cannot drop an object literal with a
  computed key. Measured by stubbing Next's `domains` out: client 8,420, Edge 5,354, proxy 9,822.
  The real Next 15 (webpack) and Next 16 (Turbopack) builds drop it (the smoke's zero-bytes
  check on the main apps' middleware and browser chunks); core request 5 makes esbuild drop it too.
- What a no-domains app pays for this lot without that object: client +218 (A +35, B +72, the
  destination context +111), Edge +478 (the plugin wiring: `routingPlugins`, the request info
  and scope, `customLocale`, `incomingOp`, the cross-domain branch, the origin header, the
  continued headers; A +39, B +45), proxy +1,118 + H's +673 (the build-time check the Node proxy
  keeps: `checkUse`, `routingPlugins` for `U`, `checkLocalePrefixes`, `validateDomains`, the
  options view).
- With the plugins: Edge 6,475 (+704 over the no-plugin row).

## 2026-12-01 lot D1-Nuxt (`routing/d1-nuxt`, Node v24.22.1)

Before = `255f0275` (the D1 core review round). Measured per item commit with the same fixtures
(the four rows without the new `no-hosts` import, so the columns compare); the last column is the
final head with the fixtures as committed. Provisional, owner 30.11.2026 — final ceilings are set
by the owner at release.

| Row                    | before |      A |      B |      C |      D |  D fix |  final | budget          |
| ---------------------- | -----: | -----: | -----: | -----: | -----: | -----: | -----: | --------------- |
| fw-nuxt-client         | 13,657 | 13,711 | 13,723 | 14,103 | 14,102 | 14,126 | 14,089 | 13,877 → 14,794 |
| fw-nuxt-client-map     | 17,257 | 17,329 | 17,336 | 17,635 | 17,636 | 17,661 | 17,715 | 17,577 → 18,601 |
| fw-nuxt-server         | 14,267 | 14,317 | 14,324 | 14,741 | 14,793 | 14,805 | 14,765 | 14,510 → 15,504 |
| fw-nuxt-server-map     | 17,850 | 17,917 | 17,927 | 18,263 | 18,313 | 18,329 | 18,372 | 18,185 → 19,291 |
| fw-nuxt-module         | 30,356 | 30,555 | 30,833 | 32,375 | 33,355 | 33,355 | 33,379 | 30,390 → 35,048 |
| fw-nuxt-client-domains |      — |      — |      — | 18,496 | 18,493 | 18,524 | 18,556 | new: 19,484     |
| fw-nuxt-server-domains |      — |      — |      — | 19,471 | 19,525 | 19,528 | 19,574 | new: 20,553     |

What an app WITHOUT these features pays (client row, +432 B over before; server +498 B):

- A, `prefix_and_default` (+54): `incomingOp` in the middleware, the named switch as the core's
  operation 1 (`urlIn`), `hasPrefixes` in the head.
- B, custom prefixes (+12): the prefixes passed to every prefix read (`routingOf`).
- C, domains wiring (+380 client, +417 server): `useRouting()` (the hosts template call, the
  compiled map's handle), the host scope passed to detection, the destination passed to every URL
  producer (`urlIn`, `hasUrl`, `useRouteConfig`), the cross-domain branch of the middleware and its
  external redirect, `<NuxtLinkLocale>`'s external branch, the head's absolute-URL test; of it the
  core's `pathAlternates` cost +111 client / +119 server, removed in E (`oneLocalePerUrl` only with
  domains).
- D, `alternateLinks` (−1 client, +52 server): the server branch's `continued()` call.
- D fix (+24 client, +12 server): the request mark that keeps the `Link` header off the
  middleware's own redirect.
- E: the `no-hosts` module the template re-exports, now counted in the four rows (+34 client); the
  `pathAlternates` saving (−71 client, −74 server).
- Map rows also +20: `pathOnly` from `no-map` in `with-map`.
- Module (+3,023, build time only): `checkModuleOptions` (core request R1), `checkLinks`, the
  hosts templates, `validateDomains`, `domainsUnprefixed`, `checkLocalePrefixes` and
  `alternateLinks`' check reached from the module.

With the keys on (the domains rows over the map rows): client +841 (the domains plugin's
destinations and scope, the hosts state, `routingPlugins`), server +1,202 (plus the `Link` writer).

## 2026-12-01 — D1 integration (`routing/integration`: D1-Next and D1-Nuxt merged, the core requests)

Node v24.22.1, min+gz. No row failed and no budget changed: every routing row is within its
budget, most dropped. Columns: the merge of both adapter lots (`948f81b7`), after items a–c
(`2eaccddc`: options unlocked, `use` in the routing keys, `domain_static`), after item e
(`2b050723`: the built-in plugins tree-shakeable), after item d (`c5979e2c`: the plugins' checks
in `checkUse`), final (`d63f416b`: f, g, h). Provisional, owner 30.11.2026 — final ceilings are
set by the owner at release.

| Row                             |  merge |    a–c |      e |      d |  final | budget |
| ------------------------------- | -----: | -----: | -----: | -----: | -----: | -----: |
| fw-next-client-default          |  8,871 |  8,872 |  8,426 |  8,369 |  8,369 |  9,315 |
| fw-next-middleware-edge         |  5,771 |  5,771 |  5,356 |  5,301 |  5,313 |  6,060 |
| fw-next-proxy-node              | 10,881 | 10,742 | 10,355 | 10,465 | 10,479 | 11,426 |
| fw-next-middleware-edge-plugins |  6,475 |  6,475 |  6,487 |  6,433 |  6,376 |  6,799 |
| fw-next-client-domains          | 13,481 | 13,482 | 13,042 | 12,994 | 12,994 | 14,156 |
| fw-nuxt-client                  | 14,089 | 14,089 | 14,089 |        | 14,089 | 14,794 |
| fw-nuxt-client-map              | 17,715 | 17,714 | 17,714 |        | 17,712 | 18,601 |
| fw-nuxt-client-domains          | 18,556 | 18,559 | 18,567 |        | 18,514 | 19,484 |
| fw-nuxt-server                  | 14,765 | 14,763 | 14,763 |        | 14,763 | 15,504 |
| fw-nuxt-server-map              | 18,372 | 18,372 | 18,372 |        | 18,371 | 19,291 |
| fw-nuxt-server-domains          | 19,574 | 19,574 | 19,585 |        | 19,541 | 20,553 |
| fw-nuxt-module                  | 33,379 | 33,250 | 33,262 |        | 32,274 | 35,048 |

- e: the core's `domains` value was an object literal with a computed `[BUILTIN]` key, which
  esbuild keeps (and every function it references) in each bundle of the vendored core; as a
  `/* @__PURE__ */ builtin({...})` call it is dropped where unused: client −446, Edge −415, Node
  proxy −387, client domains −440 (the browser gets the destinations as data). The rows now carry
  `absentText` (`name:"domains"`, `name:"alternateLinks"`; red on the three default Next rows
  before the change) and the Edge plugins row `presentText`.
- d: the plugins carry no `check` (client −57, Edge −55); the Node proxy keeps the build-time check,
  which now also has `checkLinkOrigin` through `checkUse` (+110).
- a–c: Next's option mask and its own `trustForwardedHost`/`domains` shape checks gone, the
  core's check has them (proxy −139); Nuxt's module drops its stand-in (−129).
- final: Next's `withOrigin` wrapper gone, the origin from the plugin's scope (Edge plugins −57).
  Nuxt's module −988 over e's column (not measured at d): from item d, the module imports
  `checkLinkOrigin` instead of calling `alternateLinks(...)`'s check, so the `Link` header code
  (`linkHeaderValue`, the alternates collection) left the module bundle (no `linkHeaderValue` in
  `dist/module.mjs` now).

## 2026-12-01 lot D1-Nuxt fix round (Node v24.22.1)

All rows within their budgets but the two new ones. Provisional, owner 30.11.2026.

| Row                          | lot head | fix round | delta | budget |
| ---------------------------- | -------: | --------: | ----: | ------ |
| fw-nuxt-client               |   14,089 |    14,172 |   +83 | 14,794 |
| fw-nuxt-client-map           |   17,715 |    17,794 |   +79 | 18,601 |
| fw-nuxt-client-domains       |   18,556 |    18,686 |  +130 | 19,484 |
| fw-nuxt-client-domains-nomap |        — |    15,169 |   new | 15,928 |
| fw-nuxt-server               |   14,765 |    14,835 |   +70 | 15,504 |
| fw-nuxt-server-map           |   18,372 |    18,454 |   +82 | 19,291 |
| fw-nuxt-server-domains       |   19,574 |    19,763 |  +189 | 20,553 |
| fw-nuxt-server-domains-nomap |        — |    17,257 |   new | 18,120 |
| fw-nuxt-module               |   33,379 |    34,246 |  +867 | 35,048 |

- Rows without domains (+70 to +83): S1, the head's off-map alternates through `finishUrl` with
  the prefix split off, and the rule that no head URL takes the request's origin with domains.
- Domains rows (+130/+189): plus the per-app memo, the `""` host and the prerender refusal in
  `use-hosts` (B1, S6, N12).
- Module (+867, build time): `checkStatic`, `checkPrerendered` and its hook (B1, S6),
  `checkPrefixHeads` (S2), `checkTrust` (N4), the origin's normalisation (N5).
- The no-map domains rows: what an app with domains and without `pathnames` ships (the zero-bytes
  move of the cross-domain branch behind the hosts template was not made: not a clean small edit).

## 2026-12-02 lot D1-Nuxt fix round merged with integration `c907d4dc` (Node v24.22.1)

No rebaseline: every row within its budget. What an app WITHOUT `domains` and `alternateLinks`
pays for the whole of D1, against the pre-D1 base `255f0275`:

| Row                | before D1 |    now |                    delta |
| ------------------ | --------: | -----: | -----------------------: |
| fw-nuxt-client     |    13,657 | 14,174 |                     +517 |
| fw-nuxt-client-map |    17,257 | 17,792 |                     +535 |
| fw-nuxt-server     |    14,267 | 14,836 |                     +569 |
| fw-nuxt-server-map |    17,850 | 18,451 |                     +601 |
| fw-nuxt-module     |    30,356 | 32,982 | +2,626 (build time only) |

With the keys on: client-domains 18,643, server-domains 19,721; without a map 15,131 and 17,217.
The integration's tree-shakeable plugin values took 43/42 B off the domains rows and the module's
plugin checks 1,264 B off the module row.

## 2026-12-02 release-review security fixes (Node v24.22.1)

Base: the review snapshot `e4eb95bb`, measured on the same machine; every row that moved. One
rebaseline: `fw-next-middleware-edge-plugins`, budget 6,799 → 7,158 = ceil(6,817 × 1.05), ceiling
= budget. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.

| Row                             | before |  after | delta |
| ------------------------------- | -----: | -----: | ----: |
| react-icu-cdn                   |  6,476 |  6,503 |   +27 |
| fw-react-default                |  5,987 |  6,017 |   +30 |
| fw-react-full-composite         |  9,219 |  9,250 |   +31 |
| fw-next-client-default          |  8,364 |  8,392 |   +28 |
| fw-next-plugin-node             | 12,520 | 12,616 |   +96 |
| fw-next-middleware-edge         |  5,425 |  5,620 |  +195 |
| fw-next-proxy-node              | 10,745 | 10,915 |  +170 |
| fw-next-middleware-edge-plugins |  6,607 |  6,817 |  +210 |
| fw-next-client-domains          | 12,998 | 13,021 |   +23 |
| fw-nuxt-client                  | 14,174 | 14,278 |  +104 |
| fw-nuxt-client-map              | 17,792 | 17,896 |  +104 |
| fw-nuxt-client-domains          | 18,643 | 18,744 |  +101 |
| fw-nuxt-client-domains-nomap    | 15,131 | 15,232 |  +101 |
| fw-nuxt-server                  | 14,836 | 14,958 |  +122 |
| fw-nuxt-server-map              | 18,451 | 18,555 |  +104 |
| fw-nuxt-server-domains          | 19,721 | 19,895 |  +174 |
| fw-nuxt-server-domains-nomap    | 17,217 | 17,398 |  +181 |
| fw-nuxt-module                  | 32,982 | 33,168 |  +186 |

- Dot segments (`cleanPath` in the core, every URL generator): measured by putting the old
  normalisation back with everything else kept: edge +101, edge-plugins +102, proxy +97,
  plugin-node +96, Next client +28; the Nuxt rows' ~+100 are the same function (vendored).
- The rest of the Next middleware rows (edge +94, edge-plugins +108, proxy +73): the production
  `link_origin` throw, `Cache-Control: private, no-store` on a visitor-decided 404, dropping a
  client's `x-comvi-locale`, and (with `alternateLinks`) the 4,096-byte bound.
- React (+27 to +31): the production `no_provider` error in place of `c is not iterable`.
- Nuxt server rows with domains (+174/+181): plus the matched configured domain in the payload
  and the Link header's matched-route rule.

## 2026-12-02 — review R fix round (routing core + Next): provisional, owner 30.11.2026

Node v24.22.1. Measured at commits of the round (`922f2fdc` start, `64c33572` after A1–B2,
`bf580f3f` after the rename, `8e8f4020` after the reselection cookie rule, `75be6f2d` after the
never-switch move, `6af54901` after C5). Provisional, owner 30.11.2026 — final ceilings are set by
the owner at release.

| row                             | before (budget) | start of round | after  | what cost the bytes                                                                                                                                                                                                                                                                                                  |
| ------------------------------- | --------------- | -------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fw-next-client-default          | 9,315           | 8,392          | 11,014 | +482 A1–B2 (not split further); +19 rename and `domains()`; +2,131 the reselection cookie rule (the routing provider resolves the landed and the previous page: the pathnames matcher and `recordsLocale` reach a client graph without `<Link>`; an app with a switcher already ships the matcher); −10 never-switch |
| fw-next-middleware-edge         | 6,060           | 5,620          | 6,267  | +457 A1–B2; +58 rename and `domains()`; +133 `recordsLocale`                                                                                                                                                                                                                                                         |
| fw-next-proxy-node              | 11,426          | 10,915         | 11,663 | +486 A1–B2; +215 rename/did-you-mean and `domains()`; +134 `recordsLocale`; −129 never-switch; +42 `trust_without_domains`                                                                                                                                                                                           |
| fw-next-middleware-edge-plugins | 7,158           | 6,817          | 7,477  | +454 A1–B2; +45 rename/`domains()`; +133 `recordsLocale`; −5 never-switch; +33 C2/C5                                                                                                                                                                                                                                 |

Budgets: ceil(measured × 1.05) — 11,565 / 6,581 / 12,247 / 7,851; ceiling = budget.

## 2026-12-02 library fix round of the release review (`release/0.8-rfix-lib`, Node v24.22.1)

Provisional, owner 30.11.2026 — final ceilings are set by the owner at release. Measured against
a build of the round's base `34fc72b5` (same Node, same harness). Five rows were over and are
re-baselined (budget = ceiling = ceil(measured × 1.05); the over-core caps = ceil(increment × 1.05)):

| Row                      | before | after | delta | over core-icu-cdn: cap before → after |
| ------------------------ | -----: | ----: | ----: | ------------------------------------- |
| react-icu-cdn            |  6,503 | 6,549 |   +46 | +691 → +753 (measured +717)           |
| vue-icu-cdn              |  6,621 | 6,668 |   +47 | +806 → +878 (measured +836)           |
| solid-icu-cdn            |  6,704 | 6,750 |   +46 | +899 → +964 (measured +918)           |
| svelte-icu-cdn           |  7,196 | 7,368 |  +172 | +1,387 → +1,613 (measured +1,536)     |
| fw-svelte-full-composite |  9,323 | 9,487 |  +164 | (no cap)                              |

What costs the bytes, measured by taking each piece out again:

- Reports name the package the app installed (`reporter()` in the core, a name set by each
  binding): core rows +2 to +4; React's own messages and its call +27 (react-icu-cdn 6,522
  without them); the other bindings about the same.
- `cdn()` removes its abort listener when a load settles: the rest of core-icu-cdn's +14 (and the
  `+14` of every row with `cdn()`).
- Svelte only, +126 (svelte-icu-cdn 7,242 without it): the development warning for an `ns` prop on
  a bound `<T>`. The harness bundles with esbuild, which does not fold `esm-env`'s `DEV` across
  modules; webpack and Vite production bundles carry none of it (bundler-matrix asserts the
  warning's text absent from every binding's production bundle). React, Vue and Solid build it
  out with `__DEV__`: 0 B there.
- `@comvi/next` rows (+28 to +164, under their budgets): the reporter name, the server stubs
  that throw for a hook or `<T>` in a Server Component (server rows), the first-child `Setup` of
  the client provider, and a signal per load in `createGetI18n`.

## 2026-12-02 — review R merge (`release/0.8-r2`): the Next client's cookie rule, provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
The core's cookie rule (`recordsLocale`) and the pathnames matcher it needs moved out of the
routing provider into a client reference of their own, `client/MapCookieRule`, which the server
`<I18nProvider>` renders beside the boundary only for a routing whose map has pages. An app
without `pathnames` loads none of it (`"segment"`, the matcher's template error code, is absent
text of the no-map row and present text of the new map row).

| row                    | before (budget) | merged tree before | after  | what moved the bytes                                                   |
| ---------------------- | --------------- | ------------------ | ------ | ---------------------------------------------------------------------- |
| fw-next-client-default | 11,565          | 11,071             | 9,069  | −2,002: the rule and the matcher leave the no-map client graph         |
| fw-next-client-map     | (new row)       | —                  | 11,151 | the no-map row + 2,082: `recordsLocale`, `currentPage` and the matcher |
| fw-next-client-domains | 14,156          | 13,947             | 13,692 | −255: the rule leaves (its `<Link>` already ships the matcher)         |

Budgets: ceil(measured × 1.05), ceiling = budget — 9,523 / 11,709; `fw-next-client-domains`
keeps its budget.

## 2026-12-02 — review R merge (`release/0.8-r2`): Nuxt rows, provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Measured by rebuilding `@comvi/nuxt` with its sources at three points: the merged tree
(`13453aea`), plus the cookie rule as the core's one call (`460c1072`), plus
`reporter("@comvi/nuxt")` (`cfa9b9f3`, final). The Nuxt branch's own last numbers (its report,
`6104f331`) are the first column.

| row                          | Nuxt branch | merged tree | + core rule | final  | budget before → after |
| ---------------------------- | ----------- | ----------- | ----------- | ------ | --------------------- |
| fw-nuxt-client               | 14,102      | 14,725      | 14,725      | 14,729 | 14,794 (kept)         |
| fw-nuxt-client-map           | 17,799      | 18,503      | 18,605      | 18,614 | 18,601 → 19,545       |
| fw-nuxt-client-domains       | 18,649      | 19,362      | 19,444      | 19,454 | 19,484 (kept)         |
| fw-nuxt-client-domains-nomap | 15,069      | 15,686      | 15,686      | 15,690 | 15,928 (kept)         |
| fw-nuxt-server               | 14,929      | 15,555      | 15,555      | 15,561 | 15,504 → 16,340       |
| fw-nuxt-server-map           | 18,601      | 19,355      | 19,429      | 19,437 | 19,291 → 20,409       |
| fw-nuxt-server-domains       | 20,022      | 20,828      | 20,913      | 20,930 | 20,553 → 21,977       |
| fw-nuxt-server-domains-nomap | 17,456      | 18,186      | 18,186      | 18,190 | 18,120 → 19,100       |
| fw-nuxt-module               | 33,295      | 34,032      | 34,032      | 34,032 | 35,048 (kept)         |
| fw-nuxt-i18n                 | 713         | 727         | 727         | 727    | 731 (kept)            |

What costs the bytes: the merge (+600 to +800, not split further) brings the library round
(reports name the package, `cdn()`'s abort listener) and the routing core round vendored into
the runtime (A1–B2, the `prefix-and-default` rename and its did-you-mean, `recordsLocale`); the
core's one cookie rule in place of the Nuxt body costs +74 to +102 B on the map rows (the core's
page identity and `destOf` hand-off); `reporter("@comvi/nuxt")` +4 to +17 B.

## 2026-12-03 — fix round 3 (`release/0.8-r3`), provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Before: `pnpm size` on a build of `cb569030`; after: the round's tip. Every row that moved:

| row                             | before | after  | Δ    | budget before → after |
| ------------------------------- | ------ | ------ | ---- | --------------------- |
| fw-next-client-map              | 11,151 | 11,913 | +762 | 11,709 → 12,509       |
| fw-nuxt-module                  | 34,032 | 34,591 | +559 | 35,048 (kept)         |
| fw-next-server-default-loader   | 6,106  | 6,242  | +136 | 6,232 → 6,555         |
| fw-next-proxy-node              | 11,663 | 11,778 | +115 | kept                  |
| fw-next-client-domains          | 13,692 | 13,806 | +114 | kept                  |
| fw-next-client-default          | 9,069  | 9,172  | +103 | kept                  |
| fw-nuxt-server-domains          | 20,930 | 21,010 | +80  | kept                  |
| fw-nuxt-client-domains          | 19,454 | 19,525 | +71  | 19,484 → 20,502       |
| fw-next-middleware-edge-plugins | 7,477  | 7,548  | +71  | kept                  |
| fw-next-middleware-edge         | 6,267  | 6,336  | +69  | kept                  |
| fw-nuxt-client-map              | 18,614 | 18,676 | +62  | kept                  |
| fw-nuxt-server-map              | 19,437 | 19,493 | +56  | kept                  |
| fw-nuxt-client                  | 14,729 | 14,771 | +42  | kept                  |
| fw-nuxt-server                  | 15,561 | 15,594 | +33  | kept                  |
| fw-nuxt-client-domains-nomap    | 15,690 | 15,722 | +32  | kept                  |
| fw-solid-default                | 6,252  | 6,283  | +31  | kept                  |
| solid-icu-cdn                   | 6,750  | 6,776  | +26  | kept                  |
| fw-solid-full-composite         | 8,920  | 8,946  | +26  | kept                  |
| fw-nuxt-server-domains-nomap    | 18,190 | 18,212 | +22  | kept                  |
| fw-svelte-format                | 6,428  | 6,449  | +21  | kept                  |
| fw-vue-full-composite           | 8,904  | 8,912  | +8   | kept                  |
| vue-icu-cdn                     | 6,668  | 6,671  | +3   | kept                  |
| fw-svelte-default               | 6,865  | 6,867  | +2   | kept                  |
| fw-vue-default                  | 6,161  | 6,163  | +2   | kept                  |
| svelte-icu-cdn                  | 7,368  | 7,367  | −1   | kept                  |
| fw-svelte-full-composite        | 9,487  | 9,482  | −5   | kept                  |

What costs the bytes (by element, not each measured alone): `fw-next-client-map` — MapCookieRule
tracks the path of every navigation and names the previous page's switch target with its
`<LocaleParams>` values, which brings the core's `localizedRef` and parameter encoder into this
graph; `fw-nuxt-module` — `domain_shared_render` judged against the page table (`pageRule`, the
page paths the module notes); `fw-next-server-default-loader` — `createGetI18n`'s `now` refusal;
the Next client and middleware rows — the unreadable-cookie guard, the path memory of the routing
provider, the core's element-wise page identity and `cleanPath`'s trailing-control encoding; the
Nuxt runtime rows — the locale on screen read at a navigation's start (the router hook on every
client navigation), the previous page's `useLocaleParams` values in the cookie rule, the vendored
core changes; Solid — the stable production `no_provider` error; Vue, Svelte — `reporter()` in
every message. Budgets of the three rows over theirs: ceil(measured × 1.05), ceiling = budget.

## 2026-12-03 — fix round 4 (`release/0.8-r4`), provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Before: `pnpm size` on a build of `29c65720`; after: the round's tip. Every row that moved:

| row                             | before | after  | Δ    | budget before → after            |
| ------------------------------- | ------ | ------ | ---- | -------------------------------- |
| fw-next-client-domains          | 13,806 | 14,229 | +423 | 14,156 → 14,941                  |
| fw-nuxt-module                  | 34,591 | 34,785 | +194 | kept                             |
| fw-next-client-map              | 11,912 | 12,101 | +189 | kept                             |
| fw-nuxt-server-domains          | 21,010 | 21,170 | +160 | kept                             |
| fw-nuxt-client-map              | 18,676 | 18,821 | +145 | kept                             |
| fw-nuxt-client                  | 14,771 | 14,915 | +144 | 14,794 → 15,661                  |
| fw-nuxt-server-domains-nomap    | 18,212 | 18,353 | +141 | kept                             |
| fw-nuxt-client-domains          | 19,525 | 19,663 | +138 | kept                             |
| fw-nuxt-server-map              | 19,493 | 19,631 | +138 | kept                             |
| fw-nuxt-server                  | 15,594 | 15,729 | +135 | kept                             |
| fw-nuxt-client-domains-nomap    | 15,722 | 15,856 | +134 | kept                             |
| fw-next-proxy-node              | 11,778 | 11,885 | +107 | kept                             |
| fw-next-client-default          | 9,172  | 9,273  | +101 | kept                             |
| fw-next-middleware-edge         | 6,336  | 6,398  | +62  | kept                             |
| fw-next-middleware-edge-plugins | 7,548  | 7,608  | +60  | kept                             |
| fw-svelte-full-composite        | 9,482  | 9,540  | +58  | kept                             |
| solid-icu-cdn                   | 6,776  | 6,828  | +52  | 7,088 → 7,170; cap +964 → +1,029 |
| svelte-icu-cdn                  | 7,367  | 7,418  | +51  | kept                             |
| react-icu-cdn                   | 6,549  | 6,598  | +49  | kept                             |
| fw-react-full-composite         | 9,296  | 9,335  | +39  | kept                             |
| fw-solid-full-composite         | 8,946  | 8,983  | +37  | kept                             |
| fw-svelte-default               | 6,867  | 6,902  | +35  | kept                             |
| fw-vue-full-composite           | 8,912  | 8,944  | +32  | kept                             |
| fw-react-default                | 6,050  | 6,078  | +28  | kept                             |
| fw-solid-default                | 6,283  | 6,311  | +28  | 6,304 → 6,627 (baseline 6,311)   |
| vue-icu-cdn                     | 6,671  | 6,698  | +27  | kept                             |
| core-icu-api                    | 6,405  | 6,424  | +19  | kept                             |
| core-icu-cdn-store              | 6,006  | 6,023  | +17  | kept                             |
| fw-next-server-default-loader   | 6,242  | 6,259  | +17  | kept                             |
| fw-next-plugin-node             | 12,780 | 12,797 | +17  | kept                             |
| core-icu-cdn                    | 5,832  | 5,848  | +16  | kept                             |
| fw-vue-default                  | 6,163  | 6,179  | +16  | kept                             |
| fw-nuxt-i18n                    | 727    | 739    | +12  | 731 → 776                        |
| fw-svelte-format                | 6,449  | 6,452  | +3   | kept                             |
| fw-svelte-root-create-only      | 5,360  | 5,359  | −1   | kept                             |

What costs the bytes (by element, not each measured alone): the core rows — `cdn()`'s settlement
cleanup (`end`, clearing the timer and the listener on every way the load settles) and
`named()`/the adapter registry beside `reporter()`; every binding row — each binding's errors
through `named(B)`; the Next client rows — the external object href serialized as Next's
`formatUrl` does, the visit-scoped `<LocaleParams>` values, the cookie rule's destinations and
`usableValues`, `switchLocalePath`'s locale check, `SameSite=None` keeping `Secure`;
`fw-next-client-domains` most of all (it carries the cookie rule with its destinations);
the Next middleware and proxy rows — the detector's private 404, the exact `_next` segment, the
coded production errors, the cookie `Secure` rule; the Nuxt runtime rows — the vendored core
(`usableValues`, `valueOwners` per locale, the cookie option check, `cleanPath`'s trim), frozen
`useLocales()`, the `origin` check of `useLocaleHead`, the cookie `Secure` rule, `named()`;
`fw-nuxt-module` — `pageRule`'s pattern intersection and handler coverage, aliases as page paths;
`fw-nuxt-i18n` — the CDN loader's settlement cleanup (`cdn()`). Budgets of
the five rows over theirs: ceil(measured × 1.05), ceiling = budget; the Solid cap ceil(980 × 1.05).

## 2026-12-05 — fix round 5 (`release/0.8-r5`), provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Before: `pnpm size` on a build of `9abe2718`; after: the round's tip `c9c71fc4`. Every row that
moved; no row went over its budget:

| row                             | before | after  | Δ    | budget before → after |
| ------------------------------- | ------ | ------ | ---- | --------------------- |
| fw-nuxt-module                  | 34,785 | 34,386 | −399 | 35,048 (kept)         |
| fw-nuxt-client-domains          | 19,663 | 19,901 | +238 | kept                  |
| fw-nuxt-server-map              | 19,631 | 19,839 | +208 | kept                  |
| fw-nuxt-server-domains          | 21,170 | 21,378 | +208 | kept                  |
| fw-nuxt-client-map              | 18,821 | 19,027 | +206 | kept                  |
| fw-next-client-domains          | 14,229 | 14,314 | +85  | kept                  |
| fw-nuxt-server-domains-nomap    | 18,353 | 18,429 | +76  | kept                  |
| fw-nuxt-server                  | 15,729 | 15,801 | +72  | kept                  |
| fw-nuxt-client                  | 14,915 | 14,981 | +66  | kept                  |
| fw-nuxt-client-domains-nomap    | 15,856 | 15,920 | +64  | kept                  |
| fw-next-client-map              | 12,101 | 12,163 | +62  | kept                  |
| fw-next-middleware-edge-plugins | 7,608  | 7,667  | +59  | kept                  |
| fw-next-plugin-node             | 12,797 | 12,743 | −54  | kept                  |
| fw-next-middleware-edge         | 6,398  | 6,452  | +54  | kept                  |
| fw-next-proxy-node              | 11,885 | 11,920 | +35  | kept                  |
| fw-next-client-default          | 9,273  | 9,282  | +9   | kept                  |

What costs the bytes (by commit and the files it touches, not each measured alone): the Nuxt
runtime rows and the Next client and middleware rows — the shared URL rules of the routing core
(`url.ts`, `alternates.ts`: an origin read by a URL parser, a domain's own default read back from
its unprefixed URL unless a translated literal slug names another locale, `valueOwners`),
which the Nuxt runtime carries as its vendored copy; the Nuxt client rows also carry the origin
check of `useLocaleHead`/`useLocales`, `useLocalePath`, and the route-name and path-map changes in
`routing/names.ts`, `no-map.ts` and `with-map.ts`; the cookie rule's own-visit read of the
departing page's values (`MapCookieRule.tsx`, the routing context, `with-map.ts`); the Next
middleware rows — the redirect a visitor can change is a private 307 (`createMiddleware.ts`).
`fw-nuxt-module` fell 399 B because `domain_shared_render` became one rule in `module.ts` and
`routes.ts` (117 lines out, fewer in), and `fw-next-plugin-node` fell 54 B (the `defineRouting.server.ts`
change is the only server-side Next source touched; the drop is not attributed further). The
documentation and gate commit of the round changed comments and the wording of the cookie
`sameSite: "none"` error message in the shipped sources. Budgets: none moved.

## 2026-12-05 — fix round 6 (`release/0.8-r6`), provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Before: `pnpm size` on a build of `c9c71fc4`; after: the round's tip `2198b416`. Every row that
moved. `fw-next-middleware-edge` went over its budget (6,589 of 6,581); it is re-baselined in the
last-fixes entry below:

| row                             | before | after  | Δ    | budget before → after  |
| ------------------------------- | ------ | ------ | ---- | ---------------------- |
| fw-next-client-default          | 9,282  | 9,427  | +145 | 9,523 (kept)           |
| fw-next-middleware-edge         | 6,452  | 6,589  | +137 | 6,581 (kept, 8 B over) |
| fw-next-middleware-edge-plugins | 7,667  | 7,803  | +136 | kept                   |
| fw-next-client-domains          | 14,314 | 14,442 | +128 | kept                   |
| fw-next-client-map              | 12,163 | 12,274 | +111 | kept                   |
| fw-nuxt-module                  | 34,386 | 34,481 | +95  | kept                   |
| fw-next-proxy-node              | 11,920 | 11,924 | +4   | kept                   |

What costs the bytes (by commit and the files it touches): every Next row except the proxy — an
object href is trimmed only at the end of the whole href and no diagnostic prints a rejected href,
host or URL (`routing/utils.ts`, `routing/alternates.ts`, `routing/redirect.ts`), a sparse locale
list is `invalid_type` at configuration in production too (`defineRouting.ts`, the routing core's
`index.ts`), and values still held when a navigation lands count for that visit
(`routing/context.tsx`); `fw-nuxt-module` — a dynamic first segment or pages off take the
shared-render exemption away and final page records read last (`module.ts`, `routes.ts`). The
split of each Next row between these commits was not measured; the +4 B on `fw-next-proxy-node` is
not attributed. Budgets: none moved (the 9,523 of `fw-next-client-default` is shown for reference).

## 2026-12-05 — final fixes (`release/0.8-final`, last five fixes `2198b416..4074649b`), provisional, owner 30.11.2026

Node v24.22.1. Provisional, owner 30.11.2026 — final ceilings are set by the owner at release.
Before: `pnpm size` on a build of `2198b416`; after: the tip `4074649b`. Every row that moved:

| row                             | before | after  | Δ    | budget before → after |
| ------------------------------- | ------ | ------ | ---- | --------------------- |
| fw-nuxt-module                  | 34,481 | 34,762 | +281 | 35,048 (kept)         |
| fw-next-middleware-edge-plugins | 7,803  | 7,765  | −38  | kept                  |
| fw-nuxt-client                  | 14,981 | 14,996 | +15  | kept                  |
| fw-nuxt-client-domains          | 19,901 | 19,916 | +15  | kept                  |
| fw-nuxt-client-map              | 19,027 | 19,041 | +14  | kept                  |
| fw-nuxt-client-domains-nomap    | 15,920 | 15,934 | +14  | 15,928 → 16,731       |
| core-plugins                    | 5,944  | 5,935  | −9   | kept                  |
| fw-next-client-domains          | 14,442 | 14,451 | +9   | kept                  |
| core-format                     | 6,050  | 6,057  | +7   | kept                  |
| fw-svelte-format                | 6,452  | 6,459  | +7   | kept                  |
| fw-nuxt-server                  | 15,801 | 15,808 | +7   | kept                  |
| fw-nuxt-server-map              | 19,839 | 19,846 | +7   | kept                  |
| fw-nuxt-server-domains          | 21,378 | 21,385 | +7   | kept                  |
| fw-nuxt-server-domains-nomap    | 18,429 | 18,435 | +6   | kept                  |
| fw-solid-full-composite         | 8,983  | 8,979  | −4   | kept                  |
| fw-react-full-composite         | 9,335  | 9,333  | −2   | kept                  |
| fw-svelte-full-composite        | 9,540  | 9,538  | −2   | kept                  |
| fw-vue-full-composite           | 8,944  | 8,946  | +2   | kept                  |

`fw-next-middleware-edge` (6,589, unchanged by these fixes) is the second row over its budget on
the tip; its budget moves 6,581 → 6,919 below.

What costs the bytes (by commit and the files it touches): `fw-nuxt-module` — the page-meta check
skips a commented-out `definePageMeta` and reads only a page's script blocks (`routes.ts`, +54
lines); `fw-next-middleware-edge-plugins` — `alternateLinks` reads its origin by `isSiteOrigin` in
production (`middleware/alternateLinks.ts`); the core rows — `formatRelativeTime` keeps `numeric:
"auto"` for an explicit `undefined` (`format.ts`, `core-format`, `fw-svelte-format`, the Nuxt server
rows) and `detect()` no longer re-requests the locale after a failed detected switch
(`plugins.ts`, `core-plugins`); the Nuxt client rows — a superseded locale switch ends its
navigation (`middleware/i18n.global.ts`) on top of the `format.ts` change; `fw-next-client-domains`
— `<Link>` renders the URL `urlOf` gives an object href with an origin (`Link.tsx`, `utils.ts`).
The ±2 to ±4 B movements of the four full-composite rows are not attributed.

Budgets of the two rows over theirs, measured on the tip: ceil(measured × 1.05), ceiling = budget.
`fw-next-middleware-edge` 6,589 B → 6,919 and `fw-nuxt-client-domains-nomap` 15,934 B → 16,731;
both baselines move to the tip's measurement (2026-12-05). No other row's budget or baseline
changed: one sweep of every row happens on the release commit.

## 2026-12-06 — release sweep (`release/0.8-p-size`, built from `b624e3b4`), Node v24.22.1

The one sweep of every row on the release commit that the previous entry promised. ONE run of
`node scripts/size-check.mjs` on a build of `b624e3b4` (Node v24.22.1, `pnpm install
--frozen-lockfile`, `pnpm build`); every row was green on its budget as recorded before this
entry, and every figure below comes from that run. Each row's baseline is its measurement,
`gzipBudgetBytes = min(ceilingBytes, ceil(baseline × 1.05))`. A row whose own ceiling tracked its
budget (every row that had `ceiling = budget` in its note) moves both together. Four rows measured
the same bytes as their recorded baseline and keep it, with its date: `core-locale` (584 B),
`core-devtools` (663 B), `fw-next-middleware-edge` (6,589 B) and `fw-nuxt-i18n` (739 B). The two
budgets marked provisional in the previous entries (`fw-next-middleware-edge`,
`fw-nuxt-client-domains-nomap`) now carry a measured baseline instead of the provisional wording
(6,589 B and 16,382 B).

`core-compile` is the one row where the 5 % rule does not set the budget: its measurement is 1,956
B, equal to its previous budget, and ceil(1,956 × 1.05) = 2,054 is over the design ceiling of
2,000 B, which only the owner raises. Its budget is the ceiling (2,000 B): 44 B of headroom, against 270 to 1,749 B on the
rows whose ceiling moved with the sweep.

What moved, before (the recorded baselines, dated 2026-11-26 to 2026-12-05) → after (this run):

- Core rows, +1 to +94 B: `core-compile` 1,862 → 1,956, `core-negotiate` 496 → 497, `core-icu`
  5,353 → 5,391, `core-icu-cdn` 5,818 → 5,876, `core-icu-cdn-store` 5,986 → 6,056, `core-icu-api`
  6,385 → 6,453, `core-icu-devtools` 5,820 → 5,853, `core-format` 6,048 → 6,090, `core-plugins`
  5,945 → 6,034.
- Binding rows on the CDN path and the root: `react-icu-cdn` 6,549 → 6,625, `vue-icu-cdn` 6,668 →
  6,730, `solid-icu-cdn` 6,828 → 6,859, `svelte-icu-cdn` 7,368 → 7,452, the three
  `fw-*-root-create-only` rows 5,357 → 5,391 (all +0 over `core-icu`).
- Framework default and full-composite rows, +33 to +294 B: `fw-react-default` 5,987 → 6,110,
  `fw-react-full-composite` 9,219 → 9,422, `fw-solid-default` 6,311 → 6,344,
  `fw-solid-full-composite` 8,873 → 9,067, `fw-svelte-default` 6,707 → 6,933,
  `fw-svelte-full-composite` 9,487 → 9,682, `fw-svelte-format` 6,426 → 6,491, `fw-vue-default` 5,918
  → 6,212, `fw-vue-full-composite` 8,852 → 9,019.
- Next rows, +43 to +394 B: `fw-next-server-default-loader` 6,242 → 6,285, `fw-next-client-default`
  9,069 → 9,463, `fw-next-client-map` 11,913 → 12,304, `fw-next-client-domains` 14,229 → 14,477,
  `fw-next-plugin-node` 12,403 → 12,722, `fw-next-proxy-node` 11,663 → 11,924,
  `fw-next-middleware-edge-plugins` 7,477 → 7,765.
- Nuxt rows, +394 to +1,587 B: `fw-nuxt-client` 14,915 → 15,439, `fw-nuxt-client-map` 18,614 →
  19,491, `fw-nuxt-client-domains` 19,525 → 20,334, `fw-nuxt-client-domains-nomap` 15,934 →
  16,382, `fw-nuxt-server` 15,561 → 15,955, `fw-nuxt-server-map` 19,437 → 20,032,
  `fw-nuxt-server-domains` 20,930 → 21,542, `fw-nuxt-server-domains-nomap` 18,190 → 18,584,
  `fw-nuxt-module` 33,379 → 34,966.

The previous entry measured a tip of `4074649b`; the rows its table lists, against that tip, are now
(`4074649b..b624e3b4` is 109 commits): `fw-nuxt-module` 34,762 → 34,966 (+204), `fw-nuxt-client`
14,996 → 15,439 (+443), `fw-nuxt-client-domains` 19,916 → 20,334 (+418), `fw-nuxt-client-map`
19,041 → 19,491 (+450), `fw-nuxt-client-domains-nomap` 15,934 → 16,382 (+448), `fw-nuxt-server`
15,808 → 15,955 (+147), `fw-nuxt-server-map` 19,846 → 20,032 (+186), `fw-nuxt-server-domains`
21,385 → 21,542 (+157), `fw-nuxt-server-domains-nomap` 18,435 → 18,584 (+149), `core-plugins`
5,935 → 6,034 (+99), `core-format` 6,057 → 6,090 (+33), `fw-svelte-format` 6,459 → 6,491 (+32),
`fw-next-client-domains` 14,451 → 14,477 (+26), `fw-react-full-composite` 9,333 → 9,422 (+89),
`fw-solid-full-composite` 8,979 → 9,067 (+88), `fw-svelte-full-composite` 9,538 → 9,682 (+144),
`fw-vue-full-composite` 8,946 → 9,019 (+73), `fw-next-middleware-edge-plugins` 7,765 → 7,765
(0). The remaining rows were not re-derived at that tip, so their movement is against the older
recorded baselines and includes the rounds those baselines predate (the entries of 2026-12-02 to
2026-12-05).

What the movement comes from, by what `git log` shows between `4074649b` and `b624e3b4`
(behaviour, by the files the commits touch):

- The Nuxt route middleware that ends a superseded locale switch as cancelled, for a link, a
  replace and Back or Forward, and keeps the cookie of the newer navigation
  (`runtime/middleware/i18n.global.ts`, `start.global.ts`, `plugin.ts`, `transit.ts`); one route
  record per transit prefix and route records for the redirect-only locale URLs (`routes.ts`,
  `module.ts`); `setLocale()` navigating to the page's URL under a prefix mode, and going to the
  page on screen when the new locale has no URL for it (`utils/target.ts`, `useSwitchLocalePath.ts`,
  `i18n.ts`). The Nuxt client and server rows carry these; `fw-nuxt-module` also carries the
  page-meta check that reads only a `.vue` page's script blocks and skips a commented-out call
  (`routes.ts`, `module.ts`).
- `applyHandover()` in the Svelte binding (`handover.ts`, `index.ts`) and the Svelte upper-bound
  fixture now importing it: `fw-svelte-full-composite` and the Svelte rows that import the binding
  root.
- The first-paint gate in React and Solid waiting for the locale switch a plugin makes
  (`react/src/binding.ts`, `solid/src/binding.ts`): the React and Solid rows; the core keeps a
  plugin-switch mark that a destroyed instance clears (`core/src/instance.ts`, `plugins.ts`):
  `core-plugins` and every row that composes `detect()`.
- `performance.now()` in the catalog store instead of `Date.now()` (`core/src/cdn.ts`), the latest
  `setLocale()` call kept on the internal seam and later taken off it again (`instance.ts`), and
  corrected `detect()` option and development messages (`plugins.ts`, `types.ts`): the core rows
  that carry them.
- The Next client's object-href handling (`next/src/routing/utils.ts`, `hooks.ts`): the Next rows.

One sweep gives totals, not per-feature attribution: no piece above was measured on its own, and
the movement of a row since its older baseline also holds the earlier rounds. Anchor rows, before →
after (baseline, budget): `core-icu` 5,353 → 5,391 (5,621 → 5,661); `core-icu-cdn` 5,818 → 5,876
(6,109 → 6,170); `react-icu-cdn` 6,549 → 6,625 (6,877 → 6,957); `fw-nuxt-module` 33,379 → 34,966
(35,048 → 36,715). No row is over its budget; the caps over a core row did not move, since every
measured delta fits (`core-icu-devtools` +462 of 491 over `core-icu`; `react-icu-cdn` +749 of 753,
`vue-icu-cdn` +854 of 878, `solid-icu-cdn` +983 of 1,029, `svelte-icu-cdn` +1,576 of 1,613 over
`core-icu-cdn`; the three `fw-*-root-create-only` rows +0 of 5 over `core-icu`). No figure in
`docs/design/`, a README or `.github/release-notes/` quotes a baseline this sweep changes.

## 2026-12-06: `fw-next-server-hooks`, the server `useI18n()`, `useLocale()` and `<T>`

In 0.8.0 the server build's `useI18n()`, `useLocale()` and `<T>` read the request's `getI18n()`
call instead of throwing. The new row measures a Next server graph that uses them:
`createGetI18n` with a loader and the three reads, from the root's `react-server` build. It is
server-only; no browser row composes it. Baselined from one sweep (Node v24.22.1): 7,198 B
(15,202 B min), budget `ceil(7,198 × 1.05)` = 7,558; no design ceiling. Re-baselined the same day
when the hooks stopped loading a namespace on demand through React's `use()` (they read only what a
`getI18n()` call loaded): 7,154 B (15,311 B min); then with the longer two-locale message, which
names what a request can do: 7,216 B (15,490 B min); then with every read checked against a
switched instance and resolved per namespace, a per-call `ns` too: 7,325 B (15,958 B min), budget
`ceil(7,325 × 1.05)` = 7,692. Then with the hooks fed by a binding call only (the
binding's errors worded in the hooks' module, the rejection short): 7,294 B (15,917 B min), budget
`ceil(7,294 × 1.05)` = 7,659; `fw-next-server-default-loader` measured 6,541 B in that sweep (the
binding option and its short rejection; numbers not edited). Then with the fixture binding
(the path a page renders; before, it measured a plain call)
and a kept translator checked against the active render: 7,401 B (16,194 B min), budget
`ceil(7,401 × 1.05)` = 7,772; `fw-next-server-default-loader` 6,566 B in that sweep. `fw-next-server-default-loader` measured 6,426 B in that sweep (the
request record keeps the helper's namespaces and the instances' locale; its numbers not edited); every other
row of that sweep is as listed below.

The same sweep, the rows this change moves but does not re-baseline (base `7f58b7ac` → this
change): `fw-next-server-default-loader` 6,285 → 6,403 (the request record `getI18n()` writes),
`react-icu-cdn` 6,625 → 6,628 (+752 of its +753 cap over `core-icu-cdn`: the `<T>` tag mapping
moved into `@comvi/core/internal`, shared with the server `<T>`), `fw-next-client-default` 9,463 →
9,476, `fw-next-client-map` 12,304 → 12,321, `fw-next-client-domains` 14,477 → 14,486,
`fw-react-default` 6,110 → 6,114, `fw-react-full-composite` 9,422 → 9,426; and by a few bytes of
gzip with the core's `internal` module: `fw-solid-default` 6,344 → 6,340, `fw-svelte-full-composite`
9,682 → 9,678, `fw-vue-default` 6,212 → 6,213, `fw-vue-full-composite` 9,019 → 9,021. Every row is
within its budget.
Then with the binding as a method of the helper, `getI18n.bindServerHooks({ locale, ns? })` (no
option on `getI18n()`): 7,443 B (16,311 B min), budget `ceil(7,443 × 1.05)` = 7,816. `fw-next-server-default-loader`
measured 6,583 B in that sweep (6,285 at `7f58b7ac`): the helper carries the method and the
request record it writes, which the plain call's module defines (numbers not edited).
Final, with the two-binding message that names a plain `getI18n({ locale })` call: 7,470 B
(16,365 B min), budget `ceil(7,470 × 1.05)` = 7,844, measured on the committed fixture (it binds
with `getI18n.bindServerHooks({ locale: "en" })`); `fw-next-server-default-loader` 6,583 B.

## 2026-12-06 — lot 2 of the Next routing bundle (`feat/next-routing-navigation`), Node v24.22.1

One `node scripts/size-check.mjs` sweep after the routing opt-ins (O10: `<MapCookieRule/>` and
`<CanonicalPath/>` reached only when the app imports them), the production error codes (O6: the
pathnames engine's and `router_options`' development detail dropped) and the option schema's pure
`oneOf` calls (a bundle that never checks options drops the table). Rows re-baselined, gzip
baseline → measured, budget = `ceil(measured × 1.05)`, ceiling = budget:

| Row                               | Baseline | Measured | Budget before | Budget |
| --------------------------------- | -------: | -------: | ------------: | -----: |
| `fw-next-client-map`              |   12,315 |   11,442 |        12,931 | 12,015 |
| `fw-next-client-domains`          |   14,484 |   13,621 |        15,209 | 14,303 |
| `fw-next-plugin-node`             |   14,923 |   14,358 |        15,670 | 15,076 |
| `fw-next-middleware-edge`         |    6,589 |    6,050 |         6,919 |  6,353 |
| `fw-next-middleware-edge-plugins` |    7,765 |    7,223 |         8,154 |  7,585 |
| `fw-next-proxy-node`              |   11,924 |   11,867 |        12,521 | 12,461 |
| `fw-nuxt-client`                  |   15,439 |   14,941 |        16,211 | 15,689 |
| `fw-nuxt-client-map`              |   19,491 |   18,863 |        20,466 | 19,807 |
| `fw-nuxt-client-domains`          |   20,334 |   19,733 |        21,351 | 20,720 |
| `fw-nuxt-client-domains-nomap`    |   16,382 |   15,895 |        17,202 | 16,690 |
| `fw-nuxt-server`                  |   15,955 |   15,470 |        16,753 | 16,244 |
| `fw-nuxt-server-map`              |   20,032 |   19,395 |        21,034 | 20,365 |
| `fw-nuxt-server-domains`          |   21,542 |   20,895 |        22,620 | 21,940 |
| `fw-nuxt-server-domains-nomap`    |   18,584 |   18,117 |        19,514 | 19,023 |

`fw-next-client-domains` also gains `absentText: ["replaceState"]`: the canonical replace is
`<CanonicalPath/>`'s, so a page that only imports `<Link>` from `@comvi/next/navigation` must not
ship it (seen failing with `CanonicalPath` imported by the fixture). Moved but not re-baselined:
`fw-nuxt-module` 34,966 → 35,017 (the Node module, within its budget; a ceiling is never raised
here) and `fw-next-server-default-loader` 6,581 (6,583 in the 2026-12-06 server hooks sweep: base
drift, its graph has no routing code).

## 2026-12-06 — lot 2 thin client (`feat/next-routing-navigation`), Node v24.22.1

The browser resolves `pathnames` with the routing core of `@comvi/next` (`src/routing/core.ts`,
B1), held to the engine by `tests/core-oracle.test.ts`; `withComvi()` writes the map as written
(the precomputed client table `clientTable` removed). One `node scripts/size-check.mjs` sweep,
gzip baseline → measured, budget = `ceil(measured × 1.05)`, ceiling = budget:

| Row                      | Baseline | Measured | Budget before | Budget |
| ------------------------ | -------: | -------: | ------------: | -----: |
| `fw-next-client-map`     |   11,442 |   11,158 |        12,015 | 11,716 |
| `fw-next-client-domains` |   13,621 |   13,361 |        14,303 | 14,030 |
| `fw-next-plugin-node`    |   14,358 |   13,882 |        15,076 | 14,577 |

The matcher marker of the map row moves from the engine's `"segment"` to the core's
`"param_unknown"` (present in `fw-next-client-map`, absent in `fw-next-client-default`). Both
client rows gain `absentText: ["optional_not_last"]`, the code of the engine's template parser that
`compilePathnames` always brings: seen failing with `compilePathnames` imported by
`client/MapCookieRule`. Moved but not re-baselined: `fw-nuxt-module` 35,017 and
`fw-next-server-default-loader` 6,581, as in the lot 2 section above; other rows within ±4 B of
their baselines (base drift).

## 2026-12-06 — lot 2 size cuts (`feat/next-routing-navigation`), Node v24.22.1

Cuts that change no URL (the core oracle and the routing A/B unchanged): the browser helpers keep
or drop the suffix themselves (no helper passes a query parameter, so `suffixFor` and
`setQueryParamInSuffix` are no longer reached), `makeRouting` has its own module (the routing
provider no longer reaches `checkRequiredRouting` and `helperDestOf`), and `appPath` parses the
locale prefix once. Gzip baseline → measured, budget = `ceil(measured × 1.05)`, ceiling = budget:

| Row                      | Baseline | Measured | Budget before | Budget |
| ------------------------ | -------: | -------: | ------------: | -----: |
| `fw-next-client-domains` |   13,361 |   13,150 |        14,030 | 13,808 |

Other rows within ±2 B of their baselines (`fw-next-client-map` 11,157, no `<Link>` in its
graph); `fw-nuxt-module` and `fw-next-server-default-loader` left as in the lot 2 section.

## 2026-12-06 — Link contract (`feat/next-routing-navigation`), Node v24.22.1

`<Link>`, the router and `getPathname()` take next-intl's href contract (a key or
`{ pathname, params, query, hash }`; anything else goes to Next as written), and the browser
reads the table `withComvi()` precomputes (`browserTable` of the engine, `t` in
`.comvi/routing.js`) in place of parsing the map. Gzip baseline → measured, budget =
`ceil(measured × 1.05)`, ceiling = budget:

| Row                      | Baseline | Measured | Budget before | Budget |
| ------------------------ | -------: | -------: | ------------: | -----: |
| `fw-next-client-map`     |   11,158 |   10,380 |        11,716 | 10,899 |
| `fw-next-client-domains` |   13,150 |   11,587 |        13,808 | 12,167 |
| `fw-next-plugin-node`    |   13,882 |   14,908 |        14,577 | 15,654 |

The map row's marker moves from `"param_unknown"` (a template and value check, now
development-only) to `.X[""]`, the core's read of the table's pattern keys: present in
`fw-next-client-map`, and added to the absent text of `fw-next-client-default`. Moved but not
re-baselined: `fw-nuxt-module` 35,017 and `fw-next-server-default-loader` 6,581, as in the lot 2
section; other rows within ±4 B of their baselines (base drift).

## 2026-12-06 — per-domain `localePrefix` and `getPathname({ forcePrefix })` (`feat/next-routing-navigation`), Node v24.22.1

A `domains` entry may set its own `localePrefix` (next-intl's per-domain mode): the destination
carries the domain's mode (`Dest.m`), and `prefixAt` reads it in every prefix decision. The
browser learns the mode from the server provider's destination table, so a client bundle without
domains carries no domains code; `getPathname({ forcePrefix })` is server-only. Gzip baseline →
measured, budget = `ceil(measured × 1.05)`, ceiling = budget:

| Row                               | Baseline | Measured | Budget before | Budget |
| --------------------------------- | -------: | -------: | ------------: | -----: |
| `fw-next-proxy-node`              |   11,867 |   11,915 |        12,461 | 12,511 |
| `fw-next-middleware-edge-plugins` |    7,223 |    7,282 |         7,585 |  7,647 |

`fw-next-proxy-node` grows by the build-time check it keeps (`validateDomains` with the mode
list). Within ±4 B of their baselines, not re-baselined: `fw-next-client-default` 7,221 (0),
`fw-next-client-map` 10,377 (−3), `fw-next-client-domains` 11,591 (+4), `fw-next-middleware-edge`
6,048 (−2). Moved but not re-baselined: `fw-nuxt-module` 35,017 and
`fw-next-server-default-loader` 6,581, as in the lot 2 section.

## 2026-12-06 — review fixes (`feat/next-routing-navigation`), Node v24.22.1

Fixes from two reviews of the branch. `withComvi()` evaluates the routing file in a child Node
process with the app's TypeScript, writes `.comvi/routing.<hash>.js` atomically and watches its
imports in `next dev`; the browser rejects `javascript:`, `vbscript:` and `data:` URLs; the engine
drops the transit prefix for a page outside i18n and counts a slug's locale among the request
domain's locales; `<CanonicalPath />` and `<MapCookieRule />` register while mounted. Gzip
baseline → measured, budget = `ceil(measured × 1.05)`, ceiling = budget:

| Row                               | Baseline | Measured | Budget before | Budget |
| --------------------------------- | -------: | -------: | ------------: | -----: |
| `fw-next-plugin-node`             |   14,908 |   16,147 |        15,654 | 16,955 |
| `fw-next-client-map`              |   10,380 |   10,411 |        10,899 | 10,932 |
| `fw-next-client-domains`          |   11,587 |   11,616 |        12,167 | 12,197 |
| `fw-next-middleware-edge`         |    6,050 |    6,068 |         6,353 |  6,372 |
| `fw-next-proxy-node`              |   11,915 |   11,932 |        12,511 | 12,529 |
| `fw-next-middleware-edge-plugins` |    7,282 |    7,306 |         7,647 |  7,672 |
| `fw-nuxt-client-map`              |   18,863 |   18,898 |        19,807 | 19,843 |
| `fw-nuxt-client-domains`          |   19,733 |   19,828 |        20,720 | 20,820 |
| `fw-nuxt-client-domains-nomap`    |   15,895 |   15,969 |        16,690 | 16,768 |
| `fw-nuxt-server`                  |   15,470 |   15,483 |        16,244 | 16,258 |
| `fw-nuxt-server-map`              |   19,395 |   19,432 |        20,365 | 20,404 |
| `fw-nuxt-server-domains`          |   20,895 |   21,010 |        21,940 | 22,061 |
| `fw-nuxt-server-domains-nomap`    |   18,117 |   18,173 |        19,023 | 19,082 |
| `fw-nuxt-module`                  |   34,966 |   35,103 |        36,715 | 36,859 |

`fw-next-plugin-node` is Node tooling, never bundled into an app. `fw-nuxt-module` also takes up
its earlier unrebased drift (35,017). Not re-baselined: `fw-next-client-default` 7,221 (0),
`fw-next-server-hooks` 7,470 (0); `fw-next-server-default-loader` 6,581, as in the lot 2 section.

## 2026-12-06 — light core (`feat/next-routing-light-core`), Node v24.22.1

`withComvi()` now picks a prefix-only browser routing core for `next build` (the routing-core seam),
lists `@comvi/next/navigation` in `optimizePackageImports` (the webpack opt-in leak), reads the
app directory the `next` command names, and writes the table without the map for `next build`.
The link helper keeps an origin-less href that a browser reads as `//host` on the origin (F1).
Each budget is ceil(measured × 1.05), and the ceiling equals the budget. All three ceilings
RISE, so the owner must approve them.

| Row                      | Baseline | Measured | Budget before | Budget |
| ------------------------ | -------: | -------: | ------------: | -----: |
| `fw-next-plugin-node`    |   16,147 |   16,614 |        16,955 | 17,445 |
| `fw-next-client-map`     |   10,411 |   10,423 |        10,932 | 10,945 |
| `fw-next-client-domains` |   11,616 |   11,696 |        12,197 | 12,281 |

`fw-next-plugin-node` is Node tooling, never bundled into an app. The app-level effect, measured
on real builds (3 builds each, median), is lower than before: the prefix-only Parcel Desk is
−1,193 B (Turbopack) and −2,670 B (webpack) against `00f2ff34`.

## 2026-12-06 — opt-ins entry (`feat/next-routing-light-core`), Node v24.22.1

`<CanonicalPath>`, `<MapCookieRule>` and `<LocaleParams>` moved to `@comvi/next/navigation/extras`,
and `withComvi()` no longer sets `experimental.optimizePackageImports`. Only
`fw-next-plugin-node` moved. Its ceiling is still above the one at `00f2ff34` (16,955), so the
owner must approve it.

| Row                   | Baseline | Measured | Budget before | Budget |
| --------------------- | -------: | -------: | ------------: | -----: |
| `fw-next-plugin-node` |   16,614 |   16,553 |        17,445 | 17,381 |

Measured against `00f2ff34`, three ceilings rise:

| Row                      | Ceiling at `00f2ff34` | Ceiling now | Cause                                                                                                                             |
| ------------------------ | --------------------: | ----------: | --------------------------------------------------------------------------------------------------------------------------------- |
| `fw-next-plugin-node`    |                16,955 |      17,381 | Selects the light core and aliases it; adds the table guard and the app-directory lookup; writes the build module without the map |
| `fw-next-client-map`     |                10,932 |      10,945 | The off-origin href rule (`pathIn`) in the link helper; the routing-core seam                                                     |
| `fw-next-client-domains` |                12,197 |      12,281 | The off-origin href rule (`pathIn`) in the link helper; the routing-core seam                                                     |

## 2026-12-06 — review fixes 2 (`feat/next-routing-light-core`), Node v24.22.1

The second review fixed four things: it checks each href's effective URL last, makes the
prefix-only core throw `COMVI_PREFIX_CORE_TABLE` for a mapped routing, takes the app directory
from the `next` command first, and judges the switch cookie on its destination. Two rows moved,
and both ceilings are now above the ones the owner approved, so the owner must sign them off.

| Row                      | Baseline | Measured | Budget before | Budget | Cause                                                                                                                |
| ------------------------ | -------: | -------: | ------------: | -----: | -------------------------------------------------------------------------------------------------------------------- |
| `fw-next-plugin-node`    |   16,553 |   16,776 |        17,381 | 17,615 | The app directory comes from the `next` command: value flags are skipped, and the directory reaches worker processes |
| `fw-next-client-domains` |   11,696 |   11,727 |        12,281 | 12,314 | Each href's effective URL is checked for a blocked scheme last                                                       |

## 2026-12-07 — two increment caps (`fix/rc1-size`, the rc.1 candidate `e6c7e931`), Node v24.22.1

One sweep of every row on the rc.1 candidate (all six rc.1 fix lots merged; `pnpm install
--frozen-lockfile`, `pnpm build`, Node v24.22.1). Two rows failed, both on their increment cap over
`core-icu-cdn` and nowhere else; every other row was green on its budget and cap.

| Row             | Measured | `core-icu-cdn` | Increment | Cap before | Cap now                 |
| --------------- | -------: | -------------: | --------: | ---------: | ----------------------- |
| `react-icu-cdn` |    6,651 |          5,896 |      +755 |       +753 | +771 = ceil(755 × 1.02) |
| `vue-icu-cdn`   |    6,787 |          5,896 |      +891 |       +878 | +909 = ceil(891 × 1.02) |

The owner accepted both on 2026-12-07 ("raise these two increment caps"); each cap follows the
owner-accepted-growth rule. No ceiling, budget or baseline moves: both rows are under their budgets
(6,957 and 7,067).

What moved them, by `git log 4b026354..HEAD -- packages/core/src/cdn.ts packages/vue/src/binding.ts
packages/react/src`: in core, `caccdabb` (`cdn()` with `next` does not use the store), `c158398c`
(`cdn()` and `api()` keep a query string of the base at the end) and `09514fd6` (`api()` without a
key throws a `TypeError`); in Vue, `09353c65` (a server render waits for its own namespaces only)
and `3c2aa1c3` (a server render's wait ends when the instance is destroyed); in React, `81bd8580`
(a handover target overtaken by a `setLocale()` that does not land is given up).

- `react-icu-cdn`: the React part did not grow. Over `core-icu-cdn` it is 1,530 B minified, against
  1,540 B in the 2026-12-06 release sweep; the gzip increment rose from +749 to +755 because the
  core `cdn()` change re-frames the shared gzip stream.
- `vue-icu-cdn`: the Vue part grew by 100 B minified over `core-icu-cdn` (1,706 → 1,806 B), the
  server-render wait that is scoped to the render's namespaces and ends when the instance is
  destroyed; +854 → +891 B gzip.

## 2026-12-07 — harness fold of `esm-env` and `isServer` (`fix/rc1-size`), Node v24.22.1

The harness now folds the imported constants a production bundler folds (see "What the gate
measures"): `esm-env`'s `DEV`, `BROWSER` and `NODE` under the row's conditions, and Solid's
`isServer` (`false`) on a browser row. Before, esbuild inlined their values but kept the branches,
so the Svelte rows counted the development messages behind `DEV && !BROWSER` (and the other `DEV`
checks) and the Solid rows the server render behind `isServer`. A reviewer of the rc.1 candidate
found it; React and Vue were not affected (`__DEV__` is a `define`), nor the Next, Nuxt or core rows
(below). The seven rows that moved were re-baselined from ONE run of `node scripts/size-check.mjs` on
`5ef68166` (the fold, Node v24.22.1). Their figures go down, so ceilings and caps go down with them:
budget = ceiling = `ceil(measured × 1.05)` (each row had ceiling = budget), and the two binding
caps over `core-icu-cdn` = `ceil(increment × 1.05)`, the formula of the 2026-12-02 round.

| Row                        | Recorded baseline | Merged, old harness | Measured | Budget = ceiling | Cap over `core-icu-cdn`  |
| -------------------------- | ----------------: | ------------------: | -------: | ---------------: | ------------------------ |
| `svelte-icu-cdn`           |             7,452 |               7,504 |    7,054 |    7,825 → 7,407 | +1,613 → +1,216 (+1,158) |
| `fw-svelte-default`        |             6,933 |               6,974 |    6,518 |    7,280 → 6,844 |                          |
| `fw-svelte-full-composite` |             9,682 |               9,750 |    9,309 |   10,167 → 9,775 |                          |
| `fw-svelte-format`         |             6,491 |               6,531 |    6,350 |    6,816 → 6,668 |                          |
| `solid-icu-cdn`            |             6,859 |               6,924 |    6,791 |    7,202 → 7,131 | +1,029 → +940 (+895)     |
| `fw-solid-default`         |             6,344 |               6,389 |    6,251 |    6,662 → 6,564 |                          |
| `fw-solid-full-composite`  |             9,067 |               9,147 |    9,004 |    9,521 → 9,455 |                          |

"Merged, old harness" is the first sweep of the 2026-12-07 entry above; "Measured" differs from it
only by the fold: −450, −456, −441, −181 B on the Svelte rows and −133, −138, −143 B on the Solid
rows (minified: −940 to −942 B on the Svelte rows with a binding, −384 on `fw-svelte-format`,
−269 to −315 on the Solid rows). The `fw-*-root-create-only` rows import no binding code and did
not move. The Svelte and Solid rows now list the folded text in `absentText` (`second server
render`, `no setI18n`; `deferStream`), and `scripts/size-check.test.mjs` proves the fold on a
synthetic package, with a node and a development row as the controls that keep the text.

Cross-check against real bundlers (`rollup@4.65.0` with `@rollup/plugin-node-resolve`, and
`rolldown@1.2.15`, the Vite 8 bundler; the same fixture, conditions, externals and defines; Svelte
files compiled with the package's own compiler; `solid-js/web` answered by its browser build's
`isServer = false`). Rollup's tree-shaken output, minified by esbuild with the gate's settings and
gzipped at level 9, against the gate:

| Row                        |  Gate | Rollup + esbuild minify | Diff | Rolldown (own minifier) |
| -------------------------- | ----: | ----------------------: | ---: | ----------------------: |
| `fw-svelte-default`        | 6,518 |                   6,486 |  −32 |                   6,129 |
| `svelte-icu-cdn`           | 7,054 |                   7,017 |  −37 |                   6,634 |
| `fw-svelte-full-composite` | 9,309 |                   9,266 |  −43 |                   8,770 |
| `fw-svelte-format`         | 6,350 |                   6,370 |  +20 |                   6,033 |
| `fw-solid-default`         | 6,251 |                   6,247 |   −4 |                   6,151 |
| `solid-icu-cdn`            | 6,791 |                   6,770 |  −21 |                   6,647 |
| `fw-solid-full-composite`  | 9,004 |                   8,982 |  −22 |                   8,735 |
| controls (not affected)    |       |                         |      |                         |
| `core-icu-cdn`             | 5,896 |                   5,928 |  +32 |                   5,600 |
| `react-icu-cdn`            | 6,651 |                   6,638 |  −13 |                   6,286 |
| `vue-icu-cdn`              | 6,787 |                   6,772 |  −15 |                   6,431 |
| `fw-react-default`         | 6,123 |                   6,113 |  −10 |                   5,800 |
| `fw-vue-default`           | 6,260 |                   6,247 |  −13 |                   5,930 |

The affected rows now sit within the band of the unaffected controls (−15…+37 B: the two
bundlers hoist and order modules differently); before the fold `fw-svelte-default` was +488 B over
Rollup's figure. Neither bundler's output has the folded text. Rolldown minifies with its own
minifier and comes out 300–490 B under the gate on every row, affected or not.

Other rows checked for the same blind spot: `@comvi/next`'s production files have no
`typeof window` (only its `.dev.js` builds do, which no production row resolves) and `typeof
document`, which neither Next nor Vite folds; the Nuxt rows already define `import.meta.server`,
`client` and `dev`, and the one `import.meta.prerender` sits behind `import.meta.server`; core's
`typeof window` / `typeof document` (devtools, `detect()`, the clock) and Vue's and React's
`typeof document` are runtime checks that no production bundler folds; `import.meta.env.DEV`
appears only in `@comvi/editor`, which no row measures. None of them is affected.

## 2026-12-07 — `core-icu-devtools` like for like (`fix/rc1-size`), Node v24.22.1

The fixture said "core-icu + the devtools delta" but was not: `core-icu.ts` has a plural message
and a second `t()` call, and `core-icu-devtools.ts` had only `hi`. So the increment over
`core-icu` that the docs quote as what `devtools()` adds (462 B in the 2026-12-06 release sweep)
subtracted a graph without the plural call from one with it. The fixture is now exactly
`core-icu.ts` plus `plugins: [devtools()]`. One run on the tree of this change (Node v24.22.1):

| Row                 | Before (old fixture) | Measured | Over `core-icu` | Budget = ceiling | Increment cap                  |
| ------------------- | -------------------: | -------: | --------------: | ---------------: | ------------------------------ |
| `core-icu-devtools` |                5,862 |    5,907 | +464 → **+509** |    6,146 (stays) | +491 → +520 = ceil(509 × 1.02) |

`core-icu` measured 5,398 B in the same run. Baseline 5,853 (2026-12-06) → 5,907 B, 12,144 B
minified. The budget stays the ceiling, 6,146 B (`ceil(5,907 × 1.05)` = 6,203 is over it). No code
grew: the cap rises because the old fixture under-measured what `devtools()` adds, and
`ceil(× 1.02)` is the owner-accepted-growth formula; the raise awaits the owner's sign-off.
`docs/design/editor-loader.md` now quotes 509 B.

## 2026-12-08 canonical replace by default (Node v24.22.1)

The routed `<I18nProvider>` of `@comvi/next` replaces the prefixed URL a client navigation lands
on (`/en/about` → `/about` under `as-needed`) itself; `<CanonicalPath />` is removed. Measured
with `pnpm size` before (5cab176d) and after (with the review's trailing-slash fix of the base
path's root), same machine:

| Row                      | Before (B) | After (B) | Delta | Budget (B) |
| ------------------------ | ---------: | --------: | ----: | ---------: |
| `fw-next-client-map`     |     10,468 |    10,584 |  +116 |     10,945 |
| `fw-next-client-domains` |     11,873 |    12,061 |  +188 |     12,314 |
| `fw-next-client-routed`  |          — |     8,856 |   new |      9,299 |

No other row moved. `fw-next-client-domains` drops `replaceState` from its absent text (the
canonical replace was `<CanonicalPath/>`'s) and takes it as present text, the control that the
provider ships it; `fw-next-client-map` takes it as present text too. `fw-next-client-routed` is
new: a routed app with no map, no domains and no `<Link>` (what every routed app ships); its
budget is ceil(8,856 × 1.05), provisional, for the owner. No existing budget or ceiling changed.

## 2026-12-08 — owner raise of `fw-next-plugin-node` (`fix/rc2-codex-next-swc-options`), Node v24.22.1

The routing file now accepts JSON import attributes and standard decorators, both compiled with
the compiler Next compiles `next.config.ts` with. The owner approved the raise on 08.12.2026.
Measured with `pnpm size` on the merged `release/0.8-rc2-merge` tree:

| Row                   | Baseline | Measured | Budget before | Budget | Cause                                                     |
| --------------------- | -------: | -------: | ------------: | -----: | --------------------------------------------------------- |
| `fw-next-plugin-node` |   16,776 |   17,647 |        17,615 | 18,530 | JSON import attributes and decorators in the routing file |

Budget and ceiling = ceil(17,647 × 1.05) = 18,530. No other budget or ceiling changed.

## 2026-12-08 — owner raise of `fw-next-client-map` (`fix/rc3-next-tests`), Node v24.22.1

The row had 86 B (0.79 %) of headroom on the rc.3 candidate `ef30781d`. The owner approved
raising nearly-full rows by ceil(measured × 1.05). Measured with `pnpm size`:

| Row                  | Baseline | Measured | Budget before | Budget | Cause                          |
| -------------------- | -------: | -------: | ------------: | -----: | ------------------------------ |
| `fw-next-client-map` |   10,423 |   10,859 |        10,945 | 11,402 | headroom under 1 % before rc.3 |

Budget and ceiling = ceil(10,859 × 1.05) = 11,402. No other budget or ceiling changed;
`fw-next-client-routed` (9,146 of 9,299, 1.67 %) is the only other row under 2 % headroom.

## 2026-12-08 — owner raise of `fw-next-client-routed` (rc.3 candidate), Node v24.22.1

The row had 153 B (1.67 %) of headroom after the rc.3 merges. Same rule as the raise above:

| Row                     | Baseline | Measured | Budget before | Budget | Cause                          |
| ----------------------- | -------: | -------: | ------------: | -----: | ------------------------------ |
| `fw-next-client-routed` |    8,856 |    9,146 |         9,299 |  9,604 | headroom under 2 % before rc.3 |

Budget and ceiling = ceil(9,146 × 1.05) = 9,604. No other budget or ceiling changed.

## 2026-12-09 — owner raise of two binding increment caps (`feat/use-i18n-has`), Node v24.22.1

`has()` in the result of `useI18n()` (the SSR Retry fix) adds a few bytes to every binding. Two rows
went over their cap over `core-icu-cdn`. The owner approved raising those two caps by +3 B. No
budget, ceiling or other cap changed.

| Row             | Over core-icu-cdn before | Measured | Cap before |  Cap |
| --------------- | -----------------------: | -------: | ---------: | ---: |
| `react-icu-cdn` |                     +769 |     +774 |       +771 | +774 |
| `vue-icu-cdn`   |                     +903 |     +912 |       +909 | +912 |

## 2026-12-09 — br void-tag fix (security), owner-approved, Node v24.22.1

`<T components={{ br: "br" }}>` on `Line 1<br>x</br>Line 2` made React throw (a void element given
children) and failed the whole server render. The shared `components` seam now renders `br` alone
and the tag's content after it, in the tag's Fragment. Only `br` is handled (owner decision
2026-12-09, at most +30 B). The fix adds +24 B to `react-icu-cdn` (6,713 → 6,737 B), which went over
its cap over `core-icu-cdn`; the owner approved raising that cap by the measured need. No budget,
ceiling or other cap changed; every other row stays within its limits.

| Row             | Over core-icu-cdn before | Measured | Cap before |  Cap |
| --------------- | -----------------------: | -------: | ---------: | ---: |
| `react-icu-cdn` |                     +772 |     +796 |       +774 | +796 |

## 2026-12-15 — COMVI-41 `comvi.catalogs`, the `fw-nuxt-module` ceiling raised (owner), Node v24.22.1

`comvi.catalogs: { dir, fileTemplate? }` (0.8.1) adds the directory scan, the generated catalog map,
the canonical locale keys and the dev watcher to the build-time module. The owner approved raising
the row to ceil(37,106 × 1.02). `fw-nuxt-module` is Node tooling, never shipped to a browser. The
row is measured again after all 0.8.1 Nuxt lots merge. No other budget, ceiling or cap changed.

| Row              | Baseline | Measured | Budget before | Budget |
| ---------------- | -------: | -------: | ------------: | -----: |
| `fw-nuxt-module` |   35,103 |   37,106 |        36,859 | 37,849 |

## 2026-12-16 — 0.8.1 `add()` fix, one ceiling and three increment caps raised (owner), Node v24.22.1

The perf A/B of 0.8.1 against v0.8.0 (`perf.mjs --compare-ref v0.8.0`) flagged `add() one key over a
compiled 10K catalog`: +26 to +37 % on the minimum in three runs. The shared flatten cache of the
SSR change (#261) remembered every object `i18n.add()` got, for every instance, and each instance
remembered a catalog that was already flat too. `add()` now keeps its object to its instance, and an
instance remembers only a catalog it had to flatten, as in 0.8.0. The SSR gain stays (`perf.mjs
--ssr`: warm, sequential, about 37,000 req/s against 7,000 on v0.8.0). The fix adds bytes to the
core, and the owner approved raising the four rows it put over their limits. `fw-svelte-root-create-only` is core-icu's own code (2 B less minified, 11,331 B against 11,333 B): its +6 B is a different gzip of that code. The `fw-nuxt-client` baseline moves to the measured 15,697 B (36,819 B min). No other budget,
ceiling or cap changed.

| Row                          | Limit                 | Before | Measured |  After |
| ---------------------------- | --------------------- | -----: | -------: | -----: |
| `fw-nuxt-client`             | budget = ceiling      | 15,689 |   15,697 | 15,700 |
| `react-icu-cdn`              | cap over core-icu-cdn |   +796 |     +800 |   +805 |
| `vue-icu-cdn`                | cap over core-icu-cdn |   +912 |     +914 |   +920 |
| `fw-svelte-root-create-only` | cap over core-icu     |     +5 |       +6 |     +6 |

## 2026-12-23: a row for the Nuxt client with the `localeParams` middleware (owner-approved)

`definePageMeta({ localeParams })` adds a route middleware that the module registers in every app, and
no row measured it. The new row `fw-nuxt-client-params` is the `fw-nuxt-client` graph plus that
file. Measured under Node v24.22.1. The owner approved 17,015 B, 5 % over
a trial measure of 16,204 B; the fixture's import order and the cleanup after a failed
navigation give 48 B more. No other budget, ceiling or cap changed.

| Row                     | Min / min+gz    | Budget = ceiling |
| ----------------------- | --------------- | ---------------- |
| `fw-nuxt-client-params` | 38,321 / 16,252 | 17,015           |

## 2026-12-31: `detect()` hold fix, one ceiling and one increment cap raised (owner), Node v24.22.1

An app that rendered before `i18n.ready` with `detect()` and a loader downloaded the `locale`
option's catalog as well as the detected one. A hold now loads for the locale the instance is going
to, and a failed switch aborts what holds started for its target. That is about 20 B min+gz in the
core, and `fw-nuxt-client` had 2 B left. The owner approved raising the two rows it put over their
limits, at 15,717 B and +921 B; the table has the figures after the review fixes. No other budget, ceiling or cap changed.

| Row              | Limit                 | Before | Measured |  After |
| ---------------- | --------------------- | -----: | -------: | -----: |
| `fw-nuxt-client` | budget = ceiling      | 15,700 |   15,719 | 15,720 |
| `vue-icu-cdn`    | cap over core-icu-cdn |   +920 |     +918 |   +925 |

## 2027-01-01: static sites and `ssr: false`, the `fw-nuxt-module` ceiling raised (owner), Node v24.22.1

A site from `nuxt generate` and an app with `ssr: false` now open `/` in the visitor's language, and a
static site answers the old addresses of translated pages. The build-time module writes those pages
and scripts, so it grows by 2,711 B. `fw-nuxt-module` is Node tooling, never shipped to a browser.
The owner approved 41,656 B, 4.6 % over the measured size. No other budget, ceiling or cap changed.

| Row              | Baseline | Measured | Budget before | Budget |
| ---------------- | -------: | -------: | ------------: | -----: |
| `fw-nuxt-module` |   37,106 |   39,817 |        37,849 | 41,656 |

## 2027-01-01: pending-switch fix, three ceilings raised (owner), Node v24.22.1

While a locale switch was still loading, a component could show its keys, and a Vue or Solid server
render could end in the fallback language or with keys. The core now tells whether a switch is
pending, counts a namespace whose text comes with that switch as loading, and publishes the change
of target and the end of the switch. That is about 100 B min+gz in the core. The owner approved
raising the three rows it put over their limits. Two baselines move to the
measured size, because a budget is at most the baseline + 5 %: `fw-next-client-domains` 12,198 →
12,871 B (29,058 B min) and `fw-nuxt-client-domains-nomap` 15,969 → 16,831 B (40,002 B min). No
other budget, ceiling or cap changed.

| Row                            | Limit            | Before | Measured |  After |
| ------------------------------ | ---------------- | -----: | -------: | -----: |
| `fw-next-client-domains`       | budget = ceiling | 12,808 |   12,871 | 12,875 |
| `fw-nuxt-client`               | budget = ceiling | 15,720 |   15,827 | 15,830 |
| `fw-nuxt-client-domains-nomap` | budget = ceiling | 16,768 |   16,831 | 16,835 |

## 2027-01-01: catalog edits in place on `nuxt dev`, the `fw-nuxt-module` ceiling raised (owner), Node v24.22.1

On `nuxt dev` a saved catalog of `comvi.catalogs` is put in place in the open page. The module carries
the server's side of it and the script for the page, about 2,250 B min+gz. It is Node tooling, never
shipped to a visitor's browser. The owner approved ceil(41,767 × 1.02) = 42,603 B. The baseline moves
to the measured size (110,110 B min), because a budget is at most the baseline + 5 %. No other budget,
ceiling or cap changed.

| Row              | Baseline | Measured | Budget before | Budget |
| ---------------- | -------: | -------: | ------------: | -----: |
| `fw-nuxt-module` |   39,817 |   41,767 |        41,656 | 42,603 |

## 2027-01-02: params of translations in the types, the `fw-next-plugin-node` ceiling raised (owner), Node v24.22.1

The generated types now require a param that only a translation chooses by, such as `formality` in
German. The plugin of `next.config` inlines the type generation, so it grows by 521 B min+gz. It is
Node tooling, never shipped to a visitor's browser. The owner approved 19,115 B, which was ceil(18,740 × 1.02) before the review fixes.
The baseline moves to the measured size (47,565 B min), because a budget is at most the baseline + 5 %.
No other budget, ceiling or cap changed.

| Row                   | Baseline | Measured | Budget before | Budget |
| --------------------- | -------: | -------: | ------------: | -----: |
| `fw-next-plugin-node` |   17,647 |   18,849 |        18,530 | 19,115 |
