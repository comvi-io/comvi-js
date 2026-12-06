<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.svg">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.svg" width="860">
  </picture>
</p>

<h1 align="center">Comvi i18n</h1>

<p align="center">
  A small, framework-agnostic i18n library with bindings for <b>React</b>, <b>Next.js</b>, <b>Vue</b>, <b>Nuxt</b>, <b>Svelte</b> and <b>Solid</b>,<br/>
  and a platform that serves translations over a CDN.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue&label=npm" alt="npm version"></a>
  <a href="https://bundlejs.com/?q=@comvi/react&amp;treeshake=%5B%7BcreateI18n%2CI18nProvider%2CuseI18n%7D%5D&amp;config=%7B%22esbuild%22%3A%7B%22external%22%3A%5B%22react%22%2C%22react-dom%22%2C%22react/jsx-runtime%22%5D%7D%7D"><img src="https://deno.bundlejs.com/badge?q=@comvi/react&amp;treeshake=%5B%7BcreateI18n%2CI18nProvider%2CuseI18n%7D%5D&amp;config=%7B%22esbuild%22%3A%7B%22external%22%3A%5B%22react%22%2C%22react-dom%22%2C%22react/jsx-runtime%22%5D%7D%7D" alt="Bundle size"></a>
  <a href="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml"><img src="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <b><a href="https://comvi.io/docs/i18n">Documentation</a></b>
  &nbsp;·&nbsp;
  <b><a href="https://comvi.io/docs/i18n/quick-start">Quick start</a></b>
  &nbsp;·&nbsp;
  <b><a href="examples/README.md">Live examples</a></b>
  &nbsp;·&nbsp;
  <b><a href="https://comvi.io">Comvi Platform</a></b>
</p>

---

Comvi i18n renders translated text from a catalog in your source or one it loads on demand.
Install the package for your framework, create one i18n instance and call `t()` in components.
`@comvi/next` and `@comvi/nuxt` also route by locale: a locale prefix in the URL (`/de/about`), translated pathnames (`/de/ueber-uns`), detection
from the cookie and `Accept-Language`, a domain per locale, and canonical and hreflang links; each
package's README shows how. Coming from 0.7: [MIGRATION.md](MIGRATION.md).

## Install

Pick the line for your framework: a framework app installs that one package, and `@comvi/core`
comes with it. Vanilla JavaScript installs `@comvi/core` and imports its subpaths.

Where a framework app imports from:

- **React, Vue, Svelte, Solid:** the package root (`createI18n`, `cdn`, `detect`, `persist`,
  `devtools`, the formatters); the formatter hook `useFormat` is at `/format`
  (`@comvi/react/format`).
- **Next.js:** `@comvi/next`, `useFormat` included; the middleware from `@comvi/next/middleware`
  (`/proxy` on Next 16), the config plugin from `@comvi/next/plugin`.
- **Nuxt:** the module `@comvi/nuxt` goes into `modules` of `nuxt.config`; the options file
  `comvi.i18n.ts` imports `cdn`, `devtools` and the formatters from `@comvi/nuxt/i18n`.

