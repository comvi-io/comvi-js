<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.svg">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.svg" width="640">
  </picture>
</p>

<h1 align="center">Comvi i18n</h1>

<p align="center">
  ICU messages and typed keys for <b>React</b>, <b>Next.js</b>, <b>Vue</b>, <b>Nuxt</b>, <b>Svelte</b>, <b>Solid</b> and plain JavaScript.<br>
  Components in every framework read translations with the same <code>useI18n()</code>.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue&label=npm" alt="npm version"></a>
  <a href="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml"><img src="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://bundlejs.com/?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D"><img src="https://img.shields.io/badge/min%2Bgzip-5.27%20KB-blue" alt="5.27 KB min+gzip"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="No dependencies">
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/quick-start">Quick start</a> · <a href="#install">Examples in StackBlitz</a> · <a href="https://comvi.io/_llms-txt/i18n-library-docs.txt">Docs for agents</a> · <a href="https://comvi.io">Comvi Platform</a>
</p>

Plurals, selects and `<tag>` markup work in every message, with nothing to enable, and plural forms
follow each language's rules. Types generated from your JSON catalogs turn a misspelt key or a
missing param into a compile error. `createI18n()` is synchronous: inline catalogs are ready on the
next line.

Catalogs are plain JSON, read as they are: no macros, no extraction step and no build plugin are needed to render a message (locale routing in Next.js has one, `withComvi()`). Type generation is optional and reads the same files, and a translator
or a translation tool can edit them directly.

```tsx title="src/main.tsx" check=group=index-1
import { createRoot } from "react-dom/client";
import { createI18n, I18nProvider, T, useI18n } from "@comvi/react";

const i18n = createI18n({
  locale: "en",
  messages: {
    en: {
      cart: "{count, plural, =0 {Your cart is empty} one {# item} other {# items}}",
      terms: "Read the <link>terms</link> before you pay.",
    },
    uk: {
      cart: "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}",
      terms: "Прочитайте <link>умови</link> перед оплатою.",
    },
  },
});

function Cart({ count }: { count: number }) {
  const { t, setLocale } = useI18n();
  return (
    <main>
      <p>{t("cart", { count })}</p>
      <T i18nKey="terms" link={(text) => <a href="/terms">{text}</a>} />
      <button onClick={() => setLocale("uk")}>Українська</button>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <I18nProvider i18n={i18n}>
    <Cart count={3} />
  </I18nProvider>,
);
```

