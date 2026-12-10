# Comvi examples

Seven small apps, one per framework, that show what the Comvi i18n library does: switch between
English, Ukrainian, German and Arabic and watch plurals, dates, markup, lazy loading and
right-to-left layout follow. Every one of the seven renders the same showcase page, one card per
feature, from the same catalogs in [`locales`](./locales). Two more, [`sveltekit`](./sveltekit)
and [`solidstart`](./solidstart), are the [SvelteKit](https://comvi.io/docs/i18n/guides/sveltekit)
and [SolidStart](https://comvi.io/docs/i18n/guides/solidstart) guides from the docs as apps. Open one on StackBlitz from the table, or run it locally in one command.

## The seven

| example                | binding                     | routing and rendering                                     | open                                                                                     |
| ---------------------- | --------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [`react`](./react)     | `@comvi/react`              | client, React Router, locale in memory                    | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/react)   |
| [`vue`](./vue)         | `@comvi/vue`                | client, Vue Router, locale in memory                      | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vue)     |
| [`svelte`](./svelte)   | `@comvi/svelte`             | client, sv-router, locale in memory                       | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte)  |
| [`solid`](./solid)     | `@comvi/solid`              | client, Solid Router, locale in memory                    | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/solid)   |
| [`vanilla`](./vanilla) | `@comvi/core`, no framework | client, History API, locale in memory                     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla) |
| [`next`](./next)       | `@comvi/next`               | server-rendered, then hydrated; locale in the URL (`/uk`) | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/next)    |
| [`nuxt`](./nuxt)       | `@comvi/nuxt`               | server-rendered, then hydrated; locale in the URL (`/uk`) | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/nuxt)    |

