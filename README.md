<p align="center">
  <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.svg#gh-light-mode-only" width="640">
  <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.svg#gh-dark-mode-only" width="640">
</p>

<h1 align="center">Comvi i18n</h1>

<p align="center">
  i18n for <b>React</b>, <b>Next.js</b>, <b>Vue</b>, <b>Nuxt</b>, <b>Svelte</b>, <b>Solid</b> and plain JavaScript,<br>
  with type-checked translation keys and plurals for every language.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue&label=npm" alt="npm version"></a>
  <a href="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml"><img src="https://github.com/comvi-io/comvi-js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://bundlejs.com/?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D"><img src="https://deno.bundlejs.com/badge?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D" alt="Bundle size on bundlejs"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="No dependencies">
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/quick-start">Quick start</a> · <a href="examples/README.md">Examples</a> · <a href="https://comvi.io/_llms-txt/i18n-library-docs.txt">Docs for agents</a> · <a href="https://comvi.io">Comvi Platform</a>
</p>

A typo in a translation key does not compile: TypeScript checks every key, and every value a
message needs, against your JSON files. A sentence with a link stays one sentence for the
translator. Plurals follow each language's own rules. Components read translations with the same
`useI18n()` in every framework.

Translations are plain JSON files in your repository: no macros, no extraction step, no account
and no service.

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

This renders "3 items". The button switches to Ukrainian and the text becomes "3 товари":
Ukrainian has four plural forms, and its plural rules pick one for each number.