This renders "3 items", and "3 товари" after the click: Ukrainian has four plural forms, and its
plural rules pick one for each number. Components read translations with `useI18n()` in React,
Next.js, Vue, Nuxt, Svelte and Solid; without a framework it is `i18n.t()`. The [examples in StackBlitz](#install) are one feature gallery in six frameworks and plain JavaScript, and the pages the end-to-end suite runs.

## Typed keys

A declaration generated from your JSON catalogs types the keys and params of `t()`. For
`{ "greeting": "Hello, {name}!" }` it contains:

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

With it in the TypeScript project, a key that is not in the catalog does not compile, and neither
does `t("greeting")` without the `name` param:

```tsx title="src/Greeting.tsx" check=group=index-typed check=expect-error=TS2345
import { useI18n } from "@comvi/react";

export function Greeting() {
  const { t } = useI18n();
  return <h1>{t("greting", { name: "Alice" })}</h1>; // error: "greting" is not a key
}
```

The declaration is written at dev and build time by `comviTypes({ from: "./src/locales", sourceLocale: "en" })` from `@comvi/vite-plugin`, by the same `types` option of `withComvi()` in Next.js and `comvi.types` in Nuxt (Nuxt `^3.21.11` or `^4.6.0`), or once by `comvi typegen --from ./src/locales --source-locale en`
([Type safety](https://comvi.io/docs/i18n/type-safety)).

## What it does

- **Plurals that follow the language.** ICU `plural` (with `=N`, `offset:` and `#`), `selectordinal`
  and `select`, one inside another, in every message. English gets `one` and `other`; Ukrainian
  gets `one`, `few`, `many` and `other`.
- **Rich text without HTML strings.** `<link>terms</link>` in a message renders through a function
  or a component you pass to `<T>`. A `{param}` is always inserted as text.
- **Typed keys and params.** Types generated from plain JSON catalogs make a misspelt key, a
  missing param or an unknown namespace a compile error.
- **Small.** `createI18n()` with `t()`, a param and a plural, ICU included: 5.27 KB min+gzip. With
  React's provider and hook: 5.98 KB. With Vue: 6.11 KB. The framework is not counted.
  `@comvi/core` has no dependencies, and CDN loading, detection and formatting are separate
  imports: a bundler leaves out the ones an app does not import.
- **Catalogs from anywhere.** Inline `messages`, a `loader` with dynamic `import()`, or `cdn(base)` for `<base>/<locale>.json` on any server or CDN, with `cdn(base, { fallback })` for a bundled copy when the request fails. In the browser, `useI18n("account")` loads a namespace where it is used.
- **Server rendering without a second load.** `handover(i18n)` returns the catalogs the server instance holds, and the browser's instance starts from them. `@comvi/next` and `@comvi/nuxt` do
  this themselves and keep each request's translations apart.
- **One API in six frameworks.** Create the instance, hand it to the framework, call `useI18n()`; the Nuxt module creates it for you.
  Each binding is the one package its app installs: it brings `@comvi/core` with it.

Also: a missing key falls back to the locale's parent (`de` for `de-AT`) and then to
`fallbackLocale`; problems reach `onError` with a code such as `missing_key` or `load_failed`;
`useFormat()` formats numbers, currency, dates, relative time and lists with the runtime's `Intl`;
in a browser app `detect({ locales })` picks the locale from the query, a cookie, storage or the browser's languages, and `persist()` remembers a switch.

## Install

```bash
npm install @comvi/react   # or @comvi/next, @comvi/vue, @comvi/nuxt, @comvi/svelte, @comvi/solid, @comvi/core
```

| Framework          | Package                            | Peer dependencies                                 | Guide                                         | Try it                                                                                   |
| ------------------ | ---------------------------------- | ------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| React              | [`@comvi/react`](packages/react)   | `react` `^18.0.0 \|\| ^19.0.0`                    | [React](https://comvi.io/docs/i18n/react)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/react)   |
| Next.js            | [`@comvi/next`](packages/next)     | `next` `^15.5.29 \|\| ^16.4.5`, `react` `^19.0.0` | [Next.js](https://comvi.io/docs/i18n/next)    | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/next)    |
| Vue                | [`@comvi/vue`](packages/vue)       | `vue` `^3.5.0`                                    | [Vue](https://comvi.io/docs/i18n/vue)         | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vue)     |
| Nuxt               | [`@comvi/nuxt`](packages/nuxt)     | `nuxt` `^3.12.3 \|\| ^4.0.0`                      | [Nuxt](https://comvi.io/docs/i18n/nuxt)       | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/nuxt)    |
| Svelte             | [`@comvi/svelte`](packages/svelte) | `svelte` `^5.14.3`                                | [Svelte](https://comvi.io/docs/i18n/svelte)   | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte)  |
| Solid              | [`@comvi/solid`](packages/solid)   | `solid-js` `^1.8.0`                               | [Solid](https://comvi.io/docs/i18n/solid)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/solid)   |
| Vanilla JavaScript | [`@comvi/core`](packages/core)     | none                                              | [Vanilla](https://comvi.io/docs/i18n/vanilla) | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla) |

The seven examples are the same feature gallery, in four languages, one of them right-to-left, and they are the pages the end-to-end suite runs ([examples](examples/README.md)). The packages are ES
modules (`@comvi/next/plugin` also has a CommonJS build) and need Node 22 or later. Every
`@comvi/*` package is released together: keep them on one version.

## Next.js and Nuxt

`@comvi/next` works with the App Router. A page or layout awaits
`getI18n.bindServerHooks({ locale })`, and `useI18n()` and `<T>` then read the bound catalogs in its Server Components; Client Components read from `<I18nProvider>`. `@comvi/nuxt` is a module: `useI18n()`, `<T>` and `useFormat()`
are auto-imported, and `useTranslation(event)` gives a Nitro route its `t`.

Both route by locale: a prefix in the URL (`/uk/about`) in one of four modes, translated pathnames
(`/de/ueber-uns`), a domain per locale, detection from the locale cookie and `Accept-Language`, and canonical and hreflang links: `getAlternates()` for a page's metadata in Next.js, `useLocaleHead()` with your site's origin in Nuxt. The
[Next.js](packages/next/README.md) and [Nuxt](packages/nuxt/README.md) READMEs have the setup.

## Tooling

| Package                                      | What it does                                                                     | Docs                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@comvi/vite-plugin`](packages/vite-plugin) | Generate the typed-keys declaration from local JSON at dev and build time        | [Vite plugin](https://comvi.io/docs/i18n/plugins/vite-plugin)             |
| [`@comvi/cli`](packages/cli)                 | Generate types and check catalogs from the terminal; pull and push translations  | [Comvi CLI](https://comvi.io/docs/cli)                                    |
| [`@comvi/editor`](packages/editor)           | Edit translations inside the running app (loaded by the Comvi browser extension) | [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor) |

## Limits

What the library does not do is on [Limitations](https://comvi.io/docs/i18n/limitations): for
example `{x, number}` in a message (format the value in code and pass it as a param). Handle
errors by `error.code`, not by the message text. Upgrading from 0.7: [MIGRATION.md](MIGRATION.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).
Security reports: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Comvi
