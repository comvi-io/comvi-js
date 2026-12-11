# Cross-library size and ICU runtime comparison

What the comparison pages on comvi.io cite when they put a Comvi figure next to a figure for
another library, with one bundler configuration for every row, so the numbers are comparable with
each other. They are not comparable with figures produced elsewhere with a different bundler,
fixture or gzip level, and a ratio between two minimal fixtures describes those fixtures, not every
app.

**From 2026-12-11 the figures for comvi.io come from `equal-work/` only** (its README): `@comvi/*` 0.8.0 from npm,
every pair on equal work, which means number and date formatting on both sides or on neither.
The 2026-12-10 figures below put every other library's formatter (`vue-i18n`'s `n()` and `d()`,
`i18next`'s Intl formatter, `intl-messageformat` in `next-intl` and `svelte-i18n`) next to a Comvi
app without `useFormat()`; they are kept for the record and are no longer cited.

**The 2026-12-10 run (superseded): `@comvi/*@0.8.0-rc.4` from npm**, measured in three
self-contained npm packages next to this file, each with one command that installs, measures three
times, stops if the runs differ, checks the rendered text and writes `results-<UTC date>-comvi-<version>/`:

- `libs/`: `@comvi/core` and `@comvi/react` vs i18next, i18next-icu and react-i18next (esbuild);
- `vue/`: `@comvi/vue` vs vue-i18n and petite-vue-i18n (esbuild and Vite apps);
- `nuxt-0.8/`: `@comvi/nuxt` vs `@nuxtjs/i18n` (Nuxt app builds, client JS over a bare app).

Node 24.22.1, every competitor at the version pinned here:

- `libs/results-2026-12-10-comvi-0.8.0-rc.4/` (`./run.sh 0.8.0-rc.4`);
- `vue/results-2026-12-10-comvi-0.8.0-rc.4/` (`./run.sh 0.8.0-rc.4`);
- `nuxt-0.8/results-2026-12-10-comvi-0.8.0-rc.4/` (`./run.sh 0.8.0-rc.4`);
- `results-2026-12-10.json` / `.md` from `node measure.mjs` in this directory (the `/i18n` rows),
  run three times with identical tables (`results-2026-12-10-run2.md`, `-run3.md`), resolved
  packages in `environment-2026-12-10.txt`.

To re-measure on another published version, pass it to each `run.sh` and set the `@comvi/*`
versions in this directory's `package.json` before `pnpm install` and `node measure.mjs`
(Node 24; `CHROME=<Chromium executable>` when Playwright's own browser is missing).

The harness was ported to 0.8 on 2026-12-05 and first run on pre-publish tarballs; those results
are not kept, because no page may cite a pre-publish figure. Competitors were pinned to their npm
`latest` on 2026-12-05 (`libs/` and `vue/` on 2026-12-09).

This directory is a standalone package, deliberately outside the pnpm workspace, so the competitor
packages never enter the monorepo lockfile.

**The runtime figures (`bench.mjs`) were not re-run for 0.8**: they describe 0.6.0 only, and
`bench.mjs` still imports 0.6 names. Nothing in the ICU-runtime sections below may be cited for 0.8.

### What changed from the 0.6 harness

0.8 has one package per framework, ICU in the core's base (no `icuCompiler`, no `/icu` subpath, no
simple compiler) and the CDN loader as `cdn()` from each root. Every Comvi fixture imports from its
binding's root (`@comvi/core`, `@comvi/react`, `@comvi/vue`, `@comvi/svelte`, `@comvi/next`; the Nuxt rows reach the
module's runtime files by path, as Nuxt does). Every Comvi row therefore carries the ICU plural
engine; the Comvi rows next to a library with a plural engine render the same ICU plural text
(`{count, plural, one {# item} other {# items}}`), and the core row next to bare `i18next` keeps
the `{name}` message on both sides.

Rows dropped because 0.8 has no counterpart:

- every "without ICU" Comvi row, and the control "same plural text, simple compiler (no ICU)":
  0.8 has no simple compiler;
- `@comvi/next/client` (with and without ICU): the subpath is gone. Its successor is the 0.8
  client graph (the server `<I18nProvider>`'s client boundary, `<I18nClientOptions>`, `useI18n()`),
  the size gate's `fw-next-client-default`;
- `@comvi/next` root composed (`createNextI18n`, removed) and `@comvi/next/server` provider (the
  subpath is gone): replaced by the gate's `fw-next-server-default-loader` (`createGetI18n` from
  the root under `react-server`);
- `@comvi/nuxt` client runtime default, `@comvi/nuxt` everything composed (`@comvi/core/icu`,
  `/loader` are gone): replaced by the gate's `fw-nuxt-client`; `@comvi/nuxt/i18n` is now the
  gate's `fw-nuxt-i18n` (`defineI18nOptions` + `cdn()`);
- `@comvi/plugin-fetch-loader` (`cdnLoader`): `cdn()` from the root replaces it;
- the Nuxt app `comvi-nuxt-icu` (`comvi.icu: true`): the option is gone, ICU is always on.

Deleting a lockfile loses a pinned transitive resolution, which matters for reproducing a
measurement, so note where that record actually lives: `package.json` pins every competitor to an
exact version, and `results-<date>.json` records the resolved version of every package that
landed in every measured bundle. The figures can be traced without the lockfile; the lockfile only
makes re-installing faster.

## Run

```sh
cd scripts/size-compare
pnpm install                          # the local pnpm-workspace.yaml makes this dir its own root
node measure.mjs                      # writes results-<date>.json and results-<date>.md
NODE_ENV=production node bench.mjs    # refuses to run without NODE_ENV=production; run it three times
```

`pnpm-workspace.yaml` carries the build-script approvals esbuild needs (`allowBuilds`); pnpm 12
fails the install without them. The `overrides` key is where a pre-publish run points the
`@comvi/*` packages at local tarballs; it is not committed.

The committed `pnpm-lock.yaml` here resolves `@comvi/*` from the registry at `0.8.0-rc.4` (the
2026-12-10 install, pnpm 10.34.8). The lockfile in `nuxt/apps/comvi-nuxt` still records the
2026-12-05 pre-publish `file:` tarballs: that older Nuxt harness was not re-run for 0.8, whose
Nuxt figures come from `nuxt-0.8/`.

**The Node version is part of the measurement, and every result file names it.** esbuild emits the
same minified bytes on any Node, but zlib does not gzip them to the same size on every Node major.
Measured on these 27 rows on 2026-10-14, with the minified bytes identical on every one of them,
Node 26.9.0 against Node 24.20.0 runs from **118 B smaller to 8 B larger**, 25 rows smaller and 2
larger, at most 0.71 % of the row. The direction is not uniform and the size is not negligible, so
a figure is comparable only with another taken on the same Node major, and **every run here is made
on Node 24**, the major CI uses. Within that major the minor does not matter: 24.19.0 and 24.20.0
produce byte-identical output on all 27 rows, also checked on 2026-10-14, so the 2026-10-11
artifacts stay directly comparable with these. The artifacts of 2026-10-14 were taken on
**24.20.0**; those of 2026-10-11 on 24.19.0.

