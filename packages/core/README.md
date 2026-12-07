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

## Why use it

- **Plurals come out right in every language.** You pass a number; the message and the
  language's own rules choose the wording: "3 items", "3 товари", "5 товарів"
  ([Plurals](#plurals)).
- **A typo in a translation key does not compile.** With the Vite plugin, TypeScript checks every
  key, and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)).
- **A sentence with a link stays one sentence.** The translator moves the link; the elements are
  built by your code ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **It is small.** 5.27 KB min+gzip for `createI18n()` and `t()`, plurals included, with no
  dependencies.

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

The next four sections build on this app, one step each. For a larger app, see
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

For the catalogs above it writes `src/types/i18n.d.ts`:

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

Your editor underlines it, and `tsc` reports:

```text
src/greeting.ts(4,32): error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

Correct the key and the error is gone. A call that leaves out `name` does not compile either.
Setup details are in [Type-check translation keys](https://comvi.io/docs/i18n/type-safety).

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

The library picks the form by the rules of the language, so your code passes only the number.
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization) has `select`, ordinals and exact
values such as `=0`.

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark its parts with tags. Add one more message to each catalog:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "cart": "{count, plural, one {# item} other {# items}}",
  "terms": "Read the <link>terms</link> <b>in full</b>."
}
```

```json title="src/locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>."
}
```

Pass `t()` a function for each tag. It receives the tag's content and returns the element to put
in its place; `t()` then returns the sentence as a list of parts:

```ts title="src/terms.ts" check=group=core-app
import { i18n } from "./i18n";

// Elements stay elements; every other part of the message becomes text.
const nodes = (parts: readonly unknown[]) =>
  parts.map((part) => (part instanceof Node ? part : String(part)));

export function renderTerms(target: HTMLElement) {
  const terms = i18n.t("terms", {
    link: (parts) => {
      const a = document.createElement("a");
      a.href = "/terms";
      a.append(...nodes(parts));
      return a;
    },
    b: (parts) => {
      const strong = document.createElement("strong");
      strong.append(...nodes(parts));
      return strong;
    },
  });
  target.replaceChildren(...nodes(typeof terms === "string" ? [terms] : terms));
}
```

Call `renderTerms(element)` from `render()`, and the element holds:

```html
Read the <a href="/terms">terms</a> <strong>in full</strong>.
```

A translator can move the link to another place in the sentence. The elements stay in your code.

## When the app grows

The guides on the docs site continue from here, each with its code:

| You want to                                                | You use                                                                        | Guide                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Start in the visitor's language and remember a switch      | the `detect()` and `persist()` plugins of `createI18n()`                       | [Switch the locale](https://comvi.io/docs/i18n/language-switching)             |
| Download a locale's catalog only when a visitor needs it   | a `loader` function in place of `messages`                                     | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Load a part of the messages only on the pages that use it  | a namespace: `i18n.load("account")` and `i18n.ns("account")`                   | [Split translations into namespaces](https://comvi.io/docs/i18n/namespaces)    |
| Wait for the first catalogs, and retry a failed load       | `i18n.ready` and `i18n.load()`                                                 | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Show the English message when a translation is missing     | the `fallbackLocale` option                                                    | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Format numbers, money and dates for the language on screen | `formatNumber()`, `formatCurrency()`, `formatDate()` from `@comvi/core/format` | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)    |
| Render on the server                                       | `handover()` from `@comvi/core/ssr`                                            | [Render on the server](https://comvi.io/docs/i18n/ssr)                         |

The [Vanilla guide](https://comvi.io/docs/i18n/vanilla) starts where this page ends.

## Read next

- The [API reference](https://comvi.io/docs/i18n/api/core) of `createI18n()` and the i18n instance.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
