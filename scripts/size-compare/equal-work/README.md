# Comvi next to each other library, on equal work

What comvi.io cites since 2026-12-11 wherever a Comvi size stands next to another library's: the
`/i18n` page, the comparison pages and the docs. Standalone npm package, outside the pnpm
workspace, like the rest of `scripts/size-compare`.

## The rule

In every pair both apps render the same text, and both carry the same features: **number and date
formatting on both sides, or on neither**.

The earlier figures (`../results-2026-12-10*`, `../libs/`, `../vue/`, `../nuxt-0.8/`) rendered
the same plural on both sides, but every other library's figure included number and date
formatting and no Comvi figure did: `vue-i18n` has `n()` and `d()` in `createI18n`, `i18next` has
its own Intl formatter in the core, and `next-intl` and `svelte-i18n` format `{x, number}` and
`{x, date}` through `intl-messageformat`. A Comvi app that formats imports `useFormat()` (or
`@comvi/core/format`), which those figures left out. Those figures are superseded by these and
are no longer cited.

Each pair is made equal in one of two ways, in this order of preference:

1. **Formatting removed on the other side**, with the library's own documented means. Only
   `vue-i18n` has one: `petite-vue-i18n`, its official translation-only distribution, without
   `n()`, `d()` and the components. The Vue pair puts `@comvi/vue` without formatting next to it.
2. **Formatting added on the Comvi side**, where the other library cannot leave its formatter out:
   the `i18next` core (and so `react-i18next`), `intl-messageformat` inside `next-intl` and
   `svelte-i18n`, and `@nuxtjs/i18n`, which runs on full `vue-i18n` (its 10.8.0 package has no
   `petite-vue-i18n` option and no other mention of it). The Comvi app imports and calls
   `useFormat()`, and both apps render `2 items · 1,234.5 · Dec 11, 2026`: the plural, the number
   `1234.5` and the date 2026-12-11 12:00 UTC in the `medium` date style, each library in its own
   documented way. `i18next` formats inside the message (`{{price, number}}`,
   `{{when, datetime}}`), `i18next-icu`, `next-intl` and `svelte-i18n` inside the ICU message
   (`{price, number}`, `{when, date, medium}`), `vue-i18n` with `n()` and `d()` and a named
   datetime format, Comvi with `useFormat().number()` and `.date()` next to `t()`, because a Comvi
   message has no `{x, number}` or `{x, date}`. The other library adds no import for this, and
   Comvi adds one, so no choice here makes the other side heavier than it has to be.

No other library is patched or built by hand: only its published packages and its documented
options.

| pair (the page that cites it)                 | how equal         | Comvi                                        | other                                                                        |
| --------------------------------------------- | ----------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| vanilla (`/i18n` vanilla, `/compare/i18next`) | both format       | `@comvi/core` + `@comvi/core/format`         | `i18next`; `i18next` + `i18next-icu`                                         |
| react (`/i18n` React, `/compare/i18next`)     | both format       | `@comvi/react` + `useFormat()`               | `i18next` + `react-i18next`; the same + `i18next-icu`                        |
| vue (`/i18n` Vue, `/compare/vue-i18n`)        | neither formats   | `@comvi/vue`                                 | `petite-vue-i18n`, precompiled message AST or runtime compiler               |
| vue-full (`/compare/vue-i18n`)                | both format       | `@comvi/vue` + `useFormat()`                 | `vue-i18n` with `n()` and `d()`, precompiled message AST or runtime compiler |
| Vite (`/compare/vue-i18n`)                    | neither, and both | `@comvi/vue`, with and without `useFormat()` | `petite-vue-i18n` (no formatting), `vue-i18n` with `n()` and `d()`           |
| nuxt (`/i18n` Nuxt, `/compare/nuxt-i18n`)     | both format       | `@comvi/nuxt` + `useFormat()`                | `@nuxtjs/i18n` with `n()` and `d()`, `fullInstall: false` and defaults       |
| next (`/i18n` Next.js)                        | both format       | `@comvi/next` client graph + `useFormat()`   | `next-intl` client entry                                                     |
| svelte (`/i18n` Svelte)                       | both format       | `@comvi/svelte` + `useFormat()`              | `svelte-i18n`                                                                |

`results-<date>-comvi-<version>/PAIRS.md` (and `pairs.json`) is the cited table: for every pair
the two figures, the ratio, and the artifact and row each figure is read from. `summary.mjs` writes
it from the run's files; the pages print those numbers.

## Run

```sh
./run.sh                 # esbuild rows and the Vite apps; needs Node 24
nuxt/run.sh              # the Nuxt apps, built with nuxi build; needs Node 24
node summary.mjs results-<date>-comvi-<v> nuxt/results-<date>-comvi-<v>
```

Node 24 is required: zlib's gzip output differs between Node majors (see the parent README), and
every result file names the Node it ran on. `TZ=UTC` is set by `run.sh`; the browser checks open
pages with the `UTC` time zone and the `en-US` locale. The render checks need Playwright's
Chromium from the js-sdk root; set `CHROME` to a Chromium executable when Playwright's own browser
is missing.

## Method

