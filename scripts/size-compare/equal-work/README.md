# Comvi next to each other library, on equal work

The figures comvi.io may cite wherever a Comvi size stands next to another library's (the `/i18n`
page and the comparison pages). Standalone npm package, outside the pnpm
workspace, like the rest of `scripts/size-compare`.

## The rule

**Both sides ship source messages to the client and compile them at run time; neither side
precompiles its messages at build time.** Build-time compilers (Paraglide, `next-intl`'s `messages.precompile`, `vue-i18n`
precompilation) ship less JavaScript by design and are a different approach, so they are not in
these pairs, and nothing here compares Comvi with them. In every pair both apps render the same text for the same locale and inputs, from
catalogs that do the same work, with **number and date formatting on both sides, or on neither**.
A pair is left out of public text only for a stated reason, never because Comvi is not the smaller
side: the measured pairs where the other side compiles at build time stay in `PAIRS.md`, marked
out of the rule.

The earlier figures (`../results-2026-12-10*`, `../libs/`, `../vue/`, `../nuxt-0.8/`) rendered
the same plural on both sides, but every other library's figure included number and date
formatting and no Comvi figure did: `vue-i18n` has `n()` and `d()` in `createI18n`, `i18next` has
its own Intl formatter in the core, and `next-intl` and `svelte-i18n` format `{x, number}` and
`{x, date}` through their ICU runtime. A Comvi app that formats imports `useFormat()` (or
`@comvi/core/format`), which those figures left out (the earlier `petite-vue-i18n` rows were the
exception: no formatting on either side). The comparison figures there are superseded by these.

Each pair is made equal in one of two ways, in this order of preference:

1. **Formatting removed on the other side**, with the library's own documented means. Only
   `vue-i18n` has one: `petite-vue-i18n`, its official translation-only distribution, without
   `n()`, `d()` and the components. The Vue pair puts `@comvi/vue` without formatting next to it.
2. **Formatting added on the Comvi side**, where the other library cannot leave its formatter out:
   the `i18next` core (and so `react-i18next`), the ICU runtime inside `next-intl` and
   `svelte-i18n`, and `@nuxtjs/i18n`, which runs on full `vue-i18n` (its 10.8.0 package has no
   `petite-vue-i18n` option). The Comvi app imports and calls `useFormat()` (the core:
   `formatNumber()` and `formatDate()` from `@comvi/core/format`), and both apps render
   `2 items · 1,234.5 · Dec 11, 2026`: the plural, the number `1234.5` and the date 2026-12-11
   12:00 UTC in the `medium` date style, each library in its own documented way.

What "the same work" means in detail:

- **One message or separate calls, the same on both sides.** Where the other library formats
  inside the message (`i18next`'s `{{price, number}}`, the ICU `{price, number}` of `i18next-icu`,
  `next-intl` and `svelte-i18n`), the Comvi message holds the whole line too:
  `{count, plural, …} · {price} · {when}`. A Comvi message has no `{x, number}` or `{x, date}`, so
  the number and the date are formatted by Comvi's formatters and passed in; the translator
  controls the order on both sides. Where the other library formats with separate calls
  (`vue-i18n`'s `t()`, `n()`, `d()`), Comvi does too (`t()`, `useFormat().number()`, `.date()`).
- **The same plural.** Two English forms on both sides: `{n} item | {n} items` for `vue-i18n`,
  `_one` / `_other` keys for `i18next`, `one` / `other` in ICU. The count is printed as is where
  the other side prints it as is (`{n}`, `{{count}}`: Comvi writes `{count}` in the branch) and
  formatted for the locale where the other side formats it (ICU `#` on both sides).
  `measure.mjs` checks every pair at the counts 0, 1, 2 and 1234 (`1234 items` or
  `1,234 items`).
- **The same time zone.** Every fixture pins the date to UTC itself (Comvi's `timeZone`,
  `i18next`'s `formatParams`, a named format with `timeZone` in `i18next-icu` and `svelte-i18n`,
  `next-intl`'s `timeZone`, `vue-i18n`'s datetime format or `d()` options). The runs use
  `TZ=Pacific/Kiritimati` and the browser checks the same zone, 14 hours ahead of UTC: a fixture
  that fell back to the host's zone would print Dec 12.

No other library is patched or built by hand: only its published packages and its documented
options, at the `latest` npm versions of 2026-12-11. Out of the rule, measured and not published:
`vue-i18n` and `petite-vue-i18n` with the message precompiled to an AST (rows `vue`, `vue-full`),
and `next-intl` with its experimental `messages.precompile` (row `next-precompiled`; it is smaller
than Comvi). `i18next-icu` can also take messages precompiled to a FormatJS AST with
`intl-messageformat`'s parser left out; that is build-time compilation too and is not measured.

| pair (the page that cites it)                 | how equal         | Comvi                                        | other                                                                     |
| --------------------------------------------- | ----------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| vanilla (`/i18n` vanilla, `/compare/i18next`) | both format       | `@comvi/core` + `@comvi/core/format`         | `i18next`; `i18next` + `i18next-icu`                                      |
| react (`/compare/i18next`)                    | both format       | `@comvi/react` + `useFormat()`               | `i18next` + `react-i18next`; the same + `i18next-icu`                     |
| vue (`/compare/vue-i18n`)                     | neither formats   | `@comvi/vue`                                 | `petite-vue-i18n`, runtime compiler (precompiled AST: out of the rule)    |
| vue-full (`/i18n` Vue, `/compare/vue-i18n`)   | both format       | `@comvi/vue` + `useFormat()`                 | `vue-i18n` with `n()` and `d()`, runtime compiler (AST: out of the rule)  |
| Vite (`/compare/vue-i18n`)                    | neither, and both | `@comvi/vue`, with and without `useFormat()` | `petite-vue-i18n` (no formatting), `vue-i18n` with `n()` and `d()`        |
| nuxt (`/i18n` Nuxt, `/compare/nuxt-i18n`)     | both format       | `@comvi/nuxt` + `useFormat()`                | `@nuxtjs/i18n` with `n()` and `d()`, smallest options tested and defaults |
| next (`/i18n` Next.js)                        | both format       | `@comvi/next` client graph + `useFormat()`   | `next-intl` client entry (`messages.precompile`: out of the rule)         |
| svelte (`/i18n` Svelte)                       | both format       | `@comvi/svelte` + `useFormat()`              | `svelte-i18n`                                                             |

`results-<date>-comvi-<version>/PAIRS.md` (and `pairs.json`) is the cited table: for every pair
the two figures, the ratio, the smaller side, and the artifact and row each figure is read from.
`summary.mjs` writes it from the run's files and stops if the three runs of a part came from
different toolchains.

## Run

```sh
./run.sh                            # esbuild rows and the Vite apps; needs Node 24
TZ=Pacific/Kiritimati nuxt/run.sh   # the Nuxt apps, built with nuxi build; needs Node 24
node summary.mjs results-<date>-comvi-<v> nuxt/results-<date>-comvi-<v>
```

Node 24 is required: zlib's gzip output differs between Node majors (see the parent README), and
every result file names the Node it ran on. The render checks need Playwright's Chromium from the
js-sdk root; set `CHROME` to a Chromium executable when Playwright's own browser is missing.

## Method

**esbuild rows** (`measure.mjs`, `fixtures/`): the parent harness's settings, which are
`scripts/size-check.mjs`'s: esbuild 0.28.2, `bundle`, `minify`, `format: esm`,
`platform: browser`, `target: es2020`, conditions `production, import, module, browser`,
`__DEV__` false, `NODE_ENV` production, the framework external on both sides of a pair (`react`,
`react-dom`, `next`, `vue`, `svelte` and their subpaths), gzip level 9 on the minified bytes.

The `vue-i18n` and `petite-vue-i18n` rows set every bundler flag `vue-i18n` documents to its
leanest value: `__VUE_I18N_FULL_INSTALL__`, `__VUE_I18N_LEGACY_API__`,
`__INTLIFY_PROD_DEVTOOLS__` and Vue's `__VUE_PROD_DEVTOOLS__` false. That is leaner than a Vite
build with `@intlify/unplugin-vue-i18n`'s defaults, which keep `fullInstall: true`; the Vite apps
measure those defaults. The runtime-compiler rows set `__INTLIFY_DROP_MESSAGE_COMPILER__` false,
the precompiled rows true, with the message as the AST `@intlify/unplugin-vue-i18n` 11.2.9 emits
by default in production (`fixtures/_vue-ast.ts`: `baseCompile(msg, { location: false,
minify: true, jit: true }).ast` of the installed `@intlify/message-compiler`); those are out of the
rule.

The `next-intl` precompiled row (out of the rule) reproduces next-intl 4.17.2's plugin with
`experimental.messages.precompile: true`: its `catalogLoader` compiles each message of the JSON
catalog with `@eloqnt/icu-minify/compile` and emits `export default JSON.parse(…)`, and its
`getNextConfig` resolves `use-intl/format-message` to `use-intl/format-message/format-only`.
`measure.mjs` does both in an esbuild plugin; the fixture is the same as the default row's. The
Comvi Next fixture renders the client boundary of `@comvi/next` without the optional
`<I18nClientOptions>`.

Every fixture is a small app, not a list of imports: a React, Vue or Svelte component that renders
through the library's provider and hook, server-rendered with `react-dom/server`,
`vue/server-renderer` or `svelte/server` (external, so not in the figure). The count is
`__COUNT__`, defined as 2 in the measured bundle. `measure.mjs` executes the measured bundle under
Node and the same fixture rebuilt at the counts 0, 1 and 1234, and stops unless each prints its
pair's expected text; it also stops if any input file comes from outside this directory (a
monorepo `node_modules` above it would otherwise be measured as part of a package). The Svelte
bundles are compiled for the browser, so their check compiles the same component for the server
and renders that. The rows marked `control` are Comvi without formatting; they are paired with
nothing. "Packages in the bundle" lists the packages with at least one byte in the output.

