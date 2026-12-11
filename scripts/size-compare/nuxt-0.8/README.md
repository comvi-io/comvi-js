# @comvi/nuxt vs @nuxtjs/i18n: client JS of a built Nuxt app

**Superseded on 2026-12-11 by `../equal-work/`**, which puts number and date formatting on both sides of every pair or on neither; comvi.io no longer cites these figures. Kept for the record.

What the comvi.io pages cite for Nuxt: how many gzip bytes of client JS each i18n module adds to the
same one-page Nuxt app. Standalone npm apps, outside the pnpm workspace.

## Run

```sh
./run.sh            # the @comvi/* version pinned in apps/comvi-nuxt-plural/package.json (0.8.0-rc.4, from npm)
./run.sh 0.8.0      # GA check: re-pin @comvi/nuxt, @comvi/vue and @comvi/core to the published 0.8.0, then measure
```

Node 24 is required (gzip output differs between Node majors). The render check needs Playwright's
Chromium from the js-sdk root; set `CHROME` to a Chromium executable when Playwright's own browser
is not installed.

`run.sh` copies the apps to a fresh temporary directory (and checks no `node_modules` exists in any
of its parents, because inside this repository Node would resolve anything an app lacks through the
monorepo's `node_modules`), installs each with npm, copies the lockfiles back into `apps/`, builds
every app three times from scratch (`rm -rf .nuxt .output && nuxi build`), stops if any client chunk
differs between the builds, starts each app's Nitro server on a free port, reads the server-rendered
`<p>` and the `<p>` in headless Chromium 1 s after load (plus every request and console error), and
stops each server by its PID. Everything lands in `results-<UTC date>-comvi-<version>/`:
`measure-run{1,2,3}.txt`, `render-check.log`, `environment.txt` (`node --version`, `npm ls --all` of
every app) and `logs/` (build logs, sha256 of every client chunk per run).

Before a page cites a figure after GA, run `./run.sh 0.8.0`, commit the new results directory, and
replace the figures on the page with that run's.

## Figure

`measure.mjs` is the harness's `nuxt/measure.mjs`, unchanged: the sum of every `.js` under
`.output/public/_nuxt/` (min, gzip level 9, brotli 11), the difference to `bare`, and the entry chunk
from Nuxt's client manifest. Messages @nuxtjs/i18n fetches at run time from `/_i18n/.../messages.json`
are not in that sum; Comvi's messages are inlined in its entry chunk and are.

The three builds of one `run.sh` are byte-identical, but the @nuxtjs/i18n entry chunk differs between
build directories: it embeds a hash of the locale file's absolute path (`locale_en_46json_<8 hex>`),
so each `run.sh` (a new temporary directory) gets different chunk names and sha256. The length is
the same; gzip can move by a byte or so and brotli by more. Two invocations on 2026-12-09 gave the
same gzip figures for the four cited apps.

## Apps (`apps/`)

Every app: Nuxt 4.7.1, `compatibilityDate: "2025-07-15"`, `devtools: { enabled: false }`, one
`app/app.vue` rendering `<p>2 items</p>`, no `pages/`.

| app                                    | setup                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bare`                                 | no module; `<p>{{ count }} items</p>` with `const count = 2`                                                                                                                                                                         |
| `comvi-nuxt-plural`                    | `modules: ["@comvi/nuxt"]`, `comvi: { defaultLocale: "en", locales: ["en"], timeZone: "UTC", messages: { en: { items: "{count, plural, one {# item} other {# items}}" } } }`; `t("items", { count: 2 })`                             |
| `nuxt-i18n-plural`                     | `@nuxtjs/i18n` defaults: `locales: [{ code: "en", file: "en.json" }]`, `strategy: "no_prefix"`, `lazy: false`, `vueI18n` config `{ legacy: false }`; `en.json` = `{ "items": "no items \| {n} item \| {n} items" }`; `t("items", 2)` |
| `nuxt-i18n-plural-lean`                | the same + `bundle: { compositionOnly: true, fullInstall: false }`                                                                                                                                                                   |
| `nuxt-i18n-plural-dropcompiler`        | the same + `runtimeOnly: true, dropMessageCompiler: true`. NOT comparable: see below                                                                                                                                                 |
| `nuxt-i18n-plural-dropcompiler-config` | that, with the message in the `vueI18n` config instead of `en.json`. NOT comparable                                                                                                                                                  |

The two `dropcompiler` apps are built to show why the page does not cite them: with
`runtimeOnly` + `dropMessageCompiler` the server renders `<p>2 items</p>`, but in the browser the
`<p>` hydrates to the raw `no items | {n} item | {n} items` with "Hydration completed but contains
mismatches." (`render-check.log`). The leanest documented setting that still renders is
`fullInstall: false` (`nuxt-i18n-plural-lean`). `run.sh` fails if any of the four other apps does not
render `2 items` on the server and in the browser without a console error.

## Results

- `results-2026-12-10-comvi-0.8.0-rc.4/`: `@comvi/nuxt`, `@comvi/vue`, `@comvi/core` 0.8.0-rc.4 from
  npm, `@nuxtjs/i18n` 10.8.0 (vue-i18n 11.4.27), Nuxt 4.7.1 (Vite 8.4.2), Node 24.22.1. rc.4 has the same `packages/*/src` as 0.8.0.
