<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.svg">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.svg" width="860">
  </picture>
</p>

<h1 align="center">Comvi i18n</h1>

<p align="center">
  Internationalization for <b>React</b>, <b>Next.js</b>, <b>Vue</b>, <b>Nuxt</b>, <b>Svelte</b>, <b>Solid</b> and plain JavaScript, on one core.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue&label=npm" alt="npm version"></a>
  <a href="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml"><img src="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <b><a href="https://comvi.io/docs/i18n">Documentation</a></b> · <b><a href="https://comvi.io/docs/i18n/quick-start">Quick start</a></b> · <b><a href="examples/README.md">Examples</a></b> · <b><a href="https://comvi.io">Comvi Platform</a></b>
</p>

---

Comvi i18n renders an app's text in the user's language from JSON catalogs, with ICU plurals,
selects and markup in every message. You create one i18n instance, hand it to your framework and
call `t()` in components; the keys and params of `t()` can be typed from the catalogs themselves.

```tsx title="src/main.tsx" check=group=index-1
import { createRoot } from "react-dom/client";
import { createI18n, I18nProvider, T, useI18n } from "@comvi/react";

const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  messages: {
    en: {
      greeting: "Hello, {name}!",
      cart: "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}",
      terms: "Read the <link>terms</link> before you pay.",
    },
    uk: {
      greeting: "Привіт, {name}!",
      cart: "{count, plural, =0 {Кошик порожній} one {# товар} few {# товари} many {# товарів} other {# товару}}",
      terms: "Прочитайте <link>умови</link> перед оплатою.",
    },
  },
});

function App() {
  const { t, setLocale } = useI18n();
  return (
    <main>
      <h1>{t("greeting", { name: "Alice" })}</h1>
      <p>{t("cart", { count: 3 })}</p>
      <T i18nKey="terms" link={(text) => <a href="/terms">{text}</a>} />
      <button onClick={() => setLocale("uk")}>Українська</button>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <I18nProvider i18n={i18n}>
    <App />
  </I18nProvider>,
);
```