`results-2026-10-14-node26.json` and `-node26.md` are that same run on Node 26.9.0, kept as the
evidence for the paragraph above and for nothing else. **No public page cites a figure from those
two files.** Every number on the comparison pages comes from `results-2026-10-20.json`,
`nuxt/measure-2026-10-20.txt` and `nuxt/attribute-2026-10-20.txt` for sizes and from the
`bench-2026-10-14-run*.txt` files for runtime, all taken on Node 24.20.0.

`pnpm size`, the size gate in the repository root, has to be run on the same Node as this harness
for the two to be compared. Measured on its own 25 rows on 2026-10-14, Node 26.9.0 against Node
24.20.0 runs from 24 B smaller to 9 B larger, 21 rows smaller and 4 larger, so run them on
different Nodes and the gate and the harness look as if they disagreed. The same goes for `pnpm test:commit`, which is
red on Node 26.9.0 (the locale-detector suite's `localStorage` setup) and green on Node 24.

### The competitor control

Every competitor moved to a newer version for the 0.8 run (`i18next` 26.4.4 → 27.2.11, the
toolchain esbuild 0.28.0 → 0.28.2 and Node 24.20.0 → 24.22.1 too), so the control had to show
which change moved which row. On 2026-12-05 the competitor fixtures were re-run with this run's
esbuild 0.28.2 and Node 24.22.1 but the **0.6-era pins** (`i18next` 26.4.4, `vue-i18n` 11.4.14,
`intl-messageformat` 12.1.3, …, the `package.json` of 2026-10-20): `control-0.6-pins-2026-12-05.md`.
Every row whose packages are pinned directly reproduced its 2026-10-20 minified and gzip bytes
exactly: `i18next` 14,070, `i18next` + `i18next-icu` 25,749, the same plural text without the
plugin 14,075, `intl-messageformat` 9,894, `vue-i18n` 18,693 and 13,764. The toolchain did not
drift; the competitor figures in this run differ from 0.6's only because the competitors' own
versions changed. The rows that reach `intl-messageformat` or `use-sync-external-store` only
transitively (`use-intl/core`, `use-intl` (react), `next-intl`, and the two `react-i18next`
rows) moved by 16 to 303 B in the control, because that install had no lockfile and resolved newer transitive
versions; each measured run records every resolved version in its `results-<date>.md`.

The 0.6 control (2026-10-14, `i18next` 26.4.3 against 26.4.4) is in git history.

## Method: bundle size

The esbuild settings are those of `scripts/size-check.mjs`, the gate that guards Comvi's own sizes:
esbuild 0.28.2 (0.28.0 for the 0.6 runs), `bundle`, `minify`, `format: esm`, `platform: browser`, `target: es2020`,
`process.env.NODE_ENV` defined as `"production"` and `__DEV__` as `false`, the framework marked
external in every framework row (`react`, `react-dom`, `next`, `vue`), the single output file
measured minified and gzipped at level 9. One difference: the gate resolves `@comvi/*` imports
through its own exports-map plugin, this harness passes the conditions
`production, import, module, browser` to esbuild and lets it resolve the installed tarballs. On the
gate's own fixtures the two agree to the byte (on 0.8, all four mirrored rows; see the Comvi-only table
below). The two Next rows on the server side pass `react-server` first in the conditions, as Next's
server and middleware layers do and as the gate's rows do (`measure.mjs` takes conditions per row).

The metafile lists every package that landed in each bundle; the results table prints them with
the resolved version, so a figure can be traced to what it contains.

Each library fixture is the smallest app that does the same job: one message with one parameter,
one `t()` call, plus whatever the library needs to make that call. The exceptions are named in the
results table: `use-intl (react)` is a retention fixture that imports the
provider and the hook and references them, with no message of its own, because that entry is
the framework glue and a `t()` call there would not change what the bundler keeps; the Comvi-only
rows reuse the size gate's fixtures as they are (the middleware and Nuxt client fixtures retain
exports rather than call `t()`).

| Group            | Comvi (0.8, ICU in the base)                                                                          | Other                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| core             | `@comvi/core`, `{name}` message                                                                       | `i18next` (interpolation and suffix-key plurals in its own syntax)                                                                           |
| core+icu         | `@comvi/core`, the ICU plural text                                                                    | `i18next` + `i18next-icu`; the same plural text without the plugin, as the control; `intl-messageformat` alone; `use-intl/core`              |
| react            | `@comvi/react` (`createI18n`, `I18nProvider`, `useI18n`), the ICU plural text                         | `i18next` + `react-i18next` (`initReactI18next`, `I18nextProvider`, `useTranslation`); `use-intl` (`IntlProvider`, `useTranslations`)        |
| react+icu+loader | `@comvi/react` + `cdn()` from the same root, the ICU plural text                                      | `i18next` + `react-i18next` + `i18next-icu` + `i18next-http-backend`                                                                         |
| vue              | `@comvi/vue` (`createI18n`, `useI18n`), the ICU plural text                                           | `vue-i18n` 11, Composition API: a raw-string message with the runtime compiler, and a precompiled message function with the compiler dropped |
| svelte           | `@comvi/svelte` (`createI18n`, `setI18n`, `useI18n`), the ICU plural text                             | `svelte-i18n` 4 (`addMessages`, `init`, `get(format)`), the same ICU plural text                                                             |
| next-client      | `@comvi/next` client graph: the server provider's client boundary, `<I18nClientOptions>`, `useI18n()` | `next-intl` client entry (`NextIntlClientProvider`, `useTranslations`)                                                                       |

### Caveats a reader should know

- Since 0.8 every Comvi row carries the ICU plural engine. The core row puts that next to bare
  `i18next`, which carries its own suffix-key plurals but no ICU; the core+icu rows are the
  ICU-to-ICU comparison (`i18next` + `i18next-icu`, `use-intl/core`). `use-intl`, `next-intl` and
  `vue-i18n` always carry their plural engine, so every Comvi framework row renders the ICU plural
  text. `vue-i18n`'s own fixtures keep a `{name}` message: its compiler is in the bundle whatever
  the message, and it speaks its own plural syntax, not ICU.
- What ICU adds can no longer be measured on the Comvi side: 0.8 has no simple compiler to
  subtract. On the other side it is still `i18next` + `i18next-icu` minus the same plural text on
  bare `i18next`. `intl-messageformat` alone is listed as a fact about that package and carries no
  ratio, because Comvi has no standalone equivalent to put next to it.
