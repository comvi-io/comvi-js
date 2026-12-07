<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/vue</h1>

<p align="center">i18n for Vue 3 with type-checked translation keys, links inside translated sentences, and plurals for every language.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/vue"><img src="https://img.shields.io/npm/v/@comvi/vue?color=blue" alt="npm"></a>
  <a href="https://bundlejs.com/?q=@comvi/vue&amp;treeshake=%5B%7BcreateI18n,useI18n%7D%5D&amp;config=%7B%22esbuild%22%3A%7B%22external%22%3A%5B%22vue%22%5D%7D%7D"><img src="https://img.shields.io/badge/min%2Bgzip-6.11%20KB-blue" alt="6.11 KB min+gzip"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/vue">Vue guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/vue">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/vue">GitHub</a>
</p>

## Why use it

- **A typo in a translation key does not compile.** With the Vite plugin, TypeScript checks every
  key, and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  t("greting", { name: "Alice" })
  error TS2345: Argument of type '"greting"' is not assignable to parameter of type 'NotAKey | "greeting"'.
  ```

- **A sentence with a link stays one sentence.** The translator moves the link; the HTML stays
  in your template ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **Plurals come out right in every language.** You pass a number; the message and the
  language's own rules choose the wording: "3 items", "3 товари", "5 товарів"
  ([Plurals](#plurals)).
- **It is small.** 6.11 KB min+gzip for `app.use(i18n)`, `useI18n()` and `t()`, plurals
  included, Vue not counted.

It works on its own, from JSON files in your repository: no account and no service is needed.

## Install

```bash
npm install @comvi/vue # peer: vue ^3.5.0
```

## Quick start

In a Vue app (for example one made with `npm create vite@latest -- --template vue-ts`), replace
`src/main.ts` and `src/App.vue` with these two files:

```ts title="src/main.ts" check=group=vue-app
import { createApp } from "vue";
import { createI18n } from "@comvi/vue";
import App from "./App.vue";

const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});
createApp(App).use(i18n).mount("#app");
```

```vue title="src/App.vue" check=group=vue-app
<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t, locale, setLocale } = useI18n();
</script>

<template>
  <button @click="setLocale(locale === 'en' ? 'uk' : 'en')">
    {{ t("greeting", { name: "Alice" }) }}
  </button>
</template>
```

The button reads "Hello, Alice!". Click it and it reads "Привіт, Alice!": `setLocale()` changed
the language, and everything rendered with `t()` followed.

The next four sections build on this app, one step each. For a larger app with a router, see
[examples/vue](https://github.com/comvi-io/comvi-js/tree/main/examples/vue).

## Move the messages to JSON files

Translators and translation tools work with files, so give each language one. A file with the
messages of one language is called a _catalog_:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="src/locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

Import them in `src/main.ts` in place of the inline object. Nothing else changes:

```ts title="src/main.ts" check=group=vue-json
import { createApp } from "vue";
import { createI18n } from "@comvi/vue";
import App from "./App.vue";
import en from "./locales/en.json";
import uk from "./locales/uk.json";

const i18n = createI18n({ locale: "en", messages: { en, uk } });
createApp(App).use(i18n).mount("#app");
```

## Catch a wrong key before the app runs

The Vite plugin reads the catalogs and writes a type declaration for them:

```bash
npm install -D @comvi/vite-plugin
```

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [vue(), comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

For the catalogs above it writes `src/types/i18n.d.ts`:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=vue-typed
import '@comvi/vue';

declare module '@comvi/vue' {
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

```vue title="src/Greeting.vue" check=group=vue-typed check=expect-error
<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t } = useI18n();
</script>

<template>
  <!-- A typo on purpose: "greting". The catalog has "greeting". -->
  <h1>{{ t("greting", { name: "Alice" }) }}</h1>
</template>
```

Your editor underlines it, and `vue-tsc` reports:

```text
src/Greeting.vue(8,12): error TS2345: Argument of type '"greting"' is not assignable to parameter of type 'NotAKey | "greeting"'.
```

Correct the key and the error is gone. A call that leaves out `name` does not compile either.
Setup details are in [Type-check translation keys](https://comvi.io/docs/i18n/type-safety).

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

The `<T>` component renders such a message. `components` maps a tag to an element, and a slot
with the tag's name renders it yourself:

```vue title="src/Terms.vue" check=group=vue-app
<script setup lang="ts">
import { T } from "@comvi/vue";
</script>

<template>
  <T i18n-key="terms" :components="{ b: 'strong' }">
    <template #link="{ children }">
      <a href="/terms">{{ children }}</a>
    </template>
  </T>
</template>
```

It renders:

```html
Read the <a href="/terms">terms</a> <strong>in full</strong>.
```

A translator can move the link to another place in the sentence. The HTML stays in your template.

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

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the number. English has two forms, Ukrainian four. In a template, `{{ t("cart", { count }) }}` renders, for
each count:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

The library picks the form by the rules of the language, so your code passes only the number.
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization) has `select`, ordinals and exact
values such as `=0`.

## When the app grows

The guides on the docs site continue from here, each with its code:

| You want to                                                       | You use                                                    | Guide                                                                          |
| ----------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Start in the visitor's language and remember a switch             | the `detect()` and `persist()` plugins of `createI18n()`   | [Switch the locale](https://comvi.io/docs/i18n/language-switching)             |
| Download a locale's catalog only when a visitor needs it          | a `loader` function in place of `messages`                 | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Load a part of the messages only on the pages that use it         | a namespace: `useI18n("account")`                          | [Split translations into namespaces](https://comvi.io/docs/i18n/namespaces)    |
| Show a placeholder while a catalog loads, and retry a failed load | `isLoading`, `isReady` and `i18n.load()`                   | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Show the English message when a translation is missing            | the `fallbackLocale` option                                | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Format numbers, money and dates for the language on screen        | `useFormat()` from `@comvi/vue/format`                     | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)    |
| Render on the server                                              | `createSSRApp` and `handover()`                            | [Render on the server](https://comvi.io/docs/i18n/ssr)                         |
| Use Nuxt                                                          | [`@comvi/nuxt`](https://www.npmjs.com/package/@comvi/nuxt) | [Nuxt](https://comvi.io/docs/i18n/nuxt)                                        |

The [Vue guide](https://comvi.io/docs/i18n/vue) starts where this page ends.

## Read next

- The [API reference](https://comvi.io/docs/i18n/api/vue) of `createI18n()` and `useI18n()`.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