```bash
npm install @comvi/react
npm install @comvi/next
npm install @comvi/vue
npm install @comvi/nuxt
npm install @comvi/svelte
npm install @comvi/solid
npm install @comvi/core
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

The packages are ESM-only (`@comvi/next/plugin` also has a CommonJS build for `next.config.js`) and released together, so install the same version of every
`@comvi/*` package. With two copies of `@comvi/core` in one app nothing fails at import: an error
that names both versions is thrown when an instance created by one copy reaches code of the other
(a binding, or `@comvi/core/format`). Every package needs Node 22 or newer. An example that does not open in StackBlitz
runs locally: [examples](examples/README.md).

## Quick start

Create the i18n instance and hand it to React, in `src/main.tsx`:

```tsx title="src/main.tsx" check=group=index-1
import { createRoot } from "react-dom/client";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";

const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  messages: {
    en: { greeting: "Hello, {name}!" },
    uk: { greeting: "Привіт, {name}!" },
  },
});

function App() {
  const { t } = useI18n();
  return <h1>{t("greeting", { name: "Alice" })}</h1>;
}

createRoot(document.getElementById("root")!).render(
  <I18nProvider i18n={i18n}>
    <App />
  </I18nProvider>,
);
```

`<I18nProvider>` hands the i18n instance to the tree, and `useI18n()` gives your components
`t()`, the current locale and `setLocale()`. Every binding has the same shape: create the
instance, hand it to the framework, call `useI18n()` in components. The other frameworks are on
[Quick start](https://comvi.io/docs/i18n/quick-start).

### How it works

`createI18n()` returns the i18n instance, ready on the next line: it holds the catalogs, the
current locale and `t()`. A binding hands the instance to your framework and re-renders what reads
it when the locale or a catalog changes. ICU `plural`, `select` and `selectordinal` and `<tag>`
markup are part of every message, with nothing to turn on. Everything else is an option of
`createI18n()` that you import from your framework's package (vanilla: a subpath of `@comvi/core`):
a `loader` for catalogs that arrive later, and `plugins` for locale detection and the in-context
editor. What you never import never enters your bundle. What the library does not do is listed on
[Limitations](https://comvi.io/docs/i18n/limitations).

## Load catalogs

A catalog that arrives later comes from the instance's `loader`, in `src/main.tsx`:

```tsx title="src/main.tsx" check=group=load-catalogs-react-1
import { createRoot } from "react-dom/client";
import { createI18n, I18nProvider, useI18n } from "@comvi/react";

const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: (locale, ns) =>
    (ns === "default"
      ? import(`./locales/${locale}.json`)
      : import(`./locales/${ns}/${locale}.json`)
    ).then((module) => module.default),
});

function App() {
  const { t } = useI18n();
  return <h1>{t("greeting", { name: "Alice" })}</h1>;
}

createRoot(document.getElementById("root")!).render(
  <I18nProvider i18n={i18n} loading={<div className="spinner" />}>
    <App />
  </I18nProvider>,
);
```

The loader receives a locale and a namespace and returns that catalog when the instance needs it,
and `loading` is what the provider renders until a catalog is usable or the initial loads have all
failed. For JSON files on a server or a CDN, `cdn(url)` from your framework's package (vanilla:
`@comvi/core/cdn`) fetches `<url>/<locale>.json` and `<url>/<ns>/<locale>.json`
([Load translations on demand](https://comvi.io/docs/i18n/loading-translations)). A server that
renders per request passes one `createCatalogStore()` to every instance's loader
(`cdn(url, { store })`), so requests share the fetched catalogs. The Comvi platform serves its
catalogs in this layout ([Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi)).

Do not add `messages` for a catalog the loader should load. An inline catalog switches off
loading for its pair of locale and namespace: with `messages: { en }` beside this loader, `en`
is never loaded for the `default` namespace, while the other namespaces of `en` and every other
locale still are. To bundle a catalog for when the CDN does not answer, pass
`cdn(url, { fallback: { en: () => catalog } })`. It is a bundled copy, not a base the CDN lays over:
while the CDN answers, a key that only the copy has renders as a key
([`messages` and `loader`](https://comvi.io/docs/i18n/limitations#messages-and-loader)).

## Subpaths and tooling

| Package                                      | What it does                                                                     | Docs                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@comvi/core/cdn`](packages/core)           | Load JSON catalogs from any URL, with a bundled copy                             | [Load translations](https://comvi.io/docs/i18n/loading-translations)      |
| [`@comvi/core/plugins`](packages/core)       | Detect the locale from query, cookie, storage, browser, and remember a switch    | [Plugins API](https://comvi.io/docs/i18n/api/core-plugins)                |
| [`@comvi/core/format`](packages/core)        | Format numbers, currency, dates, lists and relative time for the locale          | [Formatting](https://comvi.io/docs/i18n/formatting)                       |
| [`@comvi/editor`](packages/editor)           | Edit translations inside the running app (loaded by the Comvi browser extension) | [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor) |
| [`@comvi/vite-plugin`](packages/vite-plugin) | Generate the `Catalogs` types from local JSON at dev/build                       | [Vite plugin](https://comvi.io/docs/i18n/plugins/vite-plugin)             |
| [`@comvi/cli`](packages/cli)                 | Pull, push, check and generate types from the terminal                           | [Comvi CLI](https://comvi.io/docs/cli)                                    |

## Public API

- **Public:** the names each package exports from its root and from the subpaths its README
  documents, with their types; option names and the values they accept; error codes
  (`error.code`, the codes the routing errors carry, the CLI's exit codes); the cookie name
  `comvi_locale`, the query parameter, and the headers the READMEs document.
- **Open unions:** a union of codes or values (`I18nErrorCode`, routing error codes, detection
  sources, `localePrefix` modes, redirect statuses) is open: give an exhaustive
  `switch` over one a `default` branch.
- **Not public:** the text of an error or warning (match the code, not the sentence); the
  `/internal` subpaths, which an app never imports; the browser extension's protocol
  (`window.__COMVI__` and the types of `@comvi/core/devtools` other than `devtools()`); anything
  the READMEs do not document.
- **Supported versions:** Node 22 or newer; React 18 and 19 (`@comvi/next`: Next.js
  `^15.5.29 || ^16.4.5` with React 19.0 or newer, App Router); Vue 3.5 or newer; Nuxt
  `^3.12.3 || ^4.0.0`; Svelte 5.14.3 or newer; Solid 1.x from 1.8 (Solid 2 is not supported); Vite 5 to 8 for
  `@comvi/vite-plugin`. The declarations are checked with TypeScript 6.0.

Security reports: [SECURITY.md](SECURITY.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains
the repository layout, the setup and what CI checks.

## License

[MIT](LICENSE) © Comvi