- The two Next client rows do the same job since 2026-12-10: each renders the same ICU plural
  message through its client provider and hook with `react-dom/server` (external on both sides),
  and `check-next-render.mjs` runs both bundles and prints `<p>2 items</p>` for each
  (`next-render-check-2026-12-10.log`). The Comvi row gets the catalog the server would hand
  over; no locale routing is in either row.
- `vue-i18n` is measured twice, with the feature flags a production Vite build would set
  (`__VUE_I18N_FULL_INSTALL__`, `__VUE_I18N_LEGACY_API__`, `__INTLIFY_PROD_DEVTOOLS__`,
  `__VUE_PROD_DEVTOOLS__` all `false`): once with the runtime message compiler kept, which is what
  an app gets when it ships JSON and compiles at runtime like Comvi does, and once with
  `__INTLIFY_DROP_MESSAGE_COMPILER__` set on a fixture whose message is already a message
  function in the shape `@intlify/unplugin-vue-i18n` emits (`fixtures/vue-i18n-precompiled.ts`;
  the function was executed in Node and renders `Hello, world!`). The smaller of the two is the
  fair floor for vue-i18n.
- The Svelte pair is equal work only because both sides render the same ICU plural text with
  `count` 2: `svelte-i18n` renders ICU through `intl-messageformat` (its own dependency, 10.7.18
  in this run, not the 12.2.1 pinned for the core rows), so its fixture uses the ICU message and
  not a `{name}` one. Both fixtures were executed and print `2 items`. `svelte` and `svelte/*` are
  external on both rows. `@comvi/svelte` ships its `<T>` component and its reactive cell as
  `.svelte` / `.svelte.js` sources that the app's own Svelte plugin compiles; `measure.mjs`
  compiles them with `svelte/compiler` (pinned 5.60.2, `generate: "client"`, `dev: false`), as the
  size gate's `svelteComponentPlugin` does. The compiled `<T>` is not tree-shaken: 2,171 of the
  row's 14,868 minified bytes, though the fixture does not render it (the gate's Svelte rows carry
  it too). `svelte-i18n` has no such file.
- Solid has no pair. `@solid-primitives/i18n` (read at 2.2.1 and 3.0.1) is a dictionary and
  template primitive of about 4.8 kB with no plural engine and no ICU, so no fixture could make it
  do the work the Comvi row does; a size pair would not be equal work.
- `use-intl/core` pulls in `react` through a shared chunk that imports `cloneElement` and
  `isValidElement` for rich-text formatting; `react` is marked external in that row so the number
  is the library, not React.
- `next-intl` is measured on its client entry only. Its server entry and middleware are not in the
  table, and the Comvi server and middleware rows are Comvi-only, with no paired row.
