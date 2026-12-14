# @comvi/core and @comvi/react vs i18next: size on equal work

**Superseded on 2026-12-11 by `../equal-work/`**, which puts number and date formatting on both sides of every pair or on neither; comvi.io no longer cites these figures. Kept for the record.

What the comvi.io pages that compare Comvi i18n with i18next and react-i18next cite. Standalone npm
package, outside the pnpm workspace, like the rest of `scripts/size-compare`.

## Run

```sh
./run.sh            # the @comvi/* version pinned in package.json (0.8.0-rc.4, from npm)
./run.sh 0.8.0      # GA check: re-pin @comvi/core and @comvi/react to the published 0.8.0, then measure
```

Node 24 is required (gzip output differs between Node majors). Everything lands in
`results-<UTC date>-comvi-<version>/`: three runs (`results-run-{1,2,3}.json|md`; the script stops
if any row's min bytes, gzip bytes or sha256 differ between runs), the executed output of every
bundle (`rendered-bundles.log`), the plural selection check (`check-plural-selection.log`) and
`environment.txt` (`node --version`, `npm ls`).

Before a page cites a figure after GA, run `./run.sh 0.8.0`, commit the new results directory, and
replace the figures on the page with that run's.

## Rule

The two sides of each group print the same text: `Hello, world!` in `core-plain`, `2 items`
(count 2, locale `en`) everywhere else, each library in its own syntax. `check-plural-selection.mjs`
runs the plural messages unbundled for counts 0, 1, 2 and 5 to confirm they select the form by count
rather than print a fixed string.

## Rows (`measure.mjs`)

`measure.mjs` is the parent harness's `measure.mjs` (commit 965ab653) with these rows only: esbuild
0.28.2, `bundle`, `minify`, `format: esm`, `platform: browser`, `target: es2020`, conditions
`production, import, module, browser`, `__DEV__` false, `NODE_ENV` production, `react`/`react-dom`
external in the React group, gzip level 9 on the minified bytes. The fixtures are the ones of the
2026-12-06 pre-publish measurement, unchanged.

| group              | Comvi fixture                                                                      | other fixture(s)                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| core-plain         | `comvi-core.ts`: `createI18n`, `Hello, {name}!`                                    | `i18next-core.ts`: `i18next.init`, `Hello, {{name}}!`                                                                                                                           |
| core-plural-icu    | `comvi-core-plural.ts`: `{count, plural, one {# item} other {# items}}`            | `i18next-core-icu.ts`: i18next + i18next-icu, the same ICU text                                                                                                                 |
| core-plural-native | `comvi-core-plural.ts`                                                             | `i18next-core-plural-native.ts`: suffix keys `items_one` / `items_other`                                                                                                        |
| react              | `comvi-react.ts`: `createI18n` + `I18nProvider` + `useI18n` referenced, ICU plural | `i18next-react-plural.ts`: i18next + react-i18next (`I18nextProvider` + `useTranslation` referenced), suffix keys; `i18next-react-icu.ts`: the same + i18next-icu, the ICU text |

## Results

- `results-2026-12-10-comvi-0.8.0-rc.4/`: `@comvi/core` and `@comvi/react` 0.8.0-rc.4 from npm,
  i18next 27.2.11, i18next-icu 2.7.1, react-i18next 18.0.3, Node 24.22.1. rc.4 has the same `packages/*/src` as 0.8.0.
