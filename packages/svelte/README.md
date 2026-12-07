<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/svelte</h1>

<p align="center">ICU messages and typed keys in Svelte 5, built on runes: <code>setI18n()</code>, <code>useI18n()</code> and <code>&lt;T&gt;</code>. 6.37 KB min+gzip with ICU, Svelte not counted.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/svelte"><img src="https://img.shields.io/npm/v/@comvi/svelte?color=blue" alt="npm"></a>
  <img src="https://img.shields.io/badge/min%2Bgzip-6.37%20KB-blue" alt="6.37 KB min+gzip">
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/svelte">Svelte guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/svelte">GitHub</a>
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
- **Server rendering without a second load**, SvelteKit included. The browser starts from the
  catalogs the server rendered with ([Server rendering](#server-rendering)).
- **Small.** `setI18n()`, `useI18n()` and `t()` with a param, ICU included: 6.37 KB min+gzip,
  Svelte not counted. A bundler leaves out CDN loading, detection and formatting when the app does
  not import them.
- Numbers, currency, dates and lists formatted for the locale with `useFormat()` from
  `@comvi/svelte/format`.

## Install

```bash
npm install @comvi/svelte # peer: svelte ^5.14.3
```

## Setup

Create the i18n instance, pass it to `setI18n()` in the root component, and read translations in
any component below it. The app's entry mounts `App.svelte`:

```ts title="src/i18n.ts" check=group=svelte-app
import { createI18n } from "@comvi/svelte";

export const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});
```

```svelte title="src/App.svelte" check=group=svelte-app
<script lang="ts">
  import { setI18n, useI18n } from "@comvi/svelte";
  import { i18n } from "./i18n";

  setI18n(i18n);
  const ui = useI18n();
</script>

<button onclick={() => ui.setLocale(ui.locale === "en" ? "uk" : "en")}>
  {ui.t("greeting", { name: "Alice" })}
</button>
```

`t()` fills `{name}` from its second argument. `locale`, `dir`, `isReady`, `isLoading` and
`isFetching` are getters: read them through the object (`ui.locale`), because a destructured one is
read once. Both catalogs are inline, so the switch loads nothing; with a `loader`, `setLocale()` can
fail: see [A failed `setLocale()`](#a-failed-setlocale).
A key the current locale lacks renders as the key itself; with `fallbackLocale: "en"` in the options
it renders the `en` message.

## Typed keys

Typed keys come from JSON catalogs: `src/locales/<locale>.json` is the `default` namespace,
`src/locales/<namespace>/<locale>.json` the others. Install `@comvi/vite-plugin` as a dev dependency
and add `comviTypes({ from: "./src/locales", sourceLocale: "en" })` to the `plugins` of
`vite.config.ts`. `vite dev` and `vite build` then write `src/types/i18n.d.ts`; keep it inside the
`include` of your `tsconfig.json`. Commit the file: a type check that runs before Vite
(`svelte-check`, or CI on a fresh clone) finds none,
and without the file `t()` accepts any key. To keep it out of git, install
`@comvi/cli` as a dev dependency and write it before the check: `npx comvi typegen --from ./src/locales --source-locale en`. For
`{ "greeting": "Hello, {name}!" }` in `src/locales/en.json` the file reads, after a header
comment:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=svelte-typed
import '@comvi/svelte';

declare module '@comvi/svelte' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

From then on, a key that is not in the catalog, here `greting`, is a type error that `svelte-check`
reports:

```svelte title="src/Greeting.svelte" check=group=svelte-typed check=expect-error
<script lang="ts">
  import { useI18n } from "@comvi/svelte";
  const t = useI18n().t;
</script>

<h1>{t("greting", { name: "Alice" })}</h1>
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

```ts title="src/i18n.ts"
import { createI18n } from "@comvi/svelte";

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

For JSON files on a server or a CDN, `cdn(url)` from `@comvi/svelte` fetches `<url>/<locale>.json`
and `<url>/<ns>/<locale>.json`
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)). The Comvi
platform serves its catalogs in this layout ([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

## First paint

With a `loader`, nothing gates the first paint: mount the app after `i18n.ready` resolves
(`i18n.ready.then(() => mount(App, { target: document.body }))`), or branch on `isReady` in the root
component.

With `detect()` and a `loader`, waiting for `i18n.ready` also lets the detection finish: on the
line after `createI18n()` `i18n.locale` is still the `locale` option, and it becomes the detected
locale once that locale's catalog is in. Code that runs before that reads the `locale` option, and a `setLocale()` it calls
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
else: after a failed first load `i18n.ready` still resolves and `t()` renders the lookup chain's
text or the key: what the user sees is your `isReady` branch.

```ts title="src/i18n.ts" check=group=svelte-cdn
import { createI18n, cdn } from "@comvi/svelte";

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
with `undefined`. A call that a newer `setLocale()` overtook resolves `undefined` too, and
`r.locale` is what is on screen. Write `const failure = await r.setLocale(code)` and test
`failure !== undefined`.

## Retry with `load()`

A namespace whose load failed renders its "not available" branch, and mounting the component again
does not call the loader. `i18n.load(ns)` does: it calls the loader again for the catalogs of `ns`
that failed, and it resolves with an `Error` only when the locale's own catalog fails again
and no catalog of its parents (`de` for `de-AT`) is usable; a `fallbackLocale`'s does not count.

```svelte title="src/Account.svelte" check=group=svelte-app
<script lang="ts">
  import { useI18n } from "@comvi/svelte";
  const r = useI18n("account");
  let failed = $state(false);
  async function toggle() {
    failed = false;
    const failure = await r.setLocale(r.locale === "en" ? "uk" : "en");
    if (failure !== undefined) failed = true;
  }
  const retry = () => void r.i18n.load("account"); // isReady and isLoading follow the retry
</script>

{#if r.isLoading}<p class="spinner"></p>
{:else if !r.isReady}<button onclick={retry}>Not available. Retry</button>
{:else}<h2>{r.t("title")}</h2>{/if}
<button onclick={toggle}>{failed ? "Could not switch. Try again" : r.locale}</button>
```

## Markup in a translation

`<T>` renders a message that has tags. For `"terms": "Read the <link>terms</link> <b>in full</b>."`,
write `<T i18nKey="terms" components={{ b: "strong" }}>` with a snippet for the link inside it,
`{#snippet link(children: string)}<a href="/terms">{children}</a>{/snippet}`. A tag renders through
its `components` entry (a tag name, a component, or `{ component, props }`), else through a snippet
of its name (`children` is the tag's text), else as its inner text: a `components` entry beats a
snippet of the same name, unlike a handler prop in React, Solid and Vue. A value prop beats
`components`: `count={3}` stays the param `count` when `components` has a `count` entry. Every prop but `i18nKey`,
`components`, `ns`, `locale` and `markers` is a param, and a param is always text
([limit](https://comvi.io/docs/i18n/limitations#params-are-text)). A param or a tag
cannot be named `default`, `key` or `ref` either: the type generator refuses them. `t()` returns a string: with
typed keys, a key whose message has tags is a type error in `t()`: render it with `<T>`.

## Server rendering

Create an i18n instance per request with the options the browser uses (`timeZone` is required).
`render()` of `svelte/server` is synchronous, so load what the page shows first and check each
namespace it reads, `default` included, with
`const failure = await i18n.load("account"); if (failure !== undefined) throw failure;` (`ready`
alone does not say which load failed). Without the check, the render goes on with fallback text,
keys or a component's own not-available branch, and `onError` has the report. Return
`handover(i18n)` (an export of `@comvi/svelte`) to the page as data. In the browser,
`setI18n(createI18n({ ...options, ...payload }))` starts from the server's state: hydration matches,
and the loader is asked for nothing the server sent.

In SvelteKit the options live in one module that the server `load` and the layout share:

```ts title="src/lib/i18n.ts" check=group=svelte-kit
export const options = {
  fallbackLocale: "en",
  timeZone: "UTC",
  loader: (locale: string, ns: string) =>
    (ns === "default"
      ? import(`../locales/${locale}.json`)
      : import(`../locales/${ns}/${locale}.json`)
    ).then((module) => module.default),
};
```

The root layout stays mounted, and a client navigation brings a new payload in `data`.
Give its catalogs to the same instance with `applyHandover(i18n, data.catalogs)`, in `$effect.pre`:

```svelte title="src/routes/+layout.svelte" check=group=svelte-kit
<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { applyHandover, createI18n, setI18n, type Handover } from "@comvi/svelte";
  import { options } from "../lib/i18n";

  let { data, children }: { data: Handover; children: Snippet } = $props();

  // The first payload: the instance is built once.
  const i18n = untrack(() => createI18n({ ...options, ...data }));
  setI18n(i18n);

  // Every later payload: its catalogs, then its locale.
  let routeLocale = i18n.locale;
  $effect.pre(() => {
    applyHandover(i18n, data.catalogs);
    if (data.locale != routeLocale) i18n.setLocale((routeLocale = data.locale));
  });
</script>

{@render children()}
```

Each slot of the payload (one namespace in one locale) replaces the instance's slot whole: a key
the server no longer has is gone, and `null` is a load that failed on the server. A slot the
payload omits is kept. `i18n.add()` would only patch on top. The object applied last is
not applied again, even if it was changed in place since: pass a new object. `applyHandover()` does not
switch the locale: the app calls `setLocale(data.locale)`, which can fail as any switch can
([A failed `setLocale()`](#a-failed-setlocale)). The layout of
[`examples/sveltekit`](https://github.com/comvi-io/comvi-js/tree/main/examples/sveltekit) handles
that failure too ([Server-side rendering](https://comvi.io/docs/i18n/ssr)).

`dateStyle` and `timeStyle` presets can render differently in Node and in the browser when their ICU
data differ, which shows as a hydration mismatch: for a date rendered on the server, prefer explicit
fields (`{ day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }`).

## Notes

`@comvi/svelte` is the one package the app installs: it brings the core at its own version and
re-exports what an app needs (`createI18n`, `cdn`, `detect`, `persist`, `devtools`, the formatters,
the types), so the examples import Comvi APIs from `@comvi/svelte`, except `useFormat()`, which is
in `@comvi/svelte/format`. `detect`, `persist` and `devtools` are plugins of `createI18n`:
`plugins: [detect({ locales: ["en", "uk"] }), persist(), devtools()]`.

`negotiate(requested, supported, fallback?)` picks the best supported locale for a list of
requested ones, most preferred first (`navigator.languages`).

With two copies of the core in one app (two versions, or one version installed twice) nothing
fails at import: an error that names both versions is thrown when an instance created by one copy
reaches code of the other.

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Limits

[Limits](https://comvi.io/docs/i18n/limitations) lists what Comvi i18n does not do. Among its
entries:

- [`{count, number}` and `{when, date}` are not message syntax](https://comvi.io/docs/i18n/limitations#no-number-date-args): format the value with `useFormat()` from `@comvi/svelte/format` (`const f = useFormat()`, then `t("total", { amount: f.currency(9.5, "EUR") })`) and pass the result as a plain param.
- [A handed-over catalog replaces the browser's catalog of the same locale and namespace whole](https://comvi.io/docs/i18n/limitations#handover-replaces-slot).
- [A server payload carries every catalog the server instance holds, inline catalogs included](https://comvi.io/docs/i18n/limitations#handover-size).

Read next: the [Svelte guide](https://comvi.io/docs/i18n/svelte) and
[Loading translations](https://comvi.io/docs/i18n/loading-translations).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