- `@nuxtjs/i18n` cannot be bundled by esbuild outside Nuxt (it depends on Nuxt's virtual modules),
  so it is not in this table. See the Nuxt section for a comparison made with Nuxt's own build.
- A minimal fixture is a floor. A real app pulls in more of every library, and the ratio between two
  floors describes these fixtures, not an app in general.

## Method: ICU runtime

`bench.mjs`, Node, `NODE_ENV=production` (the script refuses to run otherwise, so every library
takes its production branch), the same message text for every library that speaks ICU, 7 rounds,
median reported. The 2026-10-14 figures are the median of eight runs. Scenarios:

- **warm, static key**: `t("key")` on a message with no parameters, the most common call in a UI;
  the `intl-messageformat` row is a reused formatter instance with no key lookup, so it is a floor
  for the formatting step, not a library figure.
- **warm, one parameter**: `t("key", { name })` on `Hello, {name}!` (`{{name}}` in i18next's own
  syntax), the second most common call.
- **warm, same output** (the row the pages cite for plurals): the `#` message
  (`{count, plural, one {# item} other {# items}} in {name}`), written the same way on every
  library. From `@comvi/core` 0.6.0 Comvi formats `#` for the locale as ICU MessageFormat defines
  it, so this is one message text, one kind of work and one output on every side; in 0.5.0 the
  Comvi side had to pass the count through `formatNumber()` as `{n}` to reach the same string, and
  that fixture is kept as a second Comvi row so the two shapes can be compared. Every library
  produces the same localized string, `1,234 items in cart`, checked by assertion. vue-i18n has no
  `#`; it formats through its named number format (`n(x, "decimal")`), its documented cached path,
  into `{n}`; `n(x)` without a name is about 8 times slower and is not used.
- **warm, equal work**: the count passed pre-formatted as `{n}` and interpolated in both plural
  branches; every library does plural selection plus interpolation and no number formatting.
- **warm, small count**: the same `#` message with counts 0..3 instead of 1234..1237. Both sides
  localize `#`, so the work is equal; what the row shows is the integer fast path Comvi's `#` takes
  for counts under 1000. Until 0.6.0 this row compared unequal work (Comvi inserted
  `String(count)`) and was shown but not cited.
- **catalog**: one instance per library holding 5,000 distinct messages, each formatted exactly
  once per round; the timer covers building the instance with its catalog, parsing and the first
  format of every message, with the count passed pre-formatted (`{n}`), so it measures setup and
  parsing, not number formatting. Message ids are unique across warmup and all rounds, so no
  module-level cache from an earlier round can serve a later one, and they restart at the same
  fixed width for every library so none parses longer text than another; one message of a fresh
  catalog is asserted before timing. `intl-messageformat` appears
  twice, with a formatters object shared across its instances (its best case) and with the default
  per-instance formatters. This is the "first render of a catalog" case.
- `vue-i18n` has no ICU; it runs on its own pipe-plural syntax
  (`{n} item in {name} | {n} items in {name}`), so its rows are "the same job in its own format",
  not an ICU implementation.

### What these runtime numbers are, and when one may be cited

**The machine is a desktop under normal use, not an idle benchmark host.** An Apple M1 Max running
a browser, a container runtime and whatever else the day involves; its one-minute load average sits
around 5 to 8 and waiting for it to go idle is not something that happens. Two consequences, and
both belong on the label rather than in a footnote:

- **The comparison is within-run; the absolute rates are specific to this machine.** Every library
  in a cited comparison is measured inside the same invocation of `bench.mjs`, seconds apart, so a
  load disturbance moves both sides of a comparison together and the ratio survives it. Read
  "Comvi's compiler formats this plural N times faster than i18next-icu does"; do not read the
  absolute million-calls-a-second figure as what your server will do.
- **A run disturbed unevenly is thrown away, not published.** That is what the spread check below
  is for, and it is the real guarantee here, stronger than a quiet-machine claim nobody else could
  reproduce.

`bench-table.mjs` enforces the following rather than leaving it to whoever runs the harness.

- **A sane run, or no table.** Every run prints its one-, five- and fifteen-minute load average in
  its first line and again at its last, together with its Node version and `NODE_ENV`. A run is
  refused outright if its header is missing, if it did not finish, if it was not a production run,
  or if its one-minute load average was 9 or more at the start. That threshold rejects a
  pathological run, not a busy one, and busy is the normal state of this machine.
- **A real window on every cited row, or no table.** No cited sample may be shorter than 450 ms.
- **Precision matched to the measurement.** A cited figure is the median of every run passed, at
  two significant figures. The run-to-run range of a cited row is 2.1 % to 9.9 %, so at two
  significant figures the variation sits at or below the last printed digit; a third digit would
  be claiming precision that is not there. The full range of each row is printed beside it.
- **The spread is reported, not enforced.** An earlier version of this script refused to emit a
  table unless three consecutive runs agreed within 3 % on all eighteen cited rows. That is a
  conjunction over eighteen rows against a per-row floor of up to 10 %, so it failed almost surely
  however good the measurement was: six triples failed in a row on rotating offenders, which is
  the signature of a noise floor rather than of a broken row. Printing fewer digits is the correct
  response to noise; refusing to print is not.

**Why the window is 500 ms, and not whatever a round happens to take.** The first 0.6.0 attempt at
this table used one fixed count of 200,000 calls for every library and one instance of 5,000
messages for every catalog row. That made a sample last anywhere from 3 ms to 1,200 ms depending on
the library, and the short samples would not hold still: run to run, the catalog row for
`intl-messageformat` moved 25 % on a 52 ms sample and the one for `i18next` + `i18next-icu` moved
24 % on a 136 ms sample, while every sample over 500 ms stayed inside 2 %. A sample of a few tens
of milliseconds cannot average out one scheduler slice handed to something else on the machine, and
taking more runs does not fix that, it only decides the question by luck. So the per-sample work
was raised, per library, until no single scheduler slice could move a row.

Which rows that made fragile is the opposite of what one might guess, and it is worth recording.
Comvi's warm rows were the steadiest in the set all along, fast enough that seven rounds average
cleanly. The **catalog** rows were the fragile ones on every side, Comvi's and the competitors'
alike, purely because each sample was short.

### Why the harness checks what it checks

Each guard here exists because something passed without it. They are written down because the
next person to touch this file will otherwise relax them, and all four share one shape: a
measurement that looked fine because nothing failed.

**The id width is derived, not chosen.** A catalog id is part of the message text, and the message
text is what the compiler caches on, so every id has to be the same number of characters, or the
later messages of a run parse longer text than the earlier ones and a library that needs more
blocks parses longer text than one that needs fewer. The ids were padded to six digits, which was
right while a sample was one block of 5,000 and silently stops padding at 1,000,000. Scaling to a
500 ms sample costs millions of ids per library, so the first version of that change crossed the
line and nothing failed; the numbers would simply have been quietly unfair, in Comvi's favour on
the rows where Comvi needs the most blocks. The width now comes from the block ceiling and is
checked there: 204,805,000 ids, first and last the same length.

**Stability is measured on throughput, not on elapsed time.** While every library ran a fixed
200,000 calls, elapsed time was the measurement and comparing it run to run was right. Once the
sample size is calibrated per run, a run that chose a larger count simply takes longer, so two
runs agreeing on throughput to 1 % can differ by 80 % in milliseconds. Scored that way the runs
looked hopeless, worst spread 97 %; scored on `n / ms` the same runs came out at 8 %. The rate
column cannot be used either, being rounded to two decimals, which is 6 % of a figure like
0.17 M ops/s. Only full-precision throughput is invariant to both.

**The window is checked against the timed median, not the calibration.** Calibration stops at the
first pass that reaches the target, so a pass slowed by something else on the machine settles on a
count that is too small, and the timed rounds then come in under the window on a quieter moment.
That is what put the `i18next` static-key row at 352 ms against a 450 ms floor, and it is what
both failures in the best triple traced back to. The count is now raised until the reported median
really spans the window.

**A guard is only as strict as the claim it protects.** The stability requirement first covered
every row in the table, including every `intl-messageformat` row and the equal-work and
small-count scenarios, none of which any page prints a figure for. That did not make the published
numbers safer; it blocked work on rows nothing rested on. The requirement now covers the eighteen
rows the pages actually cite, listed in `bench-table.mjs` as `CITED` and keyed by scenario as well
as by library, because the same library is cited in one scenario and reference-only in another.

### What one sample consists of

Each line of a run file ends with the count that line measured, as `n=`, so the exact figure behind
every number is in the artifact. The counts are chosen by the harness, not written down here: a
library gets as many calls as it needs to fill the window, and the work per call is identical on
every side of a comparison.

`node bench-table.mjs bench-<date>-run1.txt bench-<date>-run2.txt bench-<date>-run3.txt` prints
the table below on stdout and the per-row spread on stderr, and exits non-zero if any condition
fails. No median in this file is typed by hand.

Micro-benchmarks of a formatter that takes under a microsecond per call do not decide a UI; a
page formats hundreds of strings, not millions, and on the client the difference is invisible. Where
it shows is server-side rendering and edge functions, which pay the per-call cost on every request
for every string on the page, and cold starts that create an instance and parse a catalog per
request or per isolate, which is the catalog row.

## Results

### Size, min+gz bytes, measured 2026-12-10 on `@comvi/*@0.8.0-rc.4` from npm

Node v24.22.1, esbuild 0.28.2, three runs with identical tables. Full table with the packages in
each bundle: `results-2026-12-10.md`; raw data: `results-2026-12-10.json`. Until `equal-work/`
replaced them, the compare pages (i18next, vue-i18n, @nuxtjs/i18n) cited `libs/`, `vue/` and
`nuxt-0.8/`, and the size block on comvi.io/i18n took each pair from where it was measured: Vue from `vue/`
(`comvi-vue` against `vue-i18n-precompiled-ast-plural`), React from `libs/` (`comvi-react` against
`i18next-react-plural`), Nuxt from `nuxt-0.8/` (`comvi-nuxt-plural` against
`nuxt-i18n-plural-lean`), and Next, Svelte and vanilla from this table (`next-client`, `svelte`,
`core`). The table's `react` and `vue` competitor rows (18,756 and 15,569) are greeting fixtures
and are not on the site.

| Group                                                                        |                        Comvi 0.8 |                                                            Other | Ratio |
| ---------------------------------------------------------------------------- | -------------------------------: | ---------------------------------------------------------------: | ----: |
| core, `{name}` on both sides (Comvi carries ICU, i18next suffix-key plurals) |              `@comvi/core` 5,402 |                                         `i18next` 27.2.11 16,451 |  3.0× |
| core, ICU plural on both sides                                               |              `@comvi/core` 5,412 |                           `i18next` + `i18next-icu` 2.7.1 29,313 |  5.4× |
| core, ICU plural on both sides                                               |                            5,412 |                                    `use-intl/core` 4.15.1 11,832 |  2.2× |
| what ICU adds to i18next, same message text, no ratio                        |                                — |  `i18next-icu` + `intl-messageformat`: +12,857 (29,313 − 16,456) |     — |
| the ICU engine alone, no ratio                                               |                                — |               `intl-messageformat` 12.2.1 with its parser 10,066 |     — |
| react (Comvi renders the ICU plural; i18next has no ICU)                     |             `@comvi/react` 6,190 |                        `i18next` + `react-i18next` 18.0.3 18,756 |  3.0× |
| react, ICU on both sides                                                     |                            6,190 |                                         `use-intl` 4.15.1 12,124 |  2.0× |
| react + ICU + loader                                                         |   `@comvi/react` + `cdn()` 6,697 |          `i18next` + `react-i18next` + ICU + http-backend 34,387 |  5.1× |
| vue, plural engine on both sides                                             |               `@comvi/vue` 6,300 |                 `vue-i18n` 11.4.25, runtime compiler kept 20,561 |  3.3× |
| vue, plural engine on both sides                                             |                            6,300 | `vue-i18n` 11.4.25, precompiled message, compiler dropped 15,569 |  2.5× |
| svelte, ICU plural on both sides                                             |            `@comvi/svelte` 7,254 |                                       `svelte-i18n` 4.0.1 15,296 |  2.1× |
| next client, ICU on both sides                                               | `@comvi/next` client graph 7,396 |                                 `next-intl` 4.16.3 client 13,184 |  1.8× |

Every competitor row except `next-intl` (whose fixture changed, see the caveats) reproduces the
2026-12-05 run to the byte; the Comvi rows moved with the 0.8 code between the pre-publish
tarballs and rc.4, and the Next row also with its fixture.

Comvi is smaller in every pair. The closest is the Next client row, 1.8×, where both rows render
the same ICU plural (see the caveats).

Against 0.6.0 (2026-10-20) the Comvi rows are not comparable one to one, because the fixtures
changed with the API: every 0.8 row carries ICU, where the 0.6 rows chose. On the other side every
competitor moved by its own version bump (control above): `i18next` 14,070 → 16,451
(26.4.4 → 27.2.11), `vue-i18n` 18,693 → 20,561 and 13,764 → 15,569 (11.4.14 → 11.4.25). The
`next-intl` row is not comparable with 0.6's: its fixture now renders a message.

### Comvi-only rows, `@comvi/*@0.8.0-rc.4` from npm, min+gz bytes

The size gate's fixtures, externals, defines and conditions, bundled from the npm packages
(`results-2026-12-10.md`):

| Row                                                                                |  Bytes |
| ---------------------------------------------------------------------------------- | -----: |
| `@comvi/next` server, `createGetI18n` + `handover` (fw-next-server-default-loader) |  6,638 |
| `@comvi/next/middleware` (fw-next-middleware-edge)                                 |  6,097 |
| `@comvi/nuxt` client graph (fw-nuxt-client)                                        | 15,366 |
| `@comvi/nuxt/i18n`, `comvi.i18n.ts` (fw-nuxt-i18n)                                 |    751 |

## Results, 0.6.0 (superseded, kept for the record)

### Size, min+gz bytes, measured 2026-10-20 on Comvi 0.6.0 from npm

Node v24.20.0, esbuild 0.28.0. The full table with the packages inside each bundle is in
`results-2026-10-20.md`; the raw data in `results-2026-10-20.json`. The pre-publish run of
2026-10-14 and the 0.5.0 run of 2026-10-11 are kept beside it under their own dates.

| Group                                                                                                                           |                            Comvi |                                                                        Other | Ratio |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------: | ---------------------------------------------------------------------------: | ----: |
| core, interpolation only on the Comvi side                                                                                      |              `@comvi/core` 5,607 |                                                             `i18next` 14,070 |  2.5× |
| core+icu                                                                                                                        |        `@comvi/core` + ICU 6,843 |                                             `i18next` + `i18next-icu` 25,749 |  3.8× |
| core+icu                                                                                                                        |                            6,843 |                                                       `use-intl/core` 11,277 |  1.6× |
| what ICU adds, same message text on both sides                                                                                  |           +1,223 (6,843 − 5,620) | `i18next-icu` + `intl-messageformat` on `i18next`: +11,674 (25,749 − 14,075) |  9.5× |
| the ICU engine alone, no ratio                                                                                                  |                                — |                                   `intl-messageformat` with its parser 9,894 |     — |
| react, without the ICU compiler on the Comvi side and without `i18next-icu` on the other (i18next keeps its suffix-key plurals) |             `@comvi/react` 7,606 |                                           `i18next` + `react-i18next` 19,660 |  2.6× |
| react, ICU on both sides                                                                                                        |       `@comvi/react` + ICU 8,808 |                                                            `use-intl` 11,567 |  1.3× |
| react+icu+loader                                                                                                                |                           12,157 |                      `i18next` + `react-i18next` + ICU + http-backend 33,865 |  2.8× |
| vue, plural engine on both sides                                                                                                |         `@comvi/vue` + ICU 8,935 |                                      `vue-i18n` runtime compiler kept 18,693 |  2.1× |
| vue, plural engine on both sides                                                                                                |                            8,935 |             `vue-i18n` precompiled message function, compiler dropped 13,764 |  1.5× |
| vue, Comvi without ICU, for reference                                                                                           |               `@comvi/vue` 7,709 |                                                                            — |     — |
| next-client, ICU on both sides                                                                                                  | `@comvi/next/client` + ICU 9,427 |                                                    `next-intl` client 12,512 |  1.3× |
| next-client, Comvi without ICU, for reference                                                                                   |       `@comvi/next/client` 8,209 |                                                                            — |     — |

What moved between 0.5.0 and 0.6.0: every Comvi row with the ICU compiler grew by 320 to 338 bytes
and every row without it by 153 to 181, which is `#` being formatted for the locale plus the editor
loader `devtools()` installs. `@comvi/next` root composed went **down** 50 bytes, because
`createNextI18n` no longer composes discovery. On the other side only `i18next` moved, from 26.4.3
to 26.4.4; `intl-messageformat`, `use-intl`, `next-intl` and `vue-i18n` reproduced their 2026-10-11
bytes exactly, which is the control that says the toolchain did not drift.

### Comvi-only rows, 0.6.0, min+gz bytes

The same fixtures and externals as the size gate, bundled from the published packages with the
configuration above:

| Row                                                        |  Bytes |
| ---------------------------------------------------------- | -----: |
| `@comvi/next` root composed (fw-next-root-composed)        | 10,105 |
| `@comvi/next/server` provider (fw-next-server-provider)    |  1,980 |
| `@comvi/next/middleware` (fw-next-middleware-edge)         |  2,045 |
| `@comvi/nuxt` client runtime (fw-nuxt-client-default)      |  8,729 |
| `@comvi/nuxt/i18n` entry, nothing external (fw-nuxt-i18n)  |  9,646 |
| `@comvi/nuxt` everything composed (fw-nuxt-full-composite) | 14,499 |

Five of the six match `scripts/size-check.mjs` on the same code to the byte, Node 24.20.0 on both
sides. The server-provider row is 1,980 B here and 2,052 B in the gate: the gate resolves
`@comvi/*` imports through its own exports-map plugin, this harness lets esbuild resolve the
installed tarballs, and the two walk the `*/client/ComviClientProvider.js` external slightly
differently. The pages cite the harness figure, because the page states this harness as its method;
both numbers are recorded here. The two Nuxt entries that compose `devtools()` carry the editor
loader, which is why `fw-nuxt-i18n` grew 1,121 bytes over 0.5.0 and `fw-nuxt-full-composite` 1,138,
while `fw-nuxt-client-default`, which does not compose it, grew 166.

### ICU runtime, 2026-10-14, the median of eight runs, on 0.6.0 before publication (`a74da136`)

**0.6.0 only; not re-run for 0.8, not citable for 0.8.**

Apple M1 Max, darwin arm64, Node v24.20.0, `NODE_ENV=production`, one-minute load average at the
start of each run 3.09, 4.35, 4.42, 4.51, 5.09, 3.95, 3.86, 4.50. Warm rows in million calls per
second, catalog rows in thousand messages per second. Higher is better in every row. Bold is a row
a comparison page prints a figure for; the rest are reference. `intl-messageformat` is not an i18n
library, it is the ICU engine inside `i18next-icu`, `use-intl` and `next-intl`, kept as the
reference for what the formatting step alone costs, and no page cites it.

**Every cited figure is the median of the eight runs, rounded to two significant figures**, which
is the precision this measurement supports: the run-to-run range of a cited row is 2.1 % to 9.9 %,
and at two significant figures that variation sits at or below the last printed digit. The fourth
column is the full range across the eight runs, so the rounding hides nothing. Both tables below
come from `node bench-table.mjs bench-2026-10-14-run*.txt`; no figure in them is typed by hand.

| Scenario                         | Library                                                            | Median of 8 runs | Range over the 8 |
| -------------------------------- | ------------------------------------------------------------------ | ---------------: | ---------------: |
| warm, static key                 | `@comvi/core`, simple compiler                                     |       **59 M/s** |      57.50-59.36 |
| warm, static key                 | `@comvi/core` + `icuCompiler`                                      |       **44 M/s** |      42.43-46.49 |
| warm, static key                 | reference, not a library: `intl-messageformat` instance reused     |           51 M/s |      48.86-51.19 |
| warm, static key                 | `i18next`, no plugins                                              |     **0.60 M/s** |        0.59-0.62 |
| warm, static key                 | `use-intl/core` translator                                         |      **7.3 M/s** |        7.28-7.44 |
| warm, static key                 | `vue-i18n`                                                         |     **0.36 M/s** |        0.33-0.36 |
| warm, one parameter              | `@comvi/core`, simple compiler                                     |       **16 M/s** |      14.86-16.48 |
| warm, one parameter              | `@comvi/core` + `icuCompiler`                                      |       **15 M/s** |      13.80-14.97 |
| warm, one parameter              | reference, not a library: `intl-messageformat` instance reused     |          5.8 M/s |        5.20-5.79 |
| warm, one parameter              | `i18next`, no plugins, `{{name}}`                                  |     **0.49 M/s** |        0.47-0.50 |
| warm, one parameter              | `use-intl/core` translator                                         |     **0.34 M/s** |        0.33-0.34 |
| warm, one parameter              | `vue-i18n`, `{name}`                                               |     **0.32 M/s** |        0.30-0.33 |
| warm, same output                | `@comvi/core` + `icuCompiler`, `#`                                 |      **1.4 M/s** |        1.33-1.39 |
| warm, same output                | `@comvi/core` + `icuCompiler`, `formatNumber()` into `{n}`         |          1.2 M/s |        1.13-1.19 |
| warm, same output                | `intl-messageformat`, instance reused, `#`                         |         0.61 M/s |        0.59-0.62 |
| warm, same output                | `i18next` + `i18next-icu`, `#`                                     |     **0.25 M/s** |        0.24-0.25 |
| warm, same output                | `use-intl/core` translator, `#`                                    |     **0.22 M/s** |        0.21-0.22 |
| warm, same output                | `vue-i18n`, pipe plural, `n(x, "decimal")` into `{n}`              |     **0.20 M/s** |        0.19-0.20 |
| warm, equal work (pre-formatted) | `@comvi/core` + `icuCompiler`                                      |          2.3 M/s |        2.24-2.34 |
| warm, equal work (pre-formatted) | reference, not a library: `intl-messageformat` instance reused     |         0.95 M/s |        0.94-0.97 |
| warm, equal work (pre-formatted) | `i18next` + `i18next-icu`                                          |         0.30 M/s |        0.29-0.31 |
| warm, equal work (pre-formatted) | `use-intl/core` translator                                         |         0.25 M/s |        0.24-0.25 |
| warm, equal work (pre-formatted) | `vue-i18n`, pipe plural                                            |         0.28 M/s |        0.26-0.28 |
| warm, small count (`#`, 0..3)    | `@comvi/core` + `icuCompiler`, `#`                                 |          2.2 M/s |        2.19-2.25 |
| warm, small count (`#`, 0..3)    | `intl-messageformat`, instance reused, `#`                         |         0.63 M/s |        0.62-0.64 |
| catalog                          | `@comvi/core` + `icuCompiler`                                      | **350 K msgs/s** |      340.3-361.1 |
| catalog                          | `intl-messageformat`, new instance per message, shared formatters  |      99 K msgs/s |       94.3-106.9 |
| catalog                          | `intl-messageformat`, new instance per message, default formatters |      50 K msgs/s |        46.3-50.9 |
| catalog                          | `i18next` + `i18next-icu`, one instance                            |  **38 K msgs/s** |        37.3-38.6 |
| catalog                          | `use-intl/core`, one translator                                    |  **57 K msgs/s** |        55.8-58.5 |
| catalog                          | `vue-i18n`, one instance, pipe plural                              |  **44 K msgs/s** |        43.0-44.9 |

| Scenario                         | One sample, per library                                                                                |      Window |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------: |
| warm, static key                 | 200 k calls (`vue-i18n`) to 22.8 M-44.9 M (`@comvi/core` + `icuCompiler`)                              | 508-1028 ms |
| warm, one parameter              | 200 k calls (`use-intl/core` translator) to 13.9 M-15.1 M (`@comvi/core`, simple compiler)             |  519-941 ms |
| warm, same output                | 200 k calls (`i18next` + `i18next-icu`, `#`) to 725 k-1.2 M (`@comvi/core` + `icuCompiler`, `#`)       | 538-1074 ms |
| warm, equal work (pre-formatted) | 200 k calls (`i18next` + `i18next-icu`) to 1.2 M (`@comvi/core` + `icuCompiler`)                       |  510-848 ms |
| warm, small count (`#`, 0..3)    | 400 k calls (`intl-messageformat`, instance reused, `#`) to 1.2 M (`@comvi/core` + `icuCompiler`, `#`) |  536-648 ms |
| catalog                          | 20 k messages (`i18next` + `i18next-icu`, one instance) to 180 k-320 k (`@comvi/core` + `icuCompiler`) |  505-930 ms |

Run-to-run spread of each cited row, worst first, as a fraction of its median:

```
    9.9 %  warm, one parameter / `@comvi/core`, simple compiler   14.86-16.48
    9.2 %  warm, static key / `@comvi/core` + `icuCompiler`   42.43-46.49
    9.0 %  warm, same output / `vue-i18n`, pipe plural, `n(x, "decimal")` into `{n}`   0.19-0.20
    8.3 %  warm, static key / `vue-i18n`   0.33-0.36
    7.9 %  warm, one parameter / `vue-i18n`, `{name}`   0.30-0.33
    7.9 %  warm, one parameter / `@comvi/core` + `icuCompiler`   13.80-14.97
    6.0 %  catalog / `@comvi/core` + `icuCompiler`   340.3-361.1
    5.7 %  warm, one parameter / `i18next`, no plugins, `{{name}}`   0.47-0.50
    5.1 %  warm, one parameter / `use-intl/core` translator   0.33-0.34
    4.9 %  catalog / `use-intl/core`, one translator   55.8-58.5
    4.8 %  warm, static key / `i18next`, no plugins   0.59-0.62
    4.7 %  warm, same output / `@comvi/core` + `icuCompiler`, `#`   1.33-1.39
    4.3 %  catalog / `vue-i18n`, one instance, pipe plural   43.0-44.9
    4.1 %  warm, same output / `i18next` + `i18next-icu`, `#`   0.24-0.25
    3.4 %  catalog / `i18next` + `i18next-icu`, one instance   37.3-38.6
    3.2 %  warm, static key / `@comvi/core`, simple compiler   57.50-59.36
    2.9 %  warm, same output / `use-intl/core` translator, `#`   0.21-0.22
    2.1 %  warm, static key / `use-intl/core` translator   7.28-7.44
```

The exact console output of each run is in `bench-2026-10-14-run1.txt` through `-run8.txt`, each
with its Node version, its load average and its per-row sample size; the three 0.5.0 runs are in
`bench-2026-10-11-run1.txt` through `-run3.txt`, taken with a fixed sample size and so not
comparable row for row with these. An earlier version of this
benchmark (2026-10-10) used a `#` message for every library and a "cold" row that created a new
instance per call with ids repeated across rounds; a review found both unfair (unequal work; a
module-level cache in vue-i18n served later rounds; the `intl-messageformat` row paid Intl
initialization per instance). Those rows were replaced by the scenarios above and the pages
re-cited; a third review pass then made the catalog ids restart at a fixed width per library and
added the catalog assertion. On 2026-10-14 the `#` asymmetry that made one row uncitable
disappeared on its own: `@comvi/core` 0.6.0 formats `#` for the locale, so the same-output row is
now one message text on every side and the former "default `#`" row became equal work.

## Where the Comvi figures come from

On the 2026-12-05 pre-publish tarballs the four Comvi-only rows reproduced `scripts/size-check.mjs`
on the same commit to the byte; the 2026-12-10 run on npm was not cross-checked against the gate.
The paired Comvi rows use this harness's own fixtures, which differ from the gate's (the gate's
framework fixtures render a component, these log the instance and the hooks, like the competitor
fixtures; `comvi-core-plural` has one message where the gate's `core-icu` has two). Public pages cite the
harness figure, the method they state. Run the gate on the same Node major as the harness: gzip
output differs between Node majors. The 0.6.0 cross-check (all rows but `fw-next-server-provider`
to the byte) is in git history.

## Nuxt: measured with Nuxt's own build

`@nuxtjs/i18n` depends on Nuxt's virtual modules and cannot be bundled by esbuild on its own, so
the two Nuxt modules are compared with `nuxi build` instead. `nuxt/apps/` holds three one-string
apps (`bare`, `nuxt-i18n`, `comvi-nuxt`; the 0.6 `comvi-nuxt-icu` app is gone with `comvi.icu`),
all three render `Hello, world!`, and in the two i18n apps the messages sit outside the measured
JavaScript. Both i18n apps carry their plural engine (`@comvi/core`'s ICU, `vue-i18n`'s message
compiler), so the same `{name}` message on both sides is equal work;
`nuxt/measure.mjs` sums every client JavaScript file under `.output/public/_nuxt/` (minified, gzip
level 9, brotli 11) and reports the delta over the bare app, for the whole build and for the entry
file alone (entry-file bytes exclude the other chunks and anything a browser may prefetch in the
background). The entry chunk is read from Nuxt's client manifest
(`.nuxt/dist/server/client.manifest.mjs`, the record marked `isEntry`) or from a prerendered
`index.html`; when neither is present the entry row says so instead of guessing.
`nuxt/attribute.mjs` attributes minified bytes to packages from a source-mapped build.
`nuxt/REPORT.md` is the full run with every config, command and version.

**Build the Nuxt apps OUTSIDE the repository.** The apps sit inside it, so Node resolution walks up
into every `node_modules` above them, and Vite bundles what it finds there. The 2026-10-14 run
found a second copy of `vue-i18n` from this directory's own install (10,350 minified bytes charged
to the competitor). The 2026-12-05 run, with that install moved aside, still found `destr`,
`ofetch` and a second `ufo` from the worktree root's monorepo install, in both i18n apps (+1,181
gzip bytes on the Comvi app, +1,236 on `@nuxtjs/i18n`); a checkout under `js-sdk/.worktrees/` also
has `js-sdk/node_modules` above it. So copy the apps to a directory with no `node_modules` above
it and build there. Any app whose source map names a path with four or more `../` segments is
contaminated and the build has to be repeated; the check is the last line below.

