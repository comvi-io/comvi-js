<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/core</h1>

<p align="center">i18n for any JavaScript runtime with type-checked translation keys, plurals for every language, and formatting for the locale on screen.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/core"><img src="https://img.shields.io/npm/v/@comvi/core?color=blue" alt="npm"></a>
  <a href="https://bundlejs.com/?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D"><img src="https://deno.bundlejs.com/badge?q=@comvi/core&amp;treeshake=%5B%7BcreateI18n%7D%5D" alt="Bundle size on bundlejs"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="No dependencies">
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/vanilla">Vanilla guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vanilla">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/core">GitHub</a>
</p>

With a framework, install its package instead: `@comvi/react`, `@comvi/vue`, `@comvi/svelte`,
`@comvi/solid`, `@comvi/next` or `@comvi/nuxt`.

## Why use it

- **A typo in a translation key does not compile.** With the Vite plugin, TypeScript checks every
  key, and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  i18n.t("greting", { name: "Alice" })
  error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
  ```

- **Plurals follow each language's rules.** You pass the number: "3 items", "3 товари", "5 товарів" ([Plurals](#plurals)).
- **Prices and dates are formatted for the locale:** "$9.50" in English, "9,50 USD" in Ukrainian
  ([Numbers, money and dates](#numbers-money-and-dates)).
- **Small:** 5.4 kB min+gzip, no dependencies.

It works on its own, from JSON files in your repository: no account and no service is needed.

## Install

```bash
npm install @comvi/core
```

## Quick start

In an app without a framework (for example one made with
`npm create vite@latest -- --template vanilla-ts`), add `src/i18n.ts` and replace `src/main.ts`
with these two files:

```ts title="src/i18n.ts" check=group=core-app
import { createI18n } from "@comvi/core";

export const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});
```

```ts title="src/main.ts" check=group=core-app
import { i18n } from "./i18n";

const button = document.createElement("button");
button.onclick = () => i18n.setLocale(i18n.locale === "en" ? "uk" : "en");
document.querySelector("#app")!.append(button);

function render() {
  button.textContent = i18n.t("greeting", { name: "Alice" });
}
render();
i18n.on(render);
```

The button reads "Hello, Alice!". Click it and it reads "Привіт, Alice!": `setLocale()` changed
the language, and `i18n.on()` ran `render()` again.

A larger app is in
[examples/vanilla](https://github.com/comvi-io/comvi-js/tree/main/examples/vanilla).

## Move the messages to JSON files

Translators and translation tools work with files, so give each language one. A file with the
messages of one language is called a _catalog_:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="src/locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

Import them in `src/i18n.ts` in place of the inline object. Nothing else changes:

```ts title="src/i18n.ts" check=group=core-json
import { createI18n } from "@comvi/core";
import en from "./locales/en.json";
import uk from "./locales/uk.json";

export const i18n = createI18n({ locale: "en", messages: { en, uk } });
```

## Catch a wrong key before the app runs

The Vite plugin reads the catalogs and writes a type declaration for them:

```bash
npm install -D @comvi/vite-plugin
```

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

`vite dev` and `vite build` now write `src/types/i18n.d.ts`. For the catalogs above it contains:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=core-typed
import '@comvi/core';

declare module '@comvi/core' {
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

```ts title="src/greeting.ts" check=group=core-typed check=expect-error=TS2345
import { i18n } from "./i18n";

// A typo on purpose: "greting". The catalog has "greeting".
export const greeting = i18n.t("greting", { name: "Alice" });
```

Your editor underlines it, and `npx tsc` reports it until you correct
the key:

```text
src/greeting.ts:4:32 - error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

A call that leaves out `name` is an error too. Without Vite,
[`@comvi/cli`](https://www.npmjs.com/package/@comvi/cli) writes the same file from the same
catalogs:

```bash
npm install -D @comvi/cli
npx comvi typegen --from ./src/locales --source-locale en
```

## Plurals

A message can choose its wording by a number. Add a `cart` message to each catalog, next to `greeting`:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "cart": "{count, plural, one {# item} other {# items}}"
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}"
}
```

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the number. English has two forms, Ukrainian four. `i18n.t("cart", { count })` returns, for each count:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

`select`, ordinals and exact values such as `=0` are in
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization).

## Numbers, money and dates

The functions of `@comvi/core/format` take the i18n instance first and format for its locale. Add
`src/price.ts`, and import it in `src/main.ts` with `import "./price";`:

```ts title="src/price.ts" check=group=core-app
import { formatCurrency, formatDate } from "@comvi/core/format";
import { i18n } from "./i18n";

const price = document.createElement("p");
document.querySelector("#app")!.append(price);

function render() {
  const amount = formatCurrency(i18n, 9.5, "USD");
  const day = formatDate(i18n, new Date(2026, 11, 8), { month: "long", day: "numeric" });
  price.textContent = `${amount} · ${day}`;
}
render();
i18n.on(render);
```

The paragraph reads:

| Locale    | Text                |
| --------- | ------------------- |
| English   | $9.50 · December 8  |
| Ukrainian | 9,50 USD · 8 грудня |

Numbers, date ranges, relative time and lists are in
[Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting).

## Load the translations from Comvi

To change a translation on the Comvi platform without rebuilding the app, load the catalogs
with `cdn()` in place of `messages`. Its URL is the **CDN endpoint** under **Settings → Content
Deploy** in your Comvi project; it appears once you enable Content Deploy and save.

```ts title="src/i18n.ts" check=group=core-cdn
import { createI18n } from "@comvi/core";
import { cdn } from "@comvi/core/cdn";

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: cdn("https://cdn.comvi.io/<project-token>"),
});
```

Until the catalog has loaded, `t()` returns the key. `i18n.ready` settles once the loads of the
locale and of its parents (`pt` for `pt-BR`) have settled, loaded or failed.

The endpoint is public, so the app needs no API key and no project ID.
`api("https://api.comvi.io", { key })` from `@comvi/core/cdn` reads the project itself through the
platform API, with a key that has the **Read translations** scope; `cdn()` reads what Content
Deploy published, which may be only the statuses ticked there. The API is rate-limited and
slower than the CDN, so production reads from the CDN; keep
`api()` for scripts and development, and never put the key in a browser bundle. Step by step:
[Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi). Every option:
[`@comvi/core/cdn`](https://comvi.io/docs/i18n/api/core-cdn).

## When the app grows

| You want to                                                   | You use                                               | Guide                                                                          |
| ------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| Start in the visitor's language and remember their choice     | `detect()` and `persist()` from `@comvi/core/plugins` | [Switch the locale](https://comvi.io/docs/i18n/language-switching)             |
| Download a language's messages only when a visitor needs them | a `loader` function                                   | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Show English text when a translation is missing               | the `fallbackLocale` option                           | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Put a link or bold text inside a translated sentence          | tag handlers passed to `t()`                          | [Insert values and markup](https://comvi.io/docs/i18n/tag-interpolation)       |
| Render on the server                                          | `handover()` from `@comvi/core/ssr`                   | [Render on the server](https://comvi.io/docs/i18n/ssr)                         |

## Read next

[API reference](https://comvi.io/docs/i18n/api/core) ·
[Limitations](https://comvi.io/docs/i18n/limitations) ·
[Coming from 0.7](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md)

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