**esbuild rows** (`measure.mjs`, `fixtures/`): the parent harness's settings, which are
`scripts/size-check.mjs`'s: esbuild 0.28.2, `bundle`, `minify`, `format: esm`,
`platform: browser`, `target: es2020`, conditions `production, import, module, browser`,
`__DEV__` false, `NODE_ENV` production, the framework external on both sides of a pair (`react`,
`react-dom`, `next`, `vue`, `svelte` and their subpaths), gzip level 9 on the minified bytes.
`vue-i18n` and `petite-vue-i18n` rows set the flags a production Vite build sets
(`__VUE_I18N_FULL_INSTALL__`, `__VUE_I18N_LEGACY_API__`, `__INTLIFY_PROD_DEVTOOLS__`,
`__VUE_PROD_DEVTOOLS__` false); the precompiled rows also `__INTLIFY_DROP_MESSAGE_COMPILER__`,
with the message as the AST `@intlify/unplugin-vue-i18n` emits by default
(`fixtures/_vue-ast.ts`, the output of `../vue/esbuild/tools/compile-vue-i18n-message.mjs`).

Every fixture is a small app, not a list of imports: a React, Vue or Svelte component that renders
through the library's provider and hook, server-rendered with `react-dom/server`,
`vue/server-renderer` or `svelte/server` (external, so not in the figure). `measure.mjs` executes
every bundle it measures under Node and stops unless it prints its pair's expected text, and stops
if any input file comes from outside this directory (a monorepo `node_modules` above it would
otherwise be measured as part of a package). The Svelte bundles are compiled for the browser, so
their check compiles the same component for the server and renders that. The rows marked
`control` are Comvi without formatting, to show what the formatters add; they are paired with
nothing.

**Vite apps** (`vite/apps/`): `vite build` (Vite 8.4.2, `@vitejs/plugin-vue` 6.1.1,
`@intlify/unplugin-vue-i18n` 11.2.9 on the `vue-i18n` and `petite-vue-i18n` apps, with `include`
on the locale folder, so it precompiles the JSON). The figure is the sum of every client JS file
in `dist/assets`, gzip level 9, minus the bare app. `petite` sets the plugin's
`module: "petite-vue-i18n"`, `petite-lean` adds `dropMessageCompiler: true`; `vue-i18n-format`
uses the plugin's defaults, `vue-i18n-lean-format` adds `fullInstall: false` and
`dropMessageCompiler: true`. The apps are built in a temporary directory with no `node_modules`
in any parent, and `measure-vite.mjs` fails if a source map names a file outside it.
`render-check.mjs` opens each build in headless Chromium and fails unless the `<p>` shows the
expected text with no console error or warning.

**Nuxt apps** (`nuxt/apps/`): `nuxi build` of Nuxt 4.7.1 apps, the method of `../nuxt-0.8/`
(copied `measure.mjs`; `render-check.mjs` expects the formatted text in the `-format` apps), built
outside the repository. The figure is every client JS file under `.output/public/_nuxt/`, gzip
level 9, minus the bare app. `comvi-nuxt-format` calls the auto-imported `useFormat()`;
`nuxt-i18n-format` and `nuxt-i18n-format-lean` call `n()` and `d()`, with `@nuxtjs/i18n`'s
bundle options at their defaults and with `fullInstall: false` (the leanest options that still
render, `../nuxt-0.8/apps/nuxt-i18n-plural-lean/nuxt.config.ts`). The render check reads the
server HTML and the page after hydration.

Each part runs three times; the run fails if the three differ in any byte (esbuild: bytes, sha256
and printed output of every row; Vite: every row; Nuxt: every client chunk's sha256 and the
measured table). The cited figure is the median of the three, which here equals each of them.

## What a reader should know

- A minimal app is a floor. A real app pulls in more of every library, and a ratio between two
  floors describes these apps, not an app in general.
- The Vue pair compares Comvi, which compiles its messages in the browser, with
  `petite-vue-i18n` with its messages precompiled at build time and its compiler dropped, the
  smaller of `petite-vue-i18n`'s two figures. Both are listed.
- What the formatters add to Comvi is in `PAIRS.md` ("What the formatters add"): about 0.9 kB to
  a framework binding, 0.4 kB to the core alone, where only the two formatters the app calls are
  bundled. `useFormat()` returns all seven, so a binding carries all seven.
- The `@nuxtjs/i18n` entry chunk is not identical between two separate invocations of
  `nuxt/run.sh` (each builds in a new temporary directory): on 2026-12-11 two invocations gave
  the same minified bytes and a different chunk hash, and its gzip figure moved by 1 B (+32,623
  and +32,624 with `fullInstall: false`). The three builds inside one invocation are
  byte-identical. The Comvi and bare apps did not move. The cited figures are the committed
  invocation's.
- `next-intl` is measured on its client entry only (`NextIntlClientProvider`, `useTranslations`);
  the Comvi side is the client graph of `@comvi/next`. Server rendering and routing are not in
  either figure.

## Results

- `results-2026-12-11-comvi-0.8.0/` and `nuxt/results-2026-12-11-comvi-0.8.0/`: `@comvi/*` 0.8.0
  from npm, Node 24.22.1. `PAIRS.md` is the table the pages cite.