```sh
N=/tmp/size-compare-nuxt && mkdir -p $N    # nothing named node_modules in any parent
for a in bare nuxt-i18n comvi-nuxt; do
  rsync -a --exclude node_modules --exclude .output --exclude .nuxt scripts/size-compare/nuxt/apps/$a/ $N/$a/
  cp -R $N/$a $N/sm-$a && perl -pi -e 's/defineNuxtConfig\(\{/defineNuxtConfig({\n  sourcemap: { client: true, server: false },/' $N/sm-$a/nuxt.config.ts
done
for d in $N/*; do (cd $d && pnpm install --no-frozen-lockfile && pnpm nuxi build); done
cd $N && node <repo>/scripts/size-compare/nuxt/measure.mjs bare comvi-nuxt nuxt-i18n
node <repo>/scripts/size-compare/nuxt/attribute.mjs sm-bare sm-nuxt-i18n sm-comvi-nuxt
cat sm-*/.output/public/_nuxt/*.map | grep -o '"[^"]*node_modules/[^"]*"' | grep -c '"\(\.\./\)\{4,\}'   # must print 0
```

### Results on 0.8

This older harness was not re-run for 0.8. The 0.8 Nuxt figures come from `nuxt-0.8/` (a plural
message on both sides, three builds, render-checked): `nuxt-0.8/results-2026-12-10-comvi-0.8.0-rc.4/`.

