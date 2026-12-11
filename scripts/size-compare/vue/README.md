# @comvi/vue vs vue-i18n: size on equal work

**Superseded on 2026-12-11 by `../equal-work/`**, which puts number and date formatting on both sides of every pair or on neither; comvi.io no longer cites these figures. Kept for the record.

What the comvi.io page "Comvi i18n vs vue-i18n" cites. Standalone npm package, outside the pnpm
workspace, like the rest of `scripts/size-compare`.

## Run

```sh
./run.sh            # the @comvi/* version pinned in package.json (0.8.0-rc.4, from npm)
./run.sh 0.8.0      # GA check: re-pin @comvi/vue and @comvi/core to the published 0.8.0, then measure
```

Node 24 is required (gzip output differs between Node majors). The render check needs Playwright's
Chromium from the js-sdk root; set `CHROME` to a Chromium executable when Playwright's own browser
is not installed. Everything lands in `results-<UTC date>-comvi-<version>/`: three runs of each
measurement (the script stops if they differ), the executed output of every bundle, the plural
selection check, the Chromium render check and `environment.txt` (`node --version`, `npm ls`).

Before the comparison page cites a figure after GA, run `./run.sh 0.8.0`, commit the new results
directory, and replace the figures on the page with that run's.

## Rule

Every row prints the same text, `2 items`, for a plural message with count 2 in `en`, each library
in its own syntax: Comvi's ICU `{count, plural, one {# item} other {# items}}`, vue-i18n's pipe form
`no items | {n} item | {n} items`. `check-plural-selection.mjs` confirms that both select the form
by count (0, 1, 2, 5) rather than print a fixed string.

## esbuild rows (`esbuild/`)

`measure.mjs` is the parent harness's `measure.mjs` with the Vue rows only: esbuild 0.28.2,
`bundle`, `minify`, `format: esm`, `platform: browser`, `target: es2020`, conditions
`production, import, module, browser`, `__DEV__` false, `NODE_ENV` production, `vue` external,
gzip level 9 on the minified bytes. vue-i18n rows set the feature flags a production Vite build sets
(`__VUE_I18N_FULL_INSTALL__`, `__VUE_I18N_LEGACY_API__`, `__INTLIFY_PROD_DEVTOOLS__`,
`__VUE_PROD_DEVTOOLS__` all false); the precompiled rows also set `__INTLIFY_DROP_MESSAGE_COMPILER__`.

| fixture                                     | what it does                                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `comvi-vue.ts`                              | `createI18n` + `useI18n` from `@comvi/vue`, ICU plural, `t("items", { count: 2 })`                 |
| `vue-i18n-plural.ts`                        | `createI18n` + `useI18n` from `vue-i18n`, pipe plural compiled at run time                         |
| `vue-i18n-precompiled-plural.ts`            | the pipe plural as the message function `@intlify/message-compiler` generates, compiler dropped    |
| `vue-i18n-precompiled-ast-plural.ts`        | the pipe plural as the message AST `@intlify/unplugin-vue-i18n` emits by default, compiler dropped |
| `petite-vue-i18n-plural.ts`                 | `petite-vue-i18n` (translation only: no `n`/`d`, no components, flat messages), runtime compiler   |
| `petite-vue-i18n-precompiled-ast-plural.ts` | the same with the AST, compiler dropped                                                            |
| `comvi-vue-rich.ts`                         | `comvi-vue.ts` with `<T>` imported too                                                             |
| `vue-i18n-precompiled-ast-rich.ts`          | the AST row with `<i18n-t>` (`Translation`) imported too                                           |

`tools/compile-vue-i18n-message.mjs` prints what the installed `@intlify/message-compiler` generates
for the message; the precompiled fixtures copy that output.

## Vite rows (`vite/`)

Four apps with the same `index.html`, `main.ts` and one `App.vue` that renders `<p>2 items</p>`, built
with `vite build` (Vite 8.4.2, `@vitejs/plugin-vue` 6.1.1, no other options). The figure is the sum
of every client JS file in `dist/assets`, gzip level 9, and the difference to the bare app.

| app             | setup                                                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bare`          | no i18n: the template prints `{{ count }} items`                                                                                                                                                                                                     |
| `comvi`         | `createI18n({ locale, messages: { en } })` from `@comvi/vue`, `en.json` imported, `t('items', { count })`                                                                                                                                            |
| `vue-i18n`      | `createI18n({ legacy: false, locale, messages: { en } })`, `en.json` imported, `t('items', count)`; `@intlify/unplugin-vue-i18n` with its defaults and `include` on the locale folder, so it precompiles the JSON and aliases the runtime-only build |
| `vue-i18n-lean` | the same with `fullInstall: false` and `dropMessageCompiler: true`, the plugin's documented size options                                                                                                                                             |

`render-check.mjs` loads each `dist/` in headless Chromium and prints the rendered `<p>` and any
console error or warning.

## Results

- `results-2026-12-10-comvi-0.8.0-rc.4/`: `@comvi/vue` 0.8.0-rc.4 from npm, vue-i18n and
  petite-vue-i18n 11.4.27, Node 24.22.1. rc.4 has the same `packages/*/src` as 0.8.0.
