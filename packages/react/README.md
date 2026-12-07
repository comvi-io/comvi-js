<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="420">
  </picture>
</p>

<h1 align="center">@comvi/react</h1>

<p align="center">ICU messages and typed keys in React: one provider, one hook, one <code>&lt;T&gt;</code>. 5.98 KB min+gzip with ICU, React not counted.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/react"><img src="https://img.shields.io/npm/v/@comvi/react?color=blue" alt="npm"></a>
  <a href="https://bundlejs.com/?q=@comvi/react&amp;treeshake=%5B%7BcreateI18n,I18nProvider,useI18n%7D%5D&amp;config=%7B%22esbuild%22%3A%7B%22external%22%3A%5B%22react%22%2C%22react-dom%22%5D%7D%7D"><img src="https://img.shields.io/badge/min%2Bgzip-5.98%20KB-blue" alt="5.98 KB min+gzip"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/react">React guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/react">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/react">GitHub</a>
</p>

## What it does

- **Plurals that follow the language.** ICU `plural`, `selectordinal` and `select` in every
  message ([Plurals and selects](#plurals-and-selects)).
- **Rich text without HTML strings.** `<link>terms</link>` in a message renders through `<T>`
  ([Markup in a translation](#markup-in-a-translation)).
- **Typed keys and params.** With the [generated declaration](#typed-keys) in your TypeScript
  project, an unknown key or a missing param is a type error.
- **Catalogs from anywhere.** Inline `messages`, a `loader` with dynamic `import()`, or `cdn(url)`
  for JSON on a server or CDN ([Load catalogs](#load-catalogs)).
- **Server rendering without a second load.** The browser starts from the catalogs the server
  rendered with ([Server rendering](#server-rendering)).
- **Small.** A provider, `useI18n()` and `t()` with a param, ICU included: 5.98 KB min+gzip, React
  not counted. A bundler leaves out CDN loading, detection and formatting when the app does not
  import them.
- Numbers, currency, dates and lists formatted for the locale with `useFormat()` from
  `@comvi/react/format`.

## Install

```bash
npm install @comvi/react # peer: react 18 or 19
```

## Setup

Create the i18n instance, pass it to `<I18nProvider>`, and read translations in any component
below it. The page needs `<div id="root"></div>`:

```tsx title="src/main.tsx" check=group=react-app
import { createRoot } from "react-dom/client";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";

const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});

function App() {
  const { t, locale, setLocale } = useI18n();
  const toggle = () => setLocale(locale === "en" ? "uk" : "en");
  return <button onClick={toggle}>{t("greeting", { name: "Alice" })}</button>;
}

createRoot(document.getElementById("root")!).render(
  <I18nProvider i18n={i18n}>
    <App />
  </I18nProvider>,
);
```

`t()` fills `{name}` from its second argument. Both catalogs are inline, so the switch loads
nothing; with a `loader`, `setLocale()` can fail: see
[A failed `setLocale()`](#a-failed-setlocale).
A key the current locale lacks renders as the key itself; with `fallbackLocale: "en"` in the options
it renders the `en` message.

## Typed keys

Typed keys come from JSON catalogs: `src/locales/<locale>.json` is the `default` namespace,
`src/locales/<namespace>/<locale>.json` the others. Install `@comvi/vite-plugin` as a dev dependency
and add `comviTypes({ from: "./src/locales", sourceLocale: "en" })` to the `plugins` of
`vite.config.ts`. `vite dev` and `vite build` then write `src/types/i18n.d.ts`; keep it inside the
`include` of your `tsconfig.json`. Commit the file: a type check that runs before Vite
(`tsc -b` in the scaffold's `tsc -b && vite build`, or CI on a fresh clone) finds none,
and without the file `t()` accepts any key. To keep it out of git, install
`@comvi/cli` as a dev dependency and write it before the check: `npx comvi typegen --from ./src/locales --source-locale en`. For
`{ "greeting": "Hello, {name}!" }` in `src/locales/en.json` the file reads, after a header
comment:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=react-typed
import '@comvi/react';

declare module '@comvi/react' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

From then on, a key that is not in the catalog is a type error:

```tsx title="src/Greeting.tsx" check=group=react-typed check=expect-error=TS2345
import { useI18n } from "@comvi/react";

export function Greeting() {
  const { t } = useI18n();
  return <h1>{t("greting", { name: "Alice" })}</h1>; // "greting" is not a key
}
```

A param the message uses is required too. A misspelt namespace literal is an error in
`useI18n(ns)`, `t(key, { ns })`, `i18n.load()`, `add()`, `has()` and each entry of the
`namespaces` array. A name held in a `string` (a URL, a route param) passes `load()`, `add()`,
`has()` and `namespaces` unchecked, and so do options typed `I18nOptions` before the call
([limit](https://comvi.io/docs/i18n/limitations#namespace-typos-config)). Catalogs with no
`default` namespace take `useI18n("<namespace>")`: a bare `useI18n()` is a type error there. The check is on a direct call: the hook passed itself as a callback typed `() => …` is not checked. A
wrapper hook types its namespace with `NsArg`: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`. A wrapper's `t` is typed `UseI18n<"shop">["t"]`, the `t` that `useI18n("shop")` returns. Without Vite, see
[Type safety](https://comvi.io/docs/i18n/type-safety).

## Namespaces: `isReady`, `isLoading`, `isFetching` and `ready`

`useI18n("account")` binds `t` and its `T` to the `account` namespace (only the exported `<T>` takes
an `ns` prop: the bound one always reads `account`, and a development build warns when it is
given one) and holds the namespace while the
component is mounted: it loads for the locale on screen and for every locale a switch goes to.
`isReady` is `true` when a catalog of the namespace is usable for the locale on screen. `isLoading`
is `true` when none is usable yet and one is loading: render the placeholder. It is `false` during a
switch beside usable text, which stays on screen. `isReady` and `isLoading` both `false` means the
text is unavailable and nothing is loading (a failed load, or no loader): render fallback content, a
retry button for example. `isReady` and `isLoading` are never both `true`, so either can be tested
first, but `!isReady` alone is also `true` while a catalog loads. `isFetching` is `true` while a
load of the namespace is in flight or about to start, beside usable text too: it is for a busy
indicator next to text that stays on screen, or for waiting before a render. `i18n.ready` is
something else: a promise that resolves when the loads in flight have settled, the failed ones too.
After a failed first load, `ready` has resolved, and `isReady` is `false` only when no usable
catalog exists in the locale's lookup chain (the locale, its parents, the `fallbackLocale`). With
no argument, `useI18n()` reads `default`, and its three flags cover `default` and every namespace of
the `namespaces` option.

## Plurals and selects

Messages are ICU: with `"cart": "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}"`,
`t("cart", { count })` renders `Your cart is empty`, `1 item` and `3 items` for a `count` of 0, 1 and 3. `select`
and `selectordinal` work the same way; `#` is the number in the locale's format.

## Load catalogs

From here on the instance is in its own module: delete `createI18n(…)` from `src/main.tsx` and
import the instance there, `import { i18n } from "./i18n";`.

```ts title="src/i18n.ts"
import { createI18n } from "@comvi/react";

export const i18n = createI18n({
  locale: "en",
  loader: (locale, ns) =>
    (ns === "default"
      ? import(`./locales/${locale}.json`)
      : import(`./locales/${ns}/${locale}.json`)
    ).then((module) => module.default),
});
```

The loader receives `(locale, ns, signal)` and returns the catalog itself: return
`module.default`. A JSON module returned whole is not the catalog: its messages are under
`default`, so `t()` renders the key. In Vite a top-level key that is a legal identifier, such as
`greeting`, still renders, because Vite also exports it by name; `"sign-in"` does not.
`src/locales/<locale>.json` is the `default` namespace, `src/locales/<ns>/<locale>.json`
the others, as the type generator reads them.

For JSON files on a server or a CDN, `cdn(url)` from `@comvi/react` fetches `<url>/<locale>.json`
and `<url>/<ns>/<locale>.json`
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)). The Comvi
platform serves its catalogs in this layout ([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

## First paint

Pass `loading` to `<I18nProvider>` to paint a placeholder until a catalog is usable or the
initial loads have all failed (`<I18nProvider i18n={i18n} loading={<Spinner />}>`), or `suspense`
to suspend to the nearest `<Suspense>` instead. With `detect()`, or any plugin that switches the
locale at creation, both also wait until the detected locale's catalogs are in or have failed: the
first paint is in the detected locale, or, when its load failed, in the `locale` option's. A custom `loader`
that never settles keeps the placeholder up.

Without `loading` or `suspense`, wait before the first render instead: with `detect()` and a
`loader`, render after `i18n.ready` (`i18n.ready.then(() => createRoot(el).render(…))`): on the line after `createI18n()`
`i18n.locale` is still the `locale` option, and it becomes the detected locale once that locale's
catalog is in. Code that runs before that reads the `locale` option, and a `setLocale()` it calls
with that value cancels the detection.

### `messages` beside `loader`

An inline catalog (`messages`, `catalogs` or `add()`) switches off loading for its own pair of
locale and namespace, and for nothing else: the loader is never asked for that pair, while other
namespaces of that locale and the same namespace in other locales still load. So do not inline a
catalog the loader should load. For a bundled catalog that is used when the CDN does not answer, pass
`cdn()` a `fallback`: it is a bundled copy, not a base that the CDN's catalog is laid over
([limit](https://comvi.io/docs/i18n/limitations#messages-and-loader)).

### Report errors with `onError`

`onError` receives every problem as an object with a `code` (`load_failed`, `missing_key` and
others) and the `locale`, `ns` and `key` it concerns. Without it, a development build prints
problems to the console and a production build prints nothing. `onError` reports and changes nothing
else: after a failed first load `i18n.ready` still resolves, the `loading` gate opens and `t()`
renders the lookup chain's text or the key: what the user sees is your `isReady` branch.

```ts title="src/i18n.ts" check=group=react-app
import { createI18n, cdn } from "@comvi/react";

export const i18n = createI18n({
  locale: "en",
  loader: cdn("https://cdn.example.com/i18n", {
    // keys: "<locale>", or "<locale>:<namespace>"
    fallback: { en: () => import("./locales/en.json").then((m) => m.default) },
  }),
  onError(error) {
    if (error.code === "load_failed")
      console.error(`No catalog for ${error.locale}/${error.ns}`, error.cause);
  },
});
```

## A failed `setLocale()`

With a `loader`, `setLocale()` loads the catalogs of the new locale and its parents (`de` for
`de-AT`) before it switches. It keeps the locale and the text on screen, and resolves with an
`Error`, only when the new locale's own load failed in every namespace it waited for and none of
them has a catalog of the new locale or its parents in place, a cached one included. The `Error` is
the loader's own when the loader rejected with an `Error`, else one whose `cause` is the rejection;
an `Error` from another realm or with a `then` property is wrapped too. Calling `setLocale()` again
calls the loader again. A code that is not a locale tag (`""`, `"!!"`) keeps the locale too and
resolves with a `RangeError`.

`setLocale()` and `i18n.load()` do not reject for a failed load: they resolve with the failure or
with `undefined`. A call that a newer `setLocale()` overtook resolves `undefined` too, and `locale`
is what is on screen. Write `const failure = await setLocale(code)` and test
`failure !== undefined`.

## Retry with `load()`

A namespace whose load failed renders its "not available" branch, and mounting the component again
does not call the loader. `i18n.load(ns)` does: it calls the loader again for the catalogs of `ns`
that failed, and it resolves with an `Error` only when the locale's own catalog fails again
and no catalog of its parents (`de` for `de-AT`) is usable; a `fallbackLocale`'s does not count.

```tsx title="src/Account.tsx" check=group=react-app
import { useState } from "react";
import { useI18n } from "@comvi/react";

export function Account() {
  const { t, locale, setLocale, isReady, isLoading, i18n } = useI18n("account");
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    setFailed(false);
    const failure = await setLocale(locale === "en" ? "uk" : "en");
    if (failure !== undefined) setFailed(true);
  };
  const retry = () => void i18n.load("account"); // isReady and isLoading follow the retry
  if (isLoading) return <p className="spinner" />;
  if (!isReady) return <button onClick={retry}>Not available. Retry</button>;
  return (
    <>
      <h2>{t("title")}</h2>
      <button onClick={toggle}>{failed ? "Could not switch. Try again" : locale}</button>
    </>
  );
}
```

## Markup in a translation

`<T>` renders a message that has tags. For `"terms": "Read the <link>terms</link> <b>in full</b>."`,
write `<T i18nKey="terms" link={(c) => <a href="/terms">{c}</a>} components={{ b: "strong" }} />`. A
tag renders through a prop of its name (a function that gets the tag's content), else through its
`components` entry (a tag name, a component, or `{ component, props }`), else as its inner text.
Every prop but `i18nKey`, `components`, `ns`, `locale` and `markers` is a param, and a param is
always text, an element too ([limit](https://comvi.io/docs/i18n/limitations#params-are-text)). A param or a tag
cannot be named `default`, `key` or `ref` either: the type generator refuses them. `t()`
takes the same handlers: `t("terms", { link: (c) => <a href="/terms">{c}</a> })`.

## Server rendering

On a server, create an i18n instance per request (`timeZone` is required), `await i18n.ready`, load
each namespace the route reads, `default` included (a server render starts no load from
`useI18n(ns)`, and `ready` does not say which load failed), render, and embed `handover(i18n)` from
`@comvi/react` in the page. Check each load before the render:
`const failure = await i18n.load("account"); if (failure !== undefined) throw failure;`. Without the
check, the render goes on with fallback text, keys or a component's own not-available branch, and
`onError` has the report. In the
browser, create the instance from that payload first, `createI18n({ ...options, ...payload })`: it
asks the loader for nothing the server sent. `<I18nHandover catalogs locale>` hands a later payload
to a running instance. On a client render, an `<I18nHandover>` under a shut `loading` or `suspense`
gate hands nothing over until the gate opens, so the order is data, then gate, then content. With
two `<I18nHandover>` on one instance, the last payload applied wins for each pair of locale and
namespace; nested ones whose payloads arrive in one commit apply the outer one first, so the inner
one wins, and a nested `null` slot leaves a catalog the instance already has in place. An
`<I18nProvider>` of the same instance between two handovers keeps that order; one of another
instance starts a chain of its own
([Server-side rendering](https://comvi.io/docs/i18n/ssr)). This is classic server
rendering: every module of `@comvi/react` starts with `"use client"`, so in a React Server
Components framework `handover` imported from it is a client reference, not a function a Server
Component can call. In Next.js, `@comvi/next` does the handover.

`dateStyle` and `timeStyle` presets can render differently in Node and in the browser when their ICU
data differ, which shows as a hydration mismatch: for a date rendered on the server, prefer explicit
fields (`{ day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }`).

## Notes

`@comvi/react` is the one package the app installs: it brings the core at its own version and
re-exports what an app needs (`createI18n`, `cdn`, `detect`, `persist`, `devtools`, the formatters,
the types), so the examples import Comvi APIs from `@comvi/react`, except `useFormat()`, which is
in `@comvi/react/format`. `detect`, `persist` and `devtools` are plugins of `createI18n`:
`plugins: [detect({ locales: ["en", "uk"] }), persist(), devtools()]`.

`useLocale()` returns the locale on screen without subscribing to anything else (a component that
only shows or links by locale). `negotiate(requested, supported, fallback?)` picks the best
supported locale for a list of requested ones, most preferred first (`navigator.languages`).
`@comvi/react/internal` is for `@comvi/next` only: an app never imports it.

With two copies of the core in one app (two versions, or one version installed twice) nothing
fails at import: an error that names both versions is thrown when an instance created by one copy
reaches code of the other. Two copies of `@comvi/react` itself give a hook of one copy no provider:
development says so, production throws `[@comvi/react] two copies? (no_provider)`, which also means
a hook outside `<I18nProvider>`. Check with `npm ls @comvi/react`.

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Limits

[Limits](https://comvi.io/docs/i18n/limitations) lists what Comvi i18n does not do. Among its
entries:

- [`{count, number}` and `{when, date}` are not message syntax](https://comvi.io/docs/i18n/limitations#no-number-date-args): format the value with `useFormat()` from `@comvi/react/format` (`const f = useFormat()`, then `t("total", { amount: f.currency(9.5, "EUR") })`) and pass the result as a plain param.
- [A handed-over catalog replaces the browser's catalog of the same locale and namespace whole](https://comvi.io/docs/i18n/limitations#handover-replaces-slot).
- [A server payload carries every catalog the server instance holds, inline catalogs included](https://comvi.io/docs/i18n/limitations#handover-size).
- [After a switch, a namespace inside a hidden `<Activity>` loads when the subtree is shown](https://comvi.io/docs/i18n/limitations#react-activity).

Read next: the [React guide](https://comvi.io/docs/i18n/react),
[Loading translations](https://comvi.io/docs/i18n/loading-translations) and the
[React API reference](https://comvi.io/docs/i18n/api/react).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
