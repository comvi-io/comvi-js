# Examples harness

How the nine apps in [`examples/`](../../examples) are built, typechecked and driven in a browser
before a release. The reader-facing description of the examples is
[`examples/README.md`](../../examples/README.md); this file is for maintainers of the gates.

## Verifying locally

The examples are not pnpm workspace members, so a plain `pnpm install` at the repository root
ignores them. `examples:verify` builds the workspace, packs every package, copies each example to a
temp directory, pins every `@comvi/*` to a local tarball through `pnpm.overrides`, and runs
`pnpm install`, `pnpm build` and the example's own `typecheck` there. The committed ranges,
which name the last published minor, are never rewritten.

```bash
pnpm examples:verify                               # all nine
pnpm examples:verify --only next                   # one
pnpm examples:verify --no-build --no-pack --keep   # re-run against the tarballs on disk
```

A green run says the source compiles under these manifests, not that the committed ranges are satisfiable;
only publishing settles that. Re-run the gate after the version bump.

| example      | typecheck        |
| ------------ | ---------------- |
| `react`      | `tsc`            |
| `vue`        | `vue-tsc`        |
| `svelte`     | `svelte-check`   |
| `solid`      | `tsc`            |
| `vanilla`    | `tsc`            |
| `next`       | `tsc`            |
| `nuxt`       | `nuxt typecheck` |
| `sveltekit`  | `svelte-check`   |
| `solidstart` | `tsc`            |

## How each example is composed

The setup is one file per example, and all nine are on the 0.8 API. In the five Vite gallery examples `createI18n()` takes
the loader (`cdn()` from `@comvi/core/cdn` when the "Connect your Comvi project" variable is set,
the bundled catalogs otherwise) and the plugins (`detect()` and `persist()` from
`@comvi/core/plugins`, `devtools()` from `@comvi/core/devtools`) as options. Here is
`examples/react/src/i18n.ts` with its comments, the fetched-catalogs store and the missing-key
counter's plumbing elided:

```ts title="src/i18n.ts"
import { createI18n, type Loader } from "@comvi/react";
import { cdn } from "@comvi/core/cdn";
import { devtools } from "@comvi/core/devtools";
import { detect, persist } from "@comvi/core/plugins";

export const locales = ["en", "uk", "de", "ar"] as const;

const bundled = {
  en: () => import("./locales/en.json").then((m) => m.default),
  uk: () => import("./locales/uk.json").then((m) => m.default),
  de: () => import("./locales/de.json").then((m) => m.default),
  ar: () => import("./locales/ar.json").then((m) => m.default),
  "en:account": () => import("./locales/account/en.json").then((m) => m.default),
  "uk:account": () => import("./locales/account/uk.json").then((m) => m.default),
  "de:account": () => import("./locales/account/de.json").then((m) => m.default),
  "ar:account": () => import("./locales/account/ar.json").then((m) => m.default),
};

const fromBundle: Loader = async (locale, ns) => {
  const load = bundled[(ns === "default" ? locale : `${locale}:${ns}`) as keyof typeof bundled];
  if (!load) throw new Error(`No bundled catalog for ${locale}/${ns}`);
  return load();
};

const cdnUrl: string | undefined = import.meta.env.VITE_COMVI_CDN_URL;
const loader = cdnUrl ? cdn(cdnUrl, { fallback: bundled }) : fromBundle;

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader,
  plugins: [detect({ locales: [...locales] }), persist(), devtools()],
  onError(error) {
    /* count distinct `${error.ns}:${error.key}` of `missing_key` for the Errors card */
  },
});
```

**Vue**, **Svelte** and **Solid** build the same instance with `createI18n` from their binding
(Vue: `app.use(i18n)` in `main.ts`, which mounts after `i18n.ready`; Svelte: `setI18n(i18n)` in
`App.svelte`, mounted after `i18n.ready`; Solid: `<I18nProvider i18n loading>`). **Vanilla**
composes it from `@comvi/core` and its subpaths; plain `t()` parses `<tag>…</tag>` itself (rich
text is always on in 0.8). The two server-rendered gallery examples:

- **Next** creates an instance per request with `createGetI18n` in
  `examples/next/src/i18n/server.ts` (with a server `onError`), the routing in a separate
  `routing.ts` (the middleware runs on the Edge). The layout and every page call
  `getI18n.bindServerHooks({ locale })`, so `Header` and `Footer` read with `useI18n()` as Server
  Components; the layout renders the routed `<I18nProvider i18n routing>` of
  `@comvi/next/navigation`, which hands the browser the request's payload; the browser options
  (`devtools()`, `onError`) come from `<I18nClientOptions>` above it; the browser fetches no
  catalog. Each page's `generateMetadata` reads with a plain `getI18n({ locale })`.
- **Nuxt** names a Comvi package in one file only,
  `examples/nuxt/src/comvi.i18n.ts`: `defineI18nOptions((event, { catalogs }) => ({ loader, plugins, onError }))`
  from `@comvi/nuxt/i18n`, whose `loader` is set only with a CDN URL (`cdn()`, the bundled
  catalogs as its `fallback`); the data (locales, `fallbackLocale`, `timeZone`, the catalogs
  directory `catalogs.dir`, whose files the module loads) are `comvi` in `nuxt.config.ts`. The module creates the instance per request and hands the first render
  over; the browser loads the later catalogs itself. `useI18n()`, `useFormat()`, `<T>` and
  `useSwitchLocalePath()` are auto-imported.

Neither SSR example composes a locale detector: the URL is the source of truth there, and the
framework middleware decides the locale before the instance runs.

Unset, which is the default and what StackBlitz runs, the import map is the only loader. Set, the
same import map becomes the CDN loader's `fallback`, so a CDN that cannot be reached still leaves
the app in its bundled language.

## The second namespace

The second page renders three rows from a namespace of its own, `account`: a parameter
(`profile.signed_in`), a plural (`profile.devices`) and a key only `account/en.json` has
(`profile.only_en`). The import map names each catalog by its `locale:namespace` key, and nothing
lists `account` in `ns`, so the first page never loads it.

| example       | how the second page gets `account`                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| react, vue    | the `/about` route loads `account` before the page renders (React Router `loader`, Vue Router `beforeEnter`: `i18n.load("account")`); `useI18n("account")` scopes `t()`              |
| svelte, solid | `src/pages/Account.*`: `useI18n("account")` holds it while the page shows; the rows wait on `isLoading`, and `!isReady` shows the error with Try again (`i18n.load`)                 |
| vanilla       | `i18n.addActiveNamespace("account")` when the view is first shown, then `t(key, { ns: "account" })` on every call                                                                    |
| next          | the page binds `getI18n.bindServerHooks({ locale, ns: ["default", "account"] })` and hands that instance to its own `<I18nProvider i18n>`; the client component `useI18n("account")` |
| nuxt          | `pages/about.vue` holds it with `useI18n("account")`; on a client navigation, while it is loading, `await i18n.load("account")` keeps the previous page on screen                    |

An activated namespace stays active: a locale switch on the second page fetches `account` for the
new locale together with the default namespace, and applies the locale only when both are in.

A namespace is loaded for the active locale and for the fallback chain, in the browser as on the
server. The en-only row therefore shows its English text whichever locale the page is first opened
in, in all seven gallery examples.

## Running the scenario in a browser

`examples:verify` proves the nine compile. `examples:e2e` opens them: it
installs and builds each example exactly as `examples:verify` does, starts the
built app the way a reader would (`vite preview`, `next start`, or Nitro's
`.output/server/index.mjs`, `node build`), and runs one Playwright spec against the seven
gallery examples through the same `data-testid`s (the two SSR recipes have their own, below). Every step but the About ones drives the feature gallery at
`/features` (`/<locale>/features` in `next` and `nuxt`), not the start page at `/`:

```bash
pnpm exec playwright install chromium   # once per machine
pnpm examples:e2e                       # all nine, bundled catalogs
pnpm examples:e2e --cdn                 # the seven gallery examples, catalogs from a mock CDN
pnpm examples:e2e --only react,next --no-build --no-pack --keep
```

The scenario reads rows every example shows as a feature: a link to a **second page** (`/about`, a
route of each example's router), a **fallback** row (`fallback.only_en` is missing from `uk.json`
on purpose, `fallback.nowhere` is in no catalog and renders as its own key), a **missing
parameter** row (`t("greeting.hello", {})`), and the **Parameters** field, whose value fills the
greeting (`<b>Grace</b>` typed there must render as text, never as markup). The catalogs also hold
`ar`, a right-to-left locale.

The steps, each a column in the report. A step that cannot apply to an
example is `skip`, and the reason is printed under the table:

| step | asserts                                                                                                                                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a    | the first render is real text, and no catalog key appears anywhere in the page                                                                                                                                                                                      |
| b    | the switcher goes en → uk → de and the greeting follows                                                                                                                                                                                                             |
| c    | the counter at 0, 1, 2 and 5 renders the catalog's plural branch in en, uk and de                                                                                                                                                                                   |
| d    | `<T>` renders `docs.read_more` with a real `<a href>` around the translated link text                                                                                                                                                                               |
| e    | the "catalogs fetched so far" line starts at `en` and grows by one per visited locale                                                                                                                                                                               |
| f    | next, nuxt: plain-HTTP `GET /uk` is already Ukrainian, and the hydrated page shows no key                                                                                                                                                                           |
| g    | no `console.error` and no uncaught exception during a full pass of its own                                                                                                                                                                                          |
| g2   | `--cdn`: g again in the dead-CDN build, past an allowlist of the refused-connection messages                                                                                                                                                                        |
| h    | the second page is translated, and the locale survives the link there, the link back and Back                                                                                                                                                                       |
| i    | next, nuxt: `/de` renders German, switching navigates to `/uk`, Back restores `/de`                                                                                                                                                                                 |
| j    | uk's catalog is requested only when uk is chosen (a Nuxt `<link rel="prefetch">` hint is not a load)                                                                                                                                                                |
| j2   | uk's catalog refused (CDN and bundle): the page stays en with the error and Try again; `--cdn`: retry → uk                                                                                                                                                          |
| k    | `--cdn`: the mock CDN served en, uk and de to this example, and nothing 404'd                                                                                                                                                                                       |
| k2   | `--cdn`: rebuilt against a CDN where nothing listens, the bundled `fallback` imports serve the catalogs                                                                                                                                                             |
| k3   | `--cdn`: the CDN's uk bundle lacks `fallback.only_en`, and the en value renders instead of the key                                                                                                                                                                  |
| l    | the en value fills the key uk lacks; `fallback.nowhere` renders as itself                                                                                                                                                                                           |
| m    | reload keeps uk (and next, nuxt: `/` returns to `/uk`); a fresh `de-DE` browser starts in German                                                                                                                                                                    |
| n    | `<html lang>` follows the locale and `dir` becomes `rtl` for `ar`; next, nuxt: the page's `<title>` too                                                                                                                                                             |
| o    | next, nuxt: from first paint through hydration the greeting is only ever the Ukrainian text                                                                                                                                                                         |
| p    | a missing parameter renders as its own placeholder, `{name}`                                                                                                                                                                                                        |
| q    | `<img src=x onerror=…>` typed into the Parameters field renders as text: no element, the handler never runs; nuxt: also sent as `?name=` to the server render (the runner's copy reads it, `NUXT_QUERY_NAME_VARIANT`), whose HTML and hydrated page show it as text |
| r    | every DOM state during en → uk → de is one whole language matching `<html lang>`, never a key                                                                                                                                                                       |
| s    | next, nuxt: a build with `defaultLocale: "uk"` serves `/uk` with the en value of an en-only key                                                                                                                                                                     |
| t    | `--cdn`, next, nuxt: `/uk` and `/de` rendered at once, both catalogs held, uk released first                                                                                                                                                                        |
| t2   | `--cdn`, next, nuxt: the same race, de released first                                                                                                                                                                                                               |
| u    | `--cdn`: en → uk → de with uk's catalog answered last (the 0.8 core aborts it); the page stays German                                                                                                                                                               |
| v    | `--cdn`: uk's catalog request hangs; after the loader's timeout the bundled uk renders                                                                                                                                                                              |
| v2   | `--cdn`: uk's catalog is corrupt JSON; the bundled uk renders                                                                                                                                                                                                       |
| w    | the first page never requests the `account` namespace; opening the second page loads it once                                                                                                                                                                        |
| w3   | `account` refused: the second page shows the error and Try again in place of its rows; `--cdn`: retry                                                                                                                                                               |
| x    | every DOM state of the second page during en → uk → de is one whole language, `account` rows included                                                                                                                                                               |
| y    | next, nuxt: plain-HTTP `GET /uk/about` carries the `account` text and hydrates without refetching it                                                                                                                                                                |
| z    | `--cdn`: in the dead-CDN build the bundled `locale:account` imports serve the namespace                                                                                                                                                                             |
| hot  | not next, not `--cdn`: on the example's dev server a saved catalog is on the page in place, with the typed name kept; a reload has it too                                                                                                                           |

The critical texts (the greeting, the plural branches, `<T>`, the fallback row and
the placeholder) are written out literally in the spec, so a catalog that goes
wrong fails the suite instead of moving the expectation with it. Titles and the
second page are smoke checks read from `examples/locales/*.json`.

Every step also fails on its own if the page logs a `console.error` or throws,
so no verdict depends on which steps ran before it. A skip that the runner's
matrix does not list fails its step. A failing step stays red unless the
runner's `EXPECTED_FAILURES` names that framework, that step and a reference.
On any failure the reports, console logs,
server logs and Playwright traces are copied to `test-results/examples-e2e/`.

### A failed load

Steps j2 and w3 refuse a catalog in the browser (`page.route` aborts the CDN's URL and the
bundled chunk), then check that the example shows `app.load_failed` with its `load-retry` button
in the language on screen and no raw key. Only under `--cdn` do they go on to let the requests
through and click the button: Chromium keeps a failed dynamic `import()` failed for the life of
the document, so a bundled catalog is not fetched again before a reload (probe:
`import()` of a URL whose first fetch was aborted rejects again with no second request). next
skips both (its browser loads no catalog) and nuxt skips j2 (a switch there is a navigation).
Both steps and h5 were seen red with the retry button's handler removed.

### The mock CDN

`--cdn` starts a small server that serves `examples/locales` in the CDN layout,
every message prefixed with `[CDN] `, and builds every example with its "Connect
your Comvi project" variable pointing at it. The prefix is how the suite tells a text the
app read from the CDN from the same text out of its bundled `fallback` imports.
Column `k` reads that server's request log. Without it, a variable that
silently failed to apply would pass on the bundled import map. Each example is
then built a second time against a port where nothing listens, and `k2`, `z` and
`g` (as `g2`) run against that build, where the refused connections to the CDN
address are the only console errors allowed.

Steps t, t2, u, v and v2 steer that server, each on a fresh start of the
main build, so no catalog is cached from an earlier step. It can withhold a
locale's catalog until the test releases it, never answer, or answer with a
body that is not JSON. In t and t2 both server renders are provably waiting on
their catalogs before either is released. Every response must carry its own
`<html lang>`, plural and en-only key, and must hydrate in that locale. Next's
`[locale]` pages are prerendered, so these steps use `/<locale>/live`, the
features page under `force-dynamic`, which the runner adds to its own copy of
`next` under `--cdn` (`NEXT_LIVE_VARIANT` in `lib.mjs`): the example as
published has no test route. Nuxt renders `/<locale>` per request already.

The server names a catalog as an import map does: `uk` is the default
namespace's file and `uk:account` the namespace's, so a step can hold one and
answer the other. Step x under `--cdn` holds both of the target locale's files,
answers the default namespace's first, and checks that the page is still the
old locale in full before it releases `account`'s. That applies where the
browser fetches the catalogs, in the five Vite examples and in `nuxt`. Next's
second page is prerendered and its browser fetches no catalog, so its switch
runs unheld.

`--tarballs <dir>` runs the suite against a release candidate's packed files
instead of packing the workspace. The release workflow packs once, runs both
modes this way and publishes the same files.

### DOM states

Steps r and x watch the DOM, not the screen. One state is one delivered batch of DOM
mutations, and every state must be the old locale in full, the new locale in full,
or the loading state. A mixed-language or raw-key state fails the step however
briefly it lasted. Step x watches the second page's default-namespace text and
its three `account` rows together, so a locale applied before the namespace
arrived is a mixed state. Under `--cdn` each switch's catalog is held until the barrier
sees it, so the in-between state is observed every run. Failing states are printed
under the table and written to `test-results/examples-e2e/report.json`
(`report-cdn.json` for `--cdn`) under `findings.mixedStates`, with whether a paint
ran before the next state as diagnostics.

### The local registry

Every install resolves the whole `@comvi` scope from the tarballs under test:
`pnpm.overrides` pins each package, and the temp `.npmrc` points the scope at a
small local registry that serves only those tarballs. A peer no override
reaches (a `@comvi/core` that an example does not declare but a package it declares peers on)
therefore resolves to the same files and never to npm.

The run exits non-zero on any failure, and the failing assertion is printed
under the table.

## The SSR recipes

`sveltekit` and `solidstart` are the [SvelteKit](https://comvi.io/docs/i18n/guides/sveltekit)
and [SolidStart](https://comvi.io/docs/i18n/guides/solidstart) guides as apps, not the feature
gallery, so they run [`ssr-recipe.spec.ts`](./ssr-recipe.spec.ts) and get a table of their own.
They read bundled catalogs only: `--cdn` leaves them out, and CI runs them in the default mode.
Each example is built four times from the same copy:

| build      | what it is                                                                                           | steps |
| ---------- | ---------------------------------------------------------------------------------------------------- | ----- |
| `recipe`   | the example as committed, served by `node build` or `node .output/server/index.mjs`                  | a–d2  |
| `failed`   | the loader fails `uk` on the server only and records the browser's calls; undone before `pressure`   | g–h6  |
| `pressure` | 10 ms where a deployed app waits on the network: catalog loading, and data between switch and render | a2, e |
| `shared`   | `pressure` with one module-level instance rendering every request                                    | e2    |

| step | asserts                                                                                                                                                          |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a    | plain-HTTP `/`, `/uk`, `/de`, `/ar`, `/about`, `/uk/about`: translated text and `<title>`, `<html lang dir>`, the en fallback row; JavaScript off still shows it |
| a2   | a, on `pressure`: with slow catalogs the text is in the HTML, not in a streamed `<template>`                                                                     |
| b    | from first paint through hydration `/uk` is one state, then the plural counter answers a click                                                                   |
| c    | after hydration, `/` → `/about` → `/` → `/uk` → `/uk/about` → `/ar/about` → `/ar` → `/de` → `/` and Back twice, none a page load                                 |
| d    | `/xx`, `/xx/about`, `/en-US` and `/uk/xx` answer 404; `/about`, `/en`, `/en/about` are English                                                                   |
| e    | on `pressure`, 100 concurrent requests across four locales each render their own                                                                                 |
| e2   | `shared` renders each locale right alone, then the burst mixes them; without this, a green e could mean the burst never overlapped                               |
| g    | on `failed`, `/uk` renders the en fallback, its payload holds `uk` as `null`, and the hydrated page asks the loader for nothing                                  |
| h    | on `failed`, `/uk` → `/uk/about` → `/about` asks for nothing; back on `/uk/about` the layout's `setLocale()` retries `uk` once, which then renders               |
| h2   | on `failed`, `/` → `/uk` with the browser's `uk` load held, then `/` before it lands: once released and the `uk` switch settled, `/` is English                  |
| h3   | on `failed`, `/` → `/uk` with the browser's `uk` load failing stays English; `/uk/about` asks for nothing, `/about` → `/uk/about` retries once                   |
| h4   | SvelteKit, on `failed`: after a failed `/` → `/uk`, the `uk` link again reruns the layout's load, which retries `uk` once; SolidStart skips                      |
| h5   | on `failed`, `/` → `/uk` with the browser's `uk` load failing shows the error in English; its Try again button retries `uk` once, which renders                  |
| h6   | SvelteKit, on `failed`: `/de` → `/` → `/de` after the server's `de` catalog lost a key; the later payload replaces it, the en fallback renders                   |
| dev  | the example's own `vite dev` (the binding processed by Vite, the core left external): a request for `/uk` answers 200 in Ukrainian                               |
| hot  | on the example's own `vite dev`, a saved catalog is on the page in place, with the counter as it was; a reload renders it too                                    |
| f    | the example's own `typecheck`                                                                                                                                    |

Step dev runs the example's own dev server (not a build) and requests `/uk` once: a binding in development meets a core in production there, a pairing no built app has, and a crash while rendering it is a 500.

Step hot (`hot-catalogs.spec.ts`) runs on the dev server too, before the copy is built: it saves `src/locales/en.json` of the copy while a page is open. It was seen red against the packages without the in-place update.

The variants are text edits of the temp copy, listed in `RECIPE_VARIANTS` in `lib.mjs`; an edit
that no longer matches exactly once fails the build instead of testing the wrong app. `pressure`
exists because, with bundled catalogs and nothing else to wait for, requests render one at a
time: a shared instance then comes out right too, and SolidStart without `deferStream` still has
the text in its first flush. Each step was seen red against a break of the recipe before it was
trusted: `<html lang>` left unwritten (a), `deferStream` removed (a2), the browser instance built
without the payload (b), the SvelteKit `$effect.pre` removed or the Solid `<Show>` not keyed (c),
the locale check removed from `load` or `matchFilters` (d), the `shared` build for e, the
layout's locale guard removed (g, h: the hydration then asks for `uk` again), and the guard
comparing with `i18n.locale`, which is still `en` while `uk` loads (h2: the held switch lands on `/`).
Step h3 is green on that guard too: it pins behaviour, and was not seen red. Step h4 was seen red
with the SvelteKit layout's `.catch` keeping the failed locale (the payload for it then asks for
nothing).
Steps h2 and h3 wait on no clock: the `failed` build wraps the browser instance's `setLocale()`
to record how each switch settled (`window.__settled`), and they read the page once the `uk`
switch has.

Step h pins what a later navigation does with a locale that failed on the server, not a promise:
the payload of every new request for it carries `null` again, and the layout's explicit
`setLocale()` on a switch to it is a retry in the browser, so each such switch may ask the loader
once more. A navigation within the locale (`/uk` → `/uk/about`) asks for nothing.
Step h3 does the same for a switch that failed in the browser. Neither layout runs again within
the locale (SvelteKit's layout data depends on the locale only), so `/uk/about` asks for nothing and
a switch away and back retries. A link to the URL on screen (the switcher's `uk` link on `/uk`) is
where the two differ. SvelteKit runs the layout's load again and hands over a payload for the same
locale, so its layout forgets a failed switch's locale and that payload retries (h4). SolidStart's
layout runs only when the route's locale changes, which that link does not, so it asks for nothing
and remembering the failed locale cannot block a retry; h4 skips there.