In the five client examples the locale lives in memory: `detect()` picks the first one from
`?lang=`, the `comvi_locale` cookie, `localStorage` or the browser's languages, `persist()` writes every switch to
that cookie, and the app renders once `i18n.ready` has the catalogs. In `next` and `nuxt`, `/en`,
`/uk`, `/de` and `/ar` are four real addresses: the switcher navigates, the HTML that comes back over the
wire is already in that language, and every page has a translated `<title>`, a canonical link and
one hreflang link per locale. Next.js 15.5 may not start in
StackBlitz WebContainers ([vercel/next.js#84026](https://github.com/vercel/next.js/issues/84026));
if the `next` example does not open there, run it locally.

## What every example shows

Each card on the page is one feature, in the same order in all seven:

- **Parameters:** `t("greeting.hello", { name })`, and a parameter always renders as text, never
  as markup.
- **ICU plurals** on a live counter, with each language's own plural rules.
- **Ordinals:** `selectordinal` knows that English says 1st, 2nd, 3rd and Ukrainian does not.
- **Select:** one message branching on a value such as a gender.
- **Markup inside a translation:** `<link>…</link>` in the catalog, and the app decides that it
  renders as an `<a href>`.
- **Dates, numbers and currency** formatted for the active locale.
- **Lazy loading** of catalogs and of namespaces: a language is fetched the first time it is
  picked, and the `account` namespace the first time its page opens. Watch the network panel.
- **Call options:** `locale` per call, so language names render in their own language, and a list
  of only the catalogs loaded so far.
- **Fallback and a missing key:** a key missing from `uk` shows its English value; a key in no
  catalog renders as itself.
- **A missing parameter** stays visible as its own placeholder, `{name}`, instead of disappearing.
- **The `onError` hook**, wired to a counter of distinct missing keys you could send to your
  tracker.
- **A failed load:** a language whose catalog cannot be loaded leaves the page in the language it
  shows, with an error and a **Try again** button; so does the Account page when its namespace
  cannot be loaded. The button calls `setLocale()` or `i18n.load("account")` again, which asks the
  loader again.
- **A second page**, Account, that loads the `account` namespace and keeps the chosen language on
  the way there and back.
- **Right-to-left:** pick Arabic in the switcher and the page turns RTL through the library's
  `dir`.

Every example also has **typed keys**: a declaration generated from the English catalogs makes
`t()` reject a key no catalog has and a call that leaves out a parameter its message uses. The
fallback and missing-parameter cards make exactly those two calls on purpose, under
`@ts-expect-error`, so the example's `typecheck` fails if the types are not in place.

Each example has its own README with the file where the setup lives.

## The SSR recipes

| example                      | binding         | routing and rendering                                               |
| ---------------------------- | --------------- | ------------------------------------------------------------------- |
| [`sveltekit`](./sveltekit)   | `@comvi/svelte` | server-rendered, then hydrated; `/` is English, `/uk`, `/de`, `/ar` |
| [`solidstart`](./solidstart) | `@comvi/solid`  | server-rendered, then hydrated; `/` is English, `/uk`, `/de`, `/ar` |

Neither binding ships a server integration for its framework, so these two show the wiring the
docs describe: an instance per request on the server, the catalogs handed to the browser as data,
and a browser instance that follows the URL on client navigation. Two pages, with a greeting, a
plural counter, `<T>` and an English fallback, and no feature gallery. They read
their bundled catalogs only, so the "Connect your Comvi project" variables below do not apply;
each README says where `cdn()` goes instead.

## How an example is wired

An example creates one instance in its `src/i18n.ts` (Next: one per request from `src/i18n/server.ts`, Nuxt: `src/comvi.i18n.ts`): the locale, a loader that reads one bundled file per catalog (or the Comvi CDN with those files as the fallback), the locale detector, and `devtools()`, which makes the instance visible to the Comvi browser extension and lets it load the in-context editor. React's, with the counter plumbing left out:

```ts title="src/i18n.ts"
import { createI18n, cdn, devtools, detect, persist, type Loader } from "@comvi/react";

const bundled = {
  en: () => import("./locales/en.json").then((m) => m.default),
  uk: () => import("./locales/uk.json").then((m) => m.default),
  "en:account": () => import("./locales/account/en.json").then((m) => m.default),
};

const fromBundle: Loader = async (locale, ns) => {
  const load = bundled[(ns === "default" ? locale : `${locale}:${ns}`) as keyof typeof bundled];
  if (!load) throw new Error(`No bundled catalog for ${locale}/${ns}`);
  return load();
};

const cdnUrl: string | undefined = import.meta.env.VITE_COMVI_CDN_URL;

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: cdnUrl ? cdn(cdnUrl, { fallback: bundled }) : fromBundle,
  plugins: [detect({ locales: ["en", "uk", "de", "ar"] }), persist(), devtools()],
});
```

### Typed keys

The five Vite examples and the two SSR recipes add `comviTypes()` from `@comvi/vite-plugin` to
`vite.config.ts`; it writes `src/types/i18n.d.ts` on `vite build` and on every catalog change in
`vite dev`. Next passes `types` to `withComvi()` in `next.config.ts`; Nuxt sets `comvi.types` in
`nuxt.config.ts`, which writes the file under `.nuxt/` before `nuxt typecheck`:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" }), react()],
});
```

The file is generated, so it is not committed. Outside Nuxt, `npm run typecheck` writes the same bytes with
`comvi typegen --from src/locales --source-locale en` first, so it checks a fresh clone too.

### A failed load

`setLocale()` resolves with an `Error` when no catalog of the new locale or its parents (`de` for
`de-AT`) can be loaded and keeps the current locale on screen; `load("account")` resolves with an
`Error` when the namespace's catalog of the locale on screen fails and no parent's is usable. Both
report the error through `onError` first; every other call resolves with nothing. The switchers
read that value (`const failure = await setLocale(code)`) and show `app.load_failed` with an
`app.retry` button when it is an `Error`. The Account page shows the same error where
`useI18n("account")` is neither loading nor ready (React and Vue read the result of the route's
`load("account")` instead), and its button calls `i18n.load("account")`. With the CDN variable
set, the retry fetches the catalog again. A bundled catalog is a dynamic `import()`, and Chromium
keeps a failed `import()` failed until the page reloads, so there the retry fails again until then.

## Run locally

Every example installs from npm and starts with one command:

```sh
cd examples/react
npm install
npm run dev
```

The examples depend on the published packages, never on `workspace:*`, so each directory works on
its own, the way StackBlitz opens it.

## Connect your Comvi project

The catalogs in each example's `src/locales` are bundled with the app. Set one variable before you
build or start the dev server, and the example reads its translations from your Comvi project's CDN
instead, keeping the bundled catalogs as the fallback when the CDN cannot be reached:

| example                            | variable                                                   |
| ---------------------------------- | ---------------------------------------------------------- |
| react, vue, svelte, solid, vanilla | `VITE_COMVI_CDN_URL` (build time)                          |
| next                               | `NEXT_PUBLIC_COMVI_CDN_URL` (build time)                   |
| nuxt                               | `NUXT_PUBLIC_COMVI_CDN_URL` (runtime config `comviCdnUrl`) |

```sh
VITE_COMVI_CDN_URL=https://cdn.comvi.io/<your-project> npm run dev
```

The CDN serves `{cdnUrl}/{locale}.json` for the default namespace and
`{cdnUrl}/{namespace}/{locale}.json` for the rest.

## The catalogs

[`locales`](./locales) is the single source: `{en,uk,de,ar}.json` are the default namespace and
`account/{en,uk,de,ar}.json` is the `account` namespace, flat (`"greeting.hello": "…"`) and in the
layout the CDN serves. StackBlitz opens
one directory out of the tree, so the catalogs are copied into `examples/<framework>/src/locales/`
rather than symlinked. Edit the shared copy, then:

```sh
pnpm examples:sync-locales                        # re-copy into every example
node scripts/examples-sync-locales.mjs --check    # fail if a copy drifted
```

## Maintainers

The manifests ask for the latest release's range; the release commit moves them. To run a
development branch's examples against the packages on npm's `next` tag, run
`pnpm examples:use-tag next` (`pnpm examples:use-tag --print` shows what each asks for). The
build-and-typecheck gate and the browser suite that drive these nine are documented in
[`scripts/examples-e2e/README.md`](../scripts/examples-e2e/README.md).