Vue, Svelte, Solid, Next.js and Nuxt have the same shape: create the instance, hand it to the
framework, call `useI18n()`. Each one is on [Quick start](https://comvi.io/docs/i18n/quick-start).

## What it does

| Feature           | What you get                                                                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One package       | A framework app installs its binding alone; it brings `@comvi/core` and re-exports what the app imports.                                                                                      |
| ICU messages      | `plural` (with `=N`, `offset:`, `#`), `selectordinal`, `select`, one inside another, and `<tag>` markup, in every message with nothing to enable. Plural categories follow the locale.        |
| Markup            | `<T>` renders a tag through a function or a component you pass. Params are always inserted as text.                                                                                           |
| Typed keys        | A declaration generated from your catalogs makes a misspelt key, a missing param or an unknown namespace a compile error.                                                                     |
| Catalogs          | Inline `messages`, a `loader` with dynamic `import()`, or `cdn(url)` for JSON on any URL with a bundled copy as fallback. `useI18n("account")` loads a namespace where it is used.            |
| Fallbacks         | A missing key is looked up in the locale's parent (`de` for `de-AT`), then in `fallbackLocale`. Problems reach `onError` with a code such as `missing_key` or `load_failed`.                  |
| Server rendering  | `handover(i18n)` gives the browser the catalogs the server rendered with, so the browser loads none of them again. Next.js and Nuxt create an instance per request.                           |
| Formatting        | Numbers, currency, dates, date ranges, relative time and lists through the runtime's `Intl`, in the current locale and the instance's `timeZone` (`useFormat()`).                             |
| Locale detection  | Opt-in plugins: `detect()` reads the query, a cookie, `localStorage` and the browser's languages; `persist()` stores a switch.                                                                |
| Size              | `createI18n()` with `t()`, a param and a plural, ICU included: 5.27 KB min+gzip. A React app with `<I18nProvider>` and `useI18n()`: 5.98 KB. The same in Vue: 6.11 KB. Framework not counted. |
| Only what you use | `cdn()`, detection and formatting are separate entries: an app that does not import them does not ship them. `@comvi/core` has no dependencies.                                               |

## Install

```bash
npm install @comvi/react   # or @comvi/next, @comvi/vue, @comvi/nuxt, @comvi/svelte, @comvi/solid, @comvi/core
```

| Framework          | Package         | Peer dependencies | Guide                                         | Try it                                                                                   |
| ------------------ | --------------- | ----------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| React              | `@comvi/react`  | `react`           | [React](https://comvi.io/docs/i18n/react)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/react)   |
| Next.js            | `@comvi/next`   | `next`, `react`   | [Next.js](https://comvi.io/docs/i18n/next)    | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/next)    |
| Vue                | `@comvi/vue`    | `vue`             | [Vue](https://comvi.io/docs/i18n/vue)         | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vue)     |
| Nuxt               | `@comvi/nuxt`   | `nuxt`            | [Nuxt](https://comvi.io/docs/i18n/nuxt)       | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/nuxt)    |
| Svelte             | `@comvi/svelte` | `svelte`          | [Svelte](https://comvi.io/docs/i18n/svelte)   | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte)  |
| Solid              | `@comvi/solid`  | `solid-js`        | [Solid](https://comvi.io/docs/i18n/solid)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/solid)   |
| Vanilla JavaScript | `@comvi/core`   | none              | [Vanilla](https://comvi.io/docs/i18n/vanilla) | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla) |

The packages are ESM-only and released together: install the same version of every `@comvi/*`
package. An example that does not open in StackBlitz runs locally: [examples](examples/README.md).
Coming from 0.7: [MIGRATION.md](MIGRATION.md).

## Typed keys

`comviTypes()` from `@comvi/vite-plugin`, `withComvi({ types })` in Next.js, `comvi.types` in Nuxt
or `comvi typegen` writes a declaration from your JSON catalogs
([Type safety](https://comvi.io/docs/i18n/type-safety)). For `{ "greeting": "Hello, {name}!" }`:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=index-typed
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

From then on, a key that is not in the catalog does not compile, and neither does a call without
the `name` param:

```tsx title="src/Greeting.tsx" check=group=index-typed check=expect-error=TS2345
import { useI18n } from "@comvi/react";

export function Greeting() {
  const { t } = useI18n();
  return <h1>{t("greting", { name: "Alice" })}</h1>; // "greting" is not a key
}
```

## Next.js and Nuxt

`@comvi/next` works with the App Router. One `t()` renders in Server and Client Components: a page
calls `await getI18n.bindServerHooks({ locale })`, and `useI18n()` and `<T>` then read the
request's catalogs in a Server Component too. `@comvi/nuxt` is a module: `useI18n()`, `<T>` and
`useFormat()` are auto-imported, and `useTranslation(event)` reads translations in a Nitro route.

Both route by locale: a prefix in the URL (`/uk/about`) in one of four modes, translated pathnames
(`/de/ueber-uns`), a domain per locale, detection from the locale cookie and `Accept-Language`, and
canonical and hreflang links (`getAlternates()` in Next.js, `useLocaleHead()` in Nuxt). A link
built by `@comvi/next` from a path stays on your site. The [Next.js](packages/next/README.md) and
[Nuxt](packages/nuxt/README.md) READMEs have the setup.

## Packages and tooling

| Package                                      | What it does                                                                     | Docs                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@comvi/core/cdn`](packages/core)           | Load JSON catalogs from any URL, with a bundled copy                             | [Load translations](https://comvi.io/docs/i18n/loading-translations)      |
| [`@comvi/core/plugins`](packages/core)       | Detect the locale from query, cookie, storage, browser, and remember a switch    | [Plugins API](https://comvi.io/docs/i18n/api/core-plugins)                |
| [`@comvi/core/format`](packages/core)        | Format numbers, currency, dates, lists and relative time for the locale          | [Formatting](https://comvi.io/docs/i18n/formatting)                       |
| [`@comvi/core/ssr`](packages/core)           | `handover(i18n)`: what a server render hands the browser                         | [Server-side rendering](https://comvi.io/docs/i18n/ssr)                   |
| [`@comvi/vite-plugin`](packages/vite-plugin) | Generate the `Catalogs` types from local JSON at dev and build time              | [Vite plugin](https://comvi.io/docs/i18n/plugins/vite-plugin)             |
| [`@comvi/cli`](packages/cli)                 | Pull, push, check catalogs and generate types from the terminal                  | [Comvi CLI](https://comvi.io/docs/cli)                                    |
| [`@comvi/editor`](packages/editor)           | Edit translations inside the running app (loaded by the Comvi browser extension) | [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor) |

## Limits and versions

What the library does not do is on [Limitations](https://comvi.io/docs/i18n/limitations), for
example `{x, number}` in a message (format the value with `useFormat()` and pass it as a param).

**Supported versions:** Node 22 or newer; React 18 and 19 (`@comvi/next`: Next.js
`^15.5.29 || ^16.4.5` with React 19.0 or newer, App Router); Vue 3.5 or newer; Nuxt
`^3.12.3 || ^4.0.0`; Svelte 5.14.3 or newer; Solid 1.x from 1.8 (Solid 2 is not supported); Vite 5 to 8 for
`@comvi/vite-plugin`. The declarations are checked with TypeScript 6.0.

**Public API:** the names each package exports from its root and the subpaths its README
documents, option names and values, and error codes (match `error.code`, not the message text).
Unions of codes are open: give an exhaustive `switch` a `default` branch. `/internal` subpaths and
anything the READMEs do not document are not public ([Compatibility](https://comvi.io/docs/i18n/compatibility)).

## Contributing

Bug reports, docs fixes and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains
the repository layout, the setup and what CI checks. Security reports: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Comvi