### Results, 0.6.0 (superseded): Nuxt 4.6.1, @nuxtjs/i18n 10.6.0, @comvi/nuxt 0.6.0 from npm, 2026-10-20, Node 24.20.0

| App                                             | JS files |   min B | gzip B | Δ gzip vs bare | entry file gzip | Δ entry vs bare |
| ----------------------------------------------- | -------: | ------: | -----: | -------------: | --------------: | --------------: |
| bare                                            |        4 | 144,943 | 54,453 |              — |          49,165 |               — |
| @nuxtjs/i18n                                    |        5 | 229,147 | 82,572 |        +28,119 |          79,516 |         +30,351 |
| @comvi/nuxt, default compiler                   |        4 | 184,796 | 66,882 |        +12,429 |          63,890 |         +14,725 |
| @comvi/nuxt, `icu: true` (ICU compiler enabled) |        4 | 187,965 | 68,071 |        +13,618 |          65,079 |         +15,914 |

The bare and `@nuxtjs/i18n` apps reproduce their 2026-10-10 minified bytes exactly, 144,943 and
229,147, which is the control that says this build is the same build; their gzip totals differ by
a few bytes, from the chunk hashes in the manifest. On the Comvi side 0.6.0 adds 163 gzip bytes with
the default compiler and 379 with `icu: true` over 0.5.0.

