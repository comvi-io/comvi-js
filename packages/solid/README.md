<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/solid</h1>

<p align="center">i18n for Solid with type-checked translation keys, links inside translated sentences, and plurals for every language.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/solid"><img src="https://img.shields.io/npm/v/@comvi/solid?color=blue" alt="npm"></a>
  <a href="https://comvi.io/docs/i18n/bundle-size"><img src="https://img.shields.io/badge/min%2Bgzip-6.4%20kB-blue" alt="6.4 kB min+gzip"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/solid">Solid guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/solid">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/solid">GitHub</a>
</p>

## Why use it

- **A typo in a translation key does not compile.** With the Vite plugin, TypeScript checks every
  key, and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  t("greting", { name: "Alice" })
  error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
  ```

- **A sentence with a link stays one sentence** in the catalog, so the translator can move the link while the `<a>` stays in your component ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **Plurals follow each language's rules.** You pass the number: "3 items", "3 товари", "5 товарів" ([Plurals](#plurals)).
- **Small:** 6.4 kB min+gzip, Solid not counted.

It works on its own, from JSON files in your repository: no account and no service is needed.

## Install

```bash
npm install @comvi/solid # peer: solid-js ^1.8.0
```

It works with Solid 1, from 1.8, and not with Solid 2. In an app on `solid-js` 2, npm stops with
`ERESOLVE`; do not pass `--force` or `--legacy-peer-deps`, because the app then fails to build
(`"./web" is not exported` from `solid-js`). To move an app from Solid 2 to Solid 1, follow
[Solid: Install](https://comvi.io/docs/i18n/solid#install).

## Quick start

Today's Vite template installs Solid 2, so start from the last Vite template on Solid 1:

```bash
npm create vite@9.3 my-app -- --template solid-ts
```

Then replace `src/index.tsx` and `src/App.tsx` with these two files:

```tsx title="src/index.tsx" check=group=solid-app
import { render } from "solid-js/web";
import { createI18n, I18nProvider } from "@comvi/solid";
import App from "./App";

const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});
render(
  () => (
    <I18nProvider i18n={i18n}>
      <App />
    </I18nProvider>
  ),
  document.getElementById("root")!,
);
```

```tsx title="src/App.tsx" check=group=solid-app
import { useI18n } from "@comvi/solid";

export default function App() {
  const { t, locale, setLocale } = useI18n();
  return (
    <button onClick={() => setLocale(locale() === "en" ? "uk" : "en")}>
      {t("greeting", { name: "Alice" })}
    </button>
  );
}
```

The button reads "Hello, Alice!". Click it and it reads "Привіт, Alice!": `setLocale()` changed
the language, and everything rendered with `t()` followed.

`locale` is a Solid accessor: call it, `locale()`.

A larger app, with a router, is in
[examples/solid](https://github.com/comvi-io/comvi-js/tree/main/examples/solid).

## Move the messages to JSON files

Translators and translation tools work with files, so give each language one. A file with the
messages of one language is called a _catalog_:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="src/locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

Import them in `src/index.tsx` in place of the inline object. Nothing else changes:

```tsx title="src/index.tsx" check=group=solid-json
import { render } from "solid-js/web";
import { createI18n, I18nProvider } from "@comvi/solid";
import App from "./App";
import en from "./locales/en.json";
import uk from "./locales/uk.json";

const i18n = createI18n({ locale: "en", messages: { en, uk } });
render(
  () => (
    <I18nProvider i18n={i18n}>
      <App />
    </I18nProvider>
  ),
  document.getElementById("root")!,
);
```

## Catch a wrong key before the app runs

The Vite plugin reads the catalogs and writes a type declaration for them:

```bash
npm install -D @comvi/vite-plugin
```

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [solid(), comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

`vite dev` and `vite build` now write `src/types/i18n.d.ts`. For the catalogs above it contains:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=solid-typed
import '@comvi/solid';

declare module '@comvi/solid' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

`vite dev` and `vite build` write the file, but `tsc -b` in a `build` script that runs before `vite build` finds no file on a fresh checkout, and then `t()` accepts any key. Commit the generated file, or install `@comvi/cli` (`npm install -D @comvi/cli`) and run `npx comvi typegen --from ./src/locales --source-locale en` (in an npm script write it without `npx`) before the type check, with the same `from`, `sourceLocale` and `out` as the plugin so both write the same file ([Type safety](https://comvi.io/docs/i18n/type-safety)).

Now a key that is not in the catalog is a type error. Here the key is misspelt on purpose,
`greting` for `greeting`:

```tsx title="src/Greeting.tsx" check=group=solid-typed check=expect-error=TS2345
import { useI18n } from "@comvi/solid";