The messages are inline here to keep the example in one file. In an app they are JSON files, one
for each language, that you import into `messages`. Each framework in the [table below](#install)
has an example that opens in StackBlitz.

## Typed keys

The types come from the JSON files. In a Vite app, with the messages in `src/locales/en.json`
and `src/locales/uk.json`, install `@comvi/vite-plugin` and add
`comviTypes({ from: "./src/locales", sourceLocale: "en" })` to the `plugins` in `vite.config.ts`.
`vite dev` and `vite build` then write `src/types/i18n.d.ts`. When `en.json` is
`{ "greeting": "Hello, {name}!" }`, the file contains:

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

Now a key that is not in the catalog is a type error. Here the key is misspelt on purpose,
`greting` for `greeting`:

```tsx title="src/Greeting.tsx" check=group=index-typed check=expect-error=TS2345
import { useI18n } from "@comvi/react";

export function Greeting() {
  const { t } = useI18n();
  // A typo on purpose: "greting". The catalog has "greeting".
  return <h1>{t("greting", { name: "Alice" })}</h1>;
}
```

Your editor underlines it, and `npx tsc -b` reports it until you correct the key:

```text
src/Greeting.tsx:6:17 - error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

A call that leaves out `name` is an error too. In Next.js the `types` option of `withComvi()`
writes the same file, in Nuxt `comvi.types`, and anywhere else
`comvi typegen --from ./src/locales --source-locale en`
([Type safety](https://comvi.io/docs/i18n/type-safety)).

## What it does

- **Plurals follow each language's rules.** One message holds the forms a language has: two in
  English, four in Ukrainian. Exact values such as `=0`, ordinals and choices by value (`select`)
  are written the same way.
- **A link or bold text stays inside the sentence.** `<link>terms</link>` in a message renders
  through a component or a function you pass to `<T>`. A `{param}` is always inserted as text,
  never as HTML.
- **Small:** 5.6 kB min+gzip for the core with plurals, 6.4 kB with React's provider and hook,
  6.5 kB with Vue; the framework is not counted, and `@comvi/core` has no dependencies.
- **Translations from files, your server or a CDN.** Import the JSON files, or load a language
  only when a visitor needs it.
- **The server and the browser render the same text**, and the browser does not download again
  what the server already used.

### When the app grows

| You want to                                                                   | You use                        | Guide                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------- |
| Start in the visitor's language and remember a switch                         | `detect()` and `persist()`     | [Switch the locale](https://comvi.io/docs/i18n/language-switching)          |
| Show another language's text when a translation is missing, and hear about it | `fallbackLocale` and `onError` | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling) |
| Format numbers, money and dates for the language on screen                    | `useFormat()`                  | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting) |

## Install

```bash
npm install @comvi/react   # or @comvi/next, @comvi/vue, @comvi/nuxt, @comvi/svelte, @comvi/solid, @comvi/core
```

| Framework          | Package                                                        | Peer dependencies                                 | Guide                                         | Try it                                                                                                                                              |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| React              | [`@comvi/react`](https://www.npmjs.com/package/@comvi/react)   | `react` `^18.0.0 \|\| ^19.0.0`                    | [React](https://comvi.io/docs/i18n/react)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/react)                                                              |
| Next.js            | [`@comvi/next`](https://www.npmjs.com/package/@comvi/next)     | `next` `^15.5.29 \|\| ^16.4.5`, `react` `^19.0.0` | [Next.js](https://comvi.io/docs/i18n/next)    | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/next) (may not start there; [run it locally](examples#run-locally)) |
| Vue                | [`@comvi/vue`](https://www.npmjs.com/package/@comvi/vue)       | `vue` `^3.5.0`                                    | [Vue](https://comvi.io/docs/i18n/vue)         | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vue)                                                                |
| Nuxt               | [`@comvi/nuxt`](https://www.npmjs.com/package/@comvi/nuxt)     | `nuxt` `^3.12.3 \|\| ^4.0.0`                      | [Nuxt](https://comvi.io/docs/i18n/nuxt)       | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/nuxt)                                                               |
| Svelte             | [`@comvi/svelte`](https://www.npmjs.com/package/@comvi/svelte) | `svelte` `^5.14.3`                                | [Svelte](https://comvi.io/docs/i18n/svelte)   | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte)                                                             |
| Solid              | [`@comvi/solid`](https://www.npmjs.com/package/@comvi/solid)   | `solid-js` `^1.8.0` (Solid 1, not Solid 2)        | [Solid](https://comvi.io/docs/i18n/solid)     | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/solid)                                                              |
| Vanilla JavaScript | [`@comvi/core`](https://www.npmjs.com/package/@comvi/core)     | none                                              | [Vanilla](https://comvi.io/docs/i18n/vanilla) | [StackBlitz](https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla)                                                            |

Each example is the same feature gallery in four languages, one of them right-to-left
([examples](examples/README.md)). The packages are ES modules (`@comvi/next/plugin` also ships CommonJS for `next.config.js`) and need Node 22 or later.

## Next.js and Nuxt

`@comvi/next` (App Router) and `@comvi/nuxt` (a Nuxt module) render with the same `useI18n()` and
`<T>` on the server as in the browser, and put the locale in the URL: `/uk/about`, or a translated
path such as `/de/ueber-uns`. The [Next.js](packages/next/README.md) and
[Nuxt](packages/nuxt/README.md) READMEs have the setup.

## Tooling

| Package                                                                      | What it does                                                                     | Docs                                                                      |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@comvi/vite-plugin`](https://www.npmjs.com/package/@comvi/vite-plugin)     | Generate the typed-keys declaration from local JSON at dev and build time        | [Vite plugin](https://comvi.io/docs/i18n/plugins/vite-plugin)             |
| [`@comvi/eslint-plugin`](https://www.npmjs.com/package/@comvi/eslint-plugin) | Find text that is not translated and misspelt tag names in `<T>` while you write | [README](packages/eslint-plugin/README.md)                                |
| [`@comvi/cli`](https://www.npmjs.com/package/@comvi/cli)                     | Generate types and check catalogs from the terminal; pull and push translations  | [Comvi CLI](https://comvi.io/docs/cli)                                    |
| [`@comvi/editor`](https://www.npmjs.com/package/@comvi/editor)               | Edit translations inside the running app (loaded by the Comvi browser extension) | [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor) |

## Limits

What the library does not do is on [Limitations](https://comvi.io/docs/i18n/limitations): for
example `{x, number}` in a message (format the value in code and pass it as a param). Upgrading from 0.7: [MIGRATION.md](MIGRATION.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome: [CONTRIBUTING.md](CONTRIBUTING.md).
Security reports: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Comvi