Per package, minified bytes in the entry chunk (from the source-mapped build of the default-compiler
app): `@nuxtjs/i18n` 21,479 + `@intlify/message-compiler` 16,905 + `@intlify/core-base` 14,966 +
`vue-i18n` 14,589 + `@intlify/shared` 3,363 on one side; `@comvi/core` 16,734 + `@comvi/nuxt` 6,127 +
`@comvi/vue` 5,706 on the other (19,878 for `@comvi/core` in the `icu: true` app); in the Comvi apps
3,568 bytes no longer map to a source file, against none on 2026-10-14. Every
`@nuxtjs/i18n`-side figure is unchanged from 2026-10-10. Both pull the same `cookie-es`, `ohash`
and `klona` for the locale cookie.

### Caveats

These were checked on 0.6.0; on 0.8 only the rendered string, the HTML size and the source maps
were re-checked.

- Neither delta contains message bytes. `@nuxtjs/i18n` 10.6 fetches the catalog from a Nitro
  route at startup (`/_i18n/<hash>/en/messages.json`, one extra request, 36 B here; its former
  `lazy` option no longer exists). `@comvi/nuxt` inlines the catalog in the page payload. Both were
  confirmed against the running servers.
- Both compile messages in the browser. On the `@nuxtjs/i18n` side that is why
  `@intlify/message-compiler` is in the client chunk; the run did not precompile messages, which
  `@nuxtjs/i18n` can do with `@intlify/unplugin-vue-i18n`. The `comvi-nuxt-icu` app composes the
  ICU compiler and renders a plural; the default-compiler app is kept for reference.