export function Greeting() {
  const { t } = useI18n();
  // A typo on purpose: "greting". The catalog has "greeting".
  return <h1>{t("greting", { name: "Alice" })}</h1>;
}
```

Your editor underlines it, and `npx tsc -b` reports it until you correct
the key:

```text
src/Greeting.tsx:6:17 - error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

A call that leaves out `name` is an error too. Without Vite,
[`@comvi/cli`](https://www.npmjs.com/package/@comvi/cli) writes the same file from the same
catalogs:

```bash
npm install -D @comvi/cli
npx comvi typegen --from ./src/locales --source-locale en
```

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark its parts with tags. Add a `terms` message to each
catalog, next to `greeting`:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "terms": "Read the <link>terms</link> <b>in full</b>."
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>."
}
```

The `<T>` component renders such a message. `components` maps a tag to an element. A prop
named after a tag is a function that renders that tag:

```tsx title="src/Terms.tsx" check=group=solid-app
import { T } from "@comvi/solid";

export function Terms() {
  return (
    <T
      i18nKey="terms"
      components={{ b: "strong" }}
      link={(children) => <a href="/terms">{children}</a>}
    />
  );
}
```

In `App.tsx`, import `{ Terms }` from `./Terms` and put `<Terms />` in the returned JSX. It renders:

```html
Read the <a href="/terms">terms</a> <strong>in full</strong>.
```

## Plurals

A message can choose its wording by a number. Add one more message, `cart`, to each catalog:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "terms": "Read the <link>terms</link> <b>in full</b>.",
  "cart": "{count, plural, one {# item} other {# items}}"
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>.",
  "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}"
}
```

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the number. English has two forms, Ukrainian four. In JSX, `{t("cart", { count })}` renders, for
each count:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

`select`, ordinals and exact values such as `=0` are in
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization).

## Load the translations from Comvi

To change a translation on the Comvi platform without rebuilding the app, load the catalogs
with `cdn()` in place of `messages`. Its URL is the **CDN endpoint** under **Settings → Content
Deploy** in your Comvi project; it appears once you enable Content Deploy and save.

```tsx title="src/index.tsx" check=group=solid-cdn
import { render } from "solid-js/web";
import { cdn, createI18n, I18nProvider } from "@comvi/solid";
import App from "./App";

const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: cdn("https://cdn.comvi.io/<project-token>"),
});
render(
  () => (
    <I18nProvider i18n={i18n} loading={<p>Loading…</p>}>
      <App />
    </I18nProvider>
  ),
  document.getElementById("root")!,
);
```

Pass `loading` to render something while the catalogs for the first render load; it covers that
render only, not a later `i18n.load(...)` such as a new namespace.

The endpoint is public, so the app needs no API key and no project ID.
`api("https://api.comvi.io", { key })` reads the project itself through the
platform API, with a key that has the **Read translations** scope; `cdn()` reads what Content
Deploy published, which may be only the statuses ticked there. The API is rate-limited and
slower than the CDN, so production reads from the CDN; keep
`api()` for scripts and development, and never put the key in a browser bundle. Step by step:
[Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi). Every option:
[`cdn()` and `api()`](https://comvi.io/docs/i18n/api/core-cdn).

## When the app grows

| You want to                                                   | You use                                  | Guide                                                                          |
| ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| Start in the visitor's language and remember their choice     | the `detect()` and `persist()` plugins   | [Switch the locale](https://comvi.io/docs/i18n/language-switching)             |
| Download a language's messages only when a visitor needs them | a `loader` function                      | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Show English text when a translation is missing               | the `fallbackLocale` option              | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Format numbers, money and dates for the language on screen    | `useFormat()` from `@comvi/solid/format` | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)    |
| Render on the server                                          | `renderToStringAsync` and `handover()`   | [Render on the server](https://comvi.io/docs/i18n/ssr)                         |
| Use SolidStart                                                | `handover()` in the server entry         | [SolidStart: server rendering](https://comvi.io/docs/i18n/guides/solidstart)   |

## Read next

[API reference](https://comvi.io/docs/i18n/api/solid) ·
[Limitations](https://comvi.io/docs/i18n/limitations) ·
[Coming from 0.7](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md)

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
