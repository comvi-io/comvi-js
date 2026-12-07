<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/core</h1>

<p align="center">ICU messages, plurals and markup for any JavaScript runtime: 5.27 KB min+gzip with ICU, no dependencies.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue" alt="npm"></a>
  <a href="https://bundlejs.com/?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D"><img src="https://img.shields.io/badge/min%2Bgzip-5.27%20KB-blue" alt="5.27 KB min+gzip"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="No dependencies">
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/vanilla">Vanilla guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/core">GitHub</a>
</p>

Use it on its own in a server script, a static site or Web Components. With a framework, install
the framework's package instead (`@comvi/react`, `@comvi/vue`, `@comvi/solid`, `@comvi/svelte`,
`@comvi/next`, `@comvi/nuxt`): it brings this one at its own version and re-exports what an app
needs.

## What it does

- **Plurals that follow the language.** ICU `plural`, `selectordinal` and `select`, with nothing
  to enable ([Write messages](#write-messages)).
- **Rich text without HTML strings.** A tag in a message renders through a handler you pass to
  `t()`; a `{param}` is always text.
- **Typed keys and params.** With a declaration generated from your JSON catalogs
  ([Type safety](https://comvi.io/docs/i18n/type-safety)), an unknown key or a missing param is a
  type error.
- **Catalogs from anywhere.** Inline `messages`, a [`loader`](#load-catalogs), or `cdn(base)` for
  [JSON on a server or CDN](#load-from-a-server-or-cdn).
- **Small.** `createI18n()` with `t()`, a param and a plural, ICU included: 5.27 KB min+gzip. CDN
  loading, detection and formatting are separate imports ([Subpaths](#subpaths)).
- A [locale switch](#switch-the-locale) keeps the current locale on screen while the requested
  catalogs load.
- Formatters for numbers, currency, dates, relative time and lists, from `@comvi/core/format`.
- `detect({ locales })` picks the browser's locale and `persist()` saves each switch;
  `handover(i18n)` builds the payload a server render passes to the browser.

## Install

```bash
npm install @comvi/core
# Node 22 or newer. ESM only. No dependencies.
```

## Create the i18n instance

```ts title="src/i18n.ts" check=group=core-1
import { createI18n } from "@comvi/core";

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  messages: {
    en: {
      greeting: "Hello, {name}!",
      cart: "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}",
    },
    uk: { greeting: "Привіт, {name}!" },
  },
});

i18n.t("greeting", { name: "Alice" }); // "Hello, Alice!"
i18n.t("cart", { count: 2 }); // "2 items"
```

`createI18n()` is synchronous: inline `messages` render on the next line, and there is no `init()`
to await. `messages` holds the `default` namespace by locale, written flat (`"account.title"`) or
nested (`{ account: { title } }`); both are the key `account.title`. A key with no message in the
locale or its fallback locales renders the key. `onError` receives `missing_key` for it once a
catalog of its namespace is in place and, with a `loader`, no catalog the read looks in is still
loading or was never requested ([Errors](https://comvi.io/docs/i18n/errors)). Without a `loader`
the instance makes no request.

## Write messages

ICU MessageFormat is always on. These are the forms `t()` reads, rendered in `en`:

| Form                                   | Message                                                         | Params               | Renders            |
| -------------------------------------- | --------------------------------------------------------------- | -------------------- | ------------------ |
| `plural`, with `=N`, `offset:` and `#` | `{count, plural, =0 {No items} one {# item} other {# items}}`   | `{ count: 1234567 }` | `1,234,567 items`  |
| `selectordinal`                        | `{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}` | `{ n: 22 }`          | `22nd`             |
| `select`                               | `{g, select, female {She} male {He} other {They}} replied`      | `{ g: "female" }`    | `She replied`      |
| Tag                                    | `Read the <link>terms</link>`                                   | a `link` handler     | `Read the [terms]` |
| Quoting                                | `Use '{name}' as is`                                            | none                 | `Use {name} as is` |

`#` is the one value a message formats for the locale. A plain `{x}` prints `String(value)`, so
`{year}` with `2026` stays `2026`. `{x, number}`, `{x, date}` and `{x, time}` are not part of the
syntax: such a message renders its key, and `onError` receives `syntax` with the hint "format it in
code with useFormat()". `useFormat()` is the bindings' hook. With the core alone, the same
formatters are functions of `@comvi/core/format` that take the instance first: format the value,
then pass the string as a plain param.

```ts title="src/total.ts" check=group=core-1
import { formatCurrency, formatDate } from "@comvi/core/format";
import { i18n } from "./i18n";

i18n.add("en", { total: "Total: {price}, due {due}", terms: "Read the <link>terms</link>" });

i18n.t("total", {
  price: formatCurrency(i18n, 1234.5, "USD"),
  due: formatDate(i18n, new Date(2026, 0, 2), { dateStyle: "medium" }),
}); // "Total: $1,234.50, due Jan 2, 2026"
i18n.t("terms", { link: (parts) => `[${parts.join("")}]` }); // "Read the [terms]"
```

The formatters are `formatNumber`, `formatCurrency`, `formatDate`, `formatDateRange`,
`formatRelativeTime`, `formatList` and `displayName`; each follows the instance's locale. A tag
handler receives the tag's content as a list of parts, and a tag with no handler renders its
content as text.

## Switch the locale

```ts title="src/switch.ts" check=group=core-1
import { i18n } from "./i18n";

const stop = i18n.on(() => {
  document.documentElement.lang = i18n.locale;
  document.querySelector("h1")!.textContent = i18n.t("greeting", { name: "Alice" });
});

await i18n.setLocale("uk"); // the listener runs, and i18n.locale is "uk"
stop();
```

`on(fn)` calls `fn` on every change the instance publishes (a switch, a catalog added, a load that
starts or settles, a failed one too) and returns the function that unsubscribes; it takes no event
name. `setLocale()` loads what the new locale needs, keeps the current locale on screen meanwhile,
then switches. It resolves with an `Error`, and the locale stays, only when the new locale's own
load failed in every namespace it waited for and none of them has a catalog of the new locale or of
its parents (`de` for `de-AT`) in place. An invalid tag resolves with a `RangeError` and does not
overtake a pending switch. Every other call resolves `undefined`, a call that a newer
`setLocale()` overtook included: read `i18n.locale` for what is on screen.

## Load catalogs

```ts title="src/i18n.ts" check=group=core-2
import { createI18n } from "@comvi/core";

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  namespaces: ["default", "account"],
  loader: async (locale, ns) => {
    const module = await (ns === "default"
      ? import(`./locales/${locale}.json`)
      : import(`./locales/${ns}/${locale}.json`));
    return module.default;
  },
  onError: (error) => console.warn(error.code, error.locale, error.ns, error.key),
});

await i18n.ready;
i18n.ns("account")("title");
```

`<locale>.json` is the `default` namespace and `<ns>/<locale>.json` the others: the layout
`comvi pull` writes and the type generators read. The loader receives `(locale, ns, signal)` and
returns the catalog itself, so return `module.default`. A JSON module returned whole is not the
catalog: its messages are under `default`, so `t("title")` renders its key and the only report is
`missing_key`. `i18n.ns("account")` is `t()` bound to that namespace.

The first loads start inside `createI18n()`. `ready` resolves when the loads in flight have settled,
failed or not, and never rejects: when a locale's own load failed, `t()` renders fallback text or
the key and `onError` has received `load_failed`. A binding's `isReady` tells whether the locale on
screen has a usable catalog. With the core alone, ask `i18n.has(key)` or await `load(ns)`: it
resolves with an `Error` only when the locale's own catalog failed and no parent's (`de` for
`de-AT`) is usable.

`setLocale()` and `load()` do not reject for a failed load. They resolve with the failure, an
`Error` (the loader's own when it rejected with an `Error`, else one whose `cause` is the
rejection, as for an `Error` from another realm or with a `then` property; a `RangeError` for an
invalid tag), or with `undefined`. Write `const failure = await i18n.load(ns)` and test
`failure !== undefined`; a call you do not await raises no `unhandledrejection`.

```ts title="src/billing.ts" check=group=core-2
import { i18n } from "./i18n";

const failure = await i18n.load("billing"); // after a failure, a new call asks the loader again
if (failure !== undefined) throw failure;
i18n.has("invoice.title", { ns: "billing" }); // true

const switchFailure = await i18n.setLocale("uk");
if (switchFailure === undefined && i18n.locale === "uk") {
  await i18n.load("billing"); // load() does not follow a switch: ask again for the new locale
}
```

`setLocale()` reloads only the namespaces of the `namespaces` option, so await the switch first
and `load()` second ([the limit](https://comvi.io/docs/i18n/limitations#vanilla-load-and-switch)),
once `uk` is on screen: a refused switch resolves with an `Error`. An overtaken call resolves
`undefined`. Read `i18n.locale` to see which locale is on screen.
`t()` and `has()` only read: they never start a request.

## Load from a server or CDN

```ts title="src/i18n.ts" check=group=core-3
import { createI18n } from "@comvi/core";
import { cdn } from "@comvi/core/cdn";

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: cdn("https://cdn.example.com/i18n", {
    fallback: { en: () => import("./locales/en.json").then((module) => module.default) },
  }),
});
```

`cdn(base)` fetches `<base>/<locale>.json` for the `default` namespace and
`<base>/<ns>/<locale>.json` for the others, from any server or CDN
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)).
`fallback` is a bundled copy for when the CDN does not answer, keyed by `"<locale>"` or
`"<locale>:<ns>"`. It is not a base the CDN lays over: while the CDN answers, a key that only the
copy has renders as a key. A server that creates an instance per request passes one
`createCatalogStore()` to every loader (`cdn(base, { store })`), so the requests share one fetch.
With `next` the store is not used: each load is a `fetch` that Next's fetch cache handles as `next` says (`revalidate: 0`: a request every time).

The Comvi platform serves its catalogs in this layout, and `api(base, { key })` reads them from its
API with a project API key, for a server or a script
([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

Do not put `messages` beside `loader` for the same catalog. An inline catalog switches off loading
for its pair of locale and namespace: with `messages: { en }`, the loader is never called for
`en` and `default`, not at the start and not by `load()`, and the same holds after `add()` created
the pair. The other namespaces of `en` and every other locale still load. The entry on the limits
page is [`messages` and `loader`](https://comvi.io/docs/i18n/limitations#messages-and-loader).

## Subpaths

| Import                 | What it gives you                                                                |
| ---------------------- | -------------------------------------------------------------------------------- |
| `@comvi/core`          | `createI18n`, `negotiate` and the types                                          |
| `@comvi/core/cdn`      | `cdn`, `createCatalogStore`, and `api` for a server that holds a project API key |
| `@comvi/core/format`   | The seven formatters                                                             |
| `@comvi/core/plugins`  | `detect` and `persist`, for the browser's locale                                 |
| `@comvi/core/ssr`      | `handover(i18n)`: the catalogs and clock a server render hands the browser       |
| `@comvi/core/devtools` | `devtools()`: lets the Comvi browser extension find the instance                 |

`negotiate(requested, supported, fallback?)` picks the best supported locale for a list of
requested ones, most preferred first (`navigator.languages`, an `Accept-Language` list): an exact
match, else the nearest parent, else one of the same language and script; `fallback` when nothing
matches. `LOCALE_KEY` (`@comvi/core/plugins`) is `"comvi_locale"`, the default cookie and storage
key of `detect()` and `persist()`.

`@comvi/core/internal` is the seam the framework packages read the instance through. It is
internal: an app never imports it; the framework packages pin the exact core version they were built with. The handle
`devtools()` puts on `window.__COMVI__` and the types of `@comvi/core/devtools` other than
`devtools()` itself are the browser extension's protocol, versioned by its own number, and internal
too.

Plugins go in the `plugins` option: `plugins: [detect({ locales: ["en", "uk"] }), persist()]`.
`detect()` takes the first of its `locales` it finds in the `?lang=` query (`queryParam` names
another parameter), the `comvi_locale` cookie, `localStorage` or the browser's languages (`order`
changes the sources). The query is a source by default here; locale routing in `@comvi/next` and
`@comvi/nuxt` reads a query parameter only when you name one. With the detected locale's catalog
inline the instance starts in it, and when a `loader` has to fetch the catalog, `i18n.locale` is still the `locale`
option on the line after `createI18n()` and becomes the detected locale once the catalog is in, so
await `i18n.ready` first. `persist()` writes every switch to that cookie, the one `detect()` makes
included, whichever plugin comes first; a visit that stays on the `locale` option writes nothing. `destroy()` aborts the
loads and drops the subscribers; a loaded catalog stays in the instance until then.

A plugin is `{ name, setup(i18n) }`, and `setup` may return its teardown. A binding may set a plugin
up after the instance exists and tear it down without destroying it, then call `setup` again on the
same instance (`@comvi/next` does on React Strict Mode and `<Activity>`), so a plugin keeps its
state per `setup` call and its teardown undoes everything that call did.

## Notes

`@comvi/core` is the i18n instance every Comvi binding builds on: it holds the catalogs and the
current locale, and `t()` renders ICU messages from them.

`@comvi/core` and every binding in an app must be on one version. With two copies of `@comvi/core`
nothing fails at import: an error that names both versions is thrown when an instance created by
one copy reaches code of the other (a binding, or `@comvi/core/format`).

Coming from 0.7: see [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Read next

- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do, starting with
  [no `{x, number}` or `{x, date}`](https://comvi.io/docs/i18n/limitations#no-number-date-args),
  [relative time that does not tick](https://comvi.io/docs/i18n/limitations#relative-not-live) and
  [no unloading of catalogs](https://comvi.io/docs/i18n/limitations#no-unload).
- [Vanilla guide](https://comvi.io/docs/i18n/vanilla): update the DOM from `on()`, instance lifetime.
- [Core API reference](https://comvi.io/docs/i18n/api/core): every option and instance member.
- [Type safety](https://comvi.io/docs/i18n/type-safety): generate the `Catalogs` declaration so `t()` checks keys and params.
- [Upgrade to 0.8](https://comvi.io/docs/i18n/guides/upgrade-to-v08): each 0.7 form and what replaces it.

## Contributing

Bug reports, docs fixes and pull requests are welcome; the setup and what CI checks are in
[CONTRIBUTING.md](https://github.com/comvi-io/comvi-js/blob/main/CONTRIBUTING.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