- The entry-chunk delta is larger than the total delta because in every i18n app the prefetched
  error-404 chunk shrinks (NuxtLink and router helpers move into the entry chunk).
- The HTML of `/` is 2,157 B for `@nuxtjs/i18n` (inline runtime config) and 1,711 B for Comvi; not
  counted. `@nuxtjs/i18n` has one extra 45 B prefetched `i18n.config` chunk.
- The apps are hand-scaffolded without `pages/`; the Comvi README example uses `NuxtPage`, the
  module renders without it. This is one configuration of each module; the official options of
  both change what lands in the client, so the deltas describe these apps, not every Nuxt app.
- Every build was started with `node .output/server/index.mjs` and `/` returned the expected
  string (`Hello, world!`, or `2 items for world` for the ICU app) before the numbers were taken.

## `eval` and `new Function`

`scan-eval.mjs` reads every `.js`, `.mjs` and `.cjs` file of each compared package as installed and
reports the ones that contain `eval(` or `new Function(` (whitespace before the parenthesis allowed), the two constructs a Content Security
Policy without `'unsafe-eval'` blocks. Result on 2026-10-14 (`scan-eval-2026-10-14.txt`): **not one
of the thirteen compared packages contains either construct, anywhere**, browser or Node. On
2026-10-11 there was a single match, `@comvi/nuxt/dist/module.mjs`, the Nuxt build-time module that
ran in Node during `nuxi build` and used `new Function` to check that a user-supplied
`resolveAcceptLanguage` function re-parsed before writing it into the generated template. 0.6.0
does that check with `vm.Script`, which parses the source and never executes it, so the match is
gone. This is a fact about Comvi that the pages may state, not a difference from the compared
libraries, whose current builds have none either.

`scan-eval-wider/` applies the same scan to a wider set of i18n libraries that are not on the
compare pages (`scan-eval-wider/package.json` pins what was installed; results in
`scan-eval-wider/results-2026-10-11.txt`, not re-run for 0.6.0 because none of those packages is
Comvi). Where the construct sits in a browser runtime path it
means the app needs `'unsafe-eval'` in its CSP: `vue-i18n` 9 (`@intlify/core-base` 9.14.5
compiles each message with `new Function` at runtime; vue-i18n 10 and 11 do not), `ttag`
(plural rules compiled with `new Function`), `globalize` (message compiler) and
`@messageformat/core` (its compiler). `i18n-js` only carries the usual `Function("return this")`
globalThis shim inside a try/catch. `@nuxtjs/i18n` has one in its Node-side build module, where
`@comvi/nuxt` had one until 0.6.0; `typesafe-i18n` only in its Node importer, exporter and CLI; `@inlang/paraglide-js`
and `jed` only in test files. Tolgee, Lingui, react-intl, intlayer, svelte-i18n and
`@solid-primitives/i18n` have none.