**Vite apps** (`vite/apps/`): `vite build` (Vite 8.4.2, `@vitejs/plugin-vue` 6.1.1,
`@intlify/unplugin-vue-i18n` 11.2.9 on the `vue-i18n` and `petite-vue-i18n` apps). The messages
are compiled at run time on both sides: the plugin has no `include`, so the locale JSON stays
plain strings, and `runtimeOnly: false`, so the full build is used rather than the `.runtime` one
the plugin aliases by default (`dropMessageCompiler` stays false). The figure is the sum of every client JS file
under `dist/`, gzip level 9, minus the bare app. `petite` sets `module: "petite-vue-i18n"` and
leaves the other options at their defaults; `vue-i18n-format` leaves them at their defaults. The
`-lean` apps add `__INTLIFY_PROD_DEVTOOLS__: false` (the plugin defines
`__VUE_I18N_PROD_DEVTOOLS__`, which `vue-i18n` 11 does not read), and `vue-i18n-lean-format` also
`fullInstall: false`. The apps are
built in a temporary directory with no `node_modules` in any parent; `measure-vite.mjs` fails if
an app has no JS, if a JS file has no source map or a map names no source, or if a map names a
file outside the copy. `render-check.mjs` opens each build in headless Chromium and fails unless
the `<p>` shows the expected text with no console error or warning. The Vite apps render the
count 2; the other counts are checked on the same library versions by `measure.mjs`.

**Nuxt apps** (`nuxt/apps/`): `nuxi build` of Nuxt 4.7.1 apps, built outside the repository. The
figure is every client JS file under `.output/public/_nuxt/`, gzip level 9, minus the bare app.
`comvi-nuxt-format` calls the auto-imported `useFormat()`; `nuxt-i18n-format` calls `n()` and
`d()` with `@nuxtjs/i18n`'s bundle options at their defaults, and `nuxt-i18n-format-lean` with
`fullInstall: false` and `d()` given inline options, the smallest configuration tested that
renders. `@nuxtjs/i18n` does not precompile `locales[].file` JSON: it serves the messages as plain
strings and compiles them on the server render and in the browser; with
`dropMessageCompiler: true` the raw message `{n} item | {n} items` shows after hydration.
`nuxt/option-probe-2026-12-11.txt` records the options tried (`runtimeOnly: true` gave the same
minified length and gzip total in that probe). The Comvi apps set `localePrefix: "never"`, as the
`@nuxtjs/i18n` apps set `strategy: "no_prefix"`. `experimental.optimizeMessageBundling` is documented to
leave the client bundle unaffected and is not probed. The render check reads the server HTML and
the page after hydration, requires the Vue app to be mounted on `#__nuxt`, and exits 1 on any
mismatch. `@nuxtjs/i18n` fetches the locale messages as a separate JSON request (`/_i18n/…`),
which the client JS figure does not count; the Comvi apps have their messages in the config,
inside the figure.

Each part runs three times; `compare-runs.mjs` (esbuild, Vite) fails unless the three runs hold
the same non-empty rows, identical in every field (bytes, sha256, printed output, versions), and
`nuxt/run.sh` fails unless every client chunk's sha256 and the measured table match. The cited
figure is the median of the three, which here equals each of them.

## What a reader should know

- These are measured sizes of small fixtures. A real app pulls in more of every library, and a
  ratio between two fixtures describes these fixtures, not an app in general.
- "The same work" means the same rendered output for this locale (English), these inputs (the
  counts 0, 1, 2 and 1234) and this formatting task. In the one-message pairs the competitor's
  translator can pick a number or date style inside the catalog; in Comvi the app picks it and the
  catalog places the result.
- Render coverage: `measure.mjs` checks every esbuild fixture at four counts (Svelte through a
  server compilation of the same component); the Vite and Nuxt apps render the count 2 in
  Chromium, the Nuxt apps on the server and after hydration.
- With build-time compilation, which the rule leaves out, the other side is smaller than its
  runtime figure: `petite-vue-i18n` and `vue-i18n` with a precompiled AST, and `next-intl` with
  `messages.precompile`, which is smaller than Comvi. All are in `PAIRS.md`.
- "What the formatters add" in `PAIRS.md` is the difference between two Comvi fixtures, with and
  without formatting; the message, arguments and call sites differ too, so it is the extra gzip
  bytes of this formatted example. `useFormat()` returns all seven formatters, so a binding
  carries all seven; the core alone bundles only the two the app imports.
- The `@nuxtjs/i18n` entry chunk is not always identical between two separate invocations of
  `nuxt/run.sh` (each builds in a new temporary directory): on 2026-12-11 two invocations gave
  the same minified length and a different chunk hash, and the gzip figure moved by 1 B. The three
  builds inside one invocation are byte-identical. The cited figures are the committed
  invocation's.
- `next-intl` is measured on its client entry only (`NextIntlClientProvider`, `useTranslations`);
  the Comvi side is the client graph of `@comvi/next`. Server rendering and routing are not in
  either figure.

## Results

- `results-2026-12-11-comvi-0.8.0/` and `nuxt/results-2026-12-11-comvi-0.8.0/`: `@comvi/*` 0.8.0
  from npm, Node 24.22.1. `PAIRS.md` is the table the pages cite. The render-check output and the
  build logs are `.txt` files, so they are committed with the figures.
