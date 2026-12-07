<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/vue</h1>

<p align="center">ICU messages and typed keys in Vue 3: <code>app.use(i18n)</code>, <code>useI18n()</code>, <code>$t</code> and <code>&lt;T&gt;</code>. 6.11 KB min+gzip with ICU, Vue not counted.</p>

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

## What it does

- **Plurals that follow the language.** ICU `plural`, `selectordinal` and `select` in every
  message ([Plurals and selects](#plurals-and-selects)).
- **Rich text without HTML strings.** `<link>terms</link>` in a message renders through `<T>`
  ([Markup in a translation](#markup-in-a-translation)).
- **Typed keys and params.** With the [generated declaration](#typed-keys) in your TypeScript
  project, an unknown key or a missing param is a type error.
- **Catalogs from anywhere.** Inline `messages`, a `loader` with dynamic `import()`, or `cdn(url)`
  for JSON on a server or CDN ([Load catalogs](#load-catalogs)).
- **Server rendering without a second load.** The browser starts from the catalogs the server
  rendered with ([Server rendering](#server-rendering)).
- **Small.** `app.use(i18n)`, `useI18n()` and `t()` with a param, ICU included: 6.11 KB min+gzip, Vue
  not counted. A bundler leaves out CDN loading, detection and formatting when the app does not
  import them.
- Numbers, currency, dates and lists formatted for the locale with `useFormat()` from
  `@comvi/vue/format`.

## Install

```bash
npm install @comvi/vue # peer: vue ^3.5.0
```

Vue 3.5 or later is the only other thing the package needs.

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

The sections below build on this app, one step each. For a larger app with a router, see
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

The Vite plugin reads the catalogs and writes a type declaration for them. Install it and add it
to the `plugins` of `vite.config.ts`:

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

Start `vite dev` again. It writes `src/types/i18n.d.ts`, and rewrites it whenever a catalog
changes. For the catalogs above the file contains:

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

Now a key that is not in the catalog is a type error. So is a call without the `name` value the
message needs:

```vue title="src/Greeting.vue" check=group=vue-typed check=expect-error
<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t } = useI18n();
</script>

<template>
  <h1>{{ t("greting", { name: "Alice" }) }}</h1>
</template>
```

Your editor underlines it, and the type check of the Vite template, `npx vue-tsc -b`, reports:

```text
src/Greeting.vue(7,12): error TS2345: Argument of type '"greting"' is not assignable to parameter of type 'NotAKey | "greeting"'.
```

A forgotten value, `t("greeting")`, is reported as `TS2554: Expected 2 arguments, but got 1`.

Commit `src/types/i18n.d.ts`: a type check on a fresh clone runs before Vite has written it.
[Type-check translation keys](https://comvi.io/docs/i18n/type-safety) covers projects without
Vite.

## Plurals

A message can choose its wording by a number. Add a `cart` message to both catalogs:

```json title="src/locales/en.json"
{ "cart": "{count, plural, one {# item} other {# items}}" }
```

```json title="src/locales/uk.json"
{ "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}" }
```

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the
number. English has two forms, Ukrainian four:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

The library picks the form by the rules of the language, so your code passes only the number.
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization) has `select`, ordinals and exact
values such as `=0`.

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark its parts with tags. Add to both catalogs:

```json title="src/locales/en.json"
{ "terms": "Read the <link>terms</link> <b>in full</b>." }
```

```json title="src/locales/uk.json"
{ "terms": "Прочитайте <link>умови</link> <b>повністю</b>." }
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

Put `<Terms />` in `App.vue`. It renders `Read the <a href="/terms">terms</a> <strong>in
full</strong>.` A translator can move the link to another place in the sentence; the HTML stays
in your template. More in [Insert values and markup](https://comvi.io/docs/i18n/tag-interpolation).

## Start in the visitor's language

Two plugins choose the first language and remember the choice. Add them in `src/main.ts`:

```ts title="src/main.ts" check=group=vue-detect
import { createApp } from "vue";
import { createI18n, detect, persist } from "@comvi/vue";
import App from "./App.vue";
import en from "./locales/en.json";
import uk from "./locales/uk.json";

const i18n = createI18n({
  locale: "en",
  messages: { en, uk },
  plugins: [detect({ locales: ["en", "uk"] }), persist()], // new
});
createApp(App).use(i18n).mount("#app");
```

`detect()` looks at a `?lang=` query, the saved choice and the browser's languages, in that
order, and takes the first of your `locales` it finds. `persist()` saves the language in a cookie
named `comvi_locale`: the detected one on the first visit, and every `setLocale()` after it.

So a visitor whose browser prefers Ukrainian starts in Ukrainian, and a visitor who switched to
English stays in English on the next visit.
[Switch the locale](https://comvi.io/docs/i18n/language-switching) has the options of both plugins.

## Keep `<html lang>` in step

The library does not touch the document. Set the language and the text direction of the page
yourself, in `src/App.vue`:

```vue title="src/App.vue" check=group=vue-app
<script setup lang="ts">
import { watchEffect } from "vue";
import { useI18n } from "@comvi/vue";
const { t, locale, dir, setLocale } = useI18n();

watchEffect(() => {
  document.documentElement.lang = locale.value;
  document.documentElement.dir = dir.value; // "rtl" for Arabic or Hebrew
});
</script>

<template>
  <button @click="setLocale(locale === 'en' ? 'uk' : 'en')">
    {{ t("greeting", { name: "Alice" }) }}
  </button>
</template>
```

`locale` and `dir` are refs: a template reads them as they are, a script reads `.value`.

## Load a language only when it is needed

With imports at the top of `main.ts`, every visitor downloads every language. When the catalogs
grow, replace `messages` with a `loader`: a function that is called with a locale the first time
that locale is needed. Move the instance to its own file:

```ts title="src/i18n.ts" check=group=vue-files
import { createI18n, detect, persist } from "@comvi/vue";

export const i18n = createI18n({
  locale: "en",
  loader: (locale) => import(`./locales/${locale}.json`).then((module) => module.default),
  plugins: [detect({ locales: ["en", "uk"] }), persist()],
});
```

The first catalog now arrives after the page starts, so wait for it before you mount:

```ts title="src/main.ts" check=group=vue-files
import { createApp } from "vue";
import App from "./App.vue";
import { i18n } from "./i18n";

i18n.ready.then(() => createApp(App).use(i18n).mount("#app"));
```

`i18n.ready` resolves when the starting language is known and its catalog has arrived, or has
failed: the app mounts either way. The page is empty until then. To show the page's frame at
once instead, mount right away and render a placeholder while `isLoading` is true (the next
section shows the flag).

The `import()` with a template string is how Vite splits one file per language. For catalogs on
a server or a CDN, see
[Load translations on demand](https://comvi.io/docs/i18n/loading-translations).

## Load one area's messages when it opens

A _namespace_ is a second catalog for one part of the app. Put it in a folder of its name:
`src/locales/account/en.json` and `src/locales/account/uk.json`. The catalogs you have so far
are the namespace `default`. The loader gets the namespace as its second argument:

```ts title="src/i18n.ts" check=group=vue-ns
import { createI18n, detect, persist } from "@comvi/vue";

export const i18n = createI18n({
  locale: "en",
  loader: (locale, ns) =>
    (ns === "default"
      ? import(`./locales/${locale}.json`)
      : import(`./locales/${ns}/${locale}.json`)
    ) // new
      .then((module) => module.default),
  plugins: [detect({ locales: ["en", "uk"] }), persist()],
});
```

A component asks for its namespace by name. The catalog loads when the component first renders,
and two flags say where the load stands:

```vue title="src/Account.vue" check=group=vue-app
<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t, isLoading, isReady, i18n } = useI18n("account");
</script>

<template>
  <p v-if="isLoading">…</p>
  <button v-else-if="!isReady" @click="i18n.load('account')">Not available. Retry</button>
  <h2 v-else>{{ t("title") }}</h2>
</template>
```

- `isLoading`: the catalog is on its way and there is no text yet. Show a placeholder.
- `isReady`: the text can be rendered.
- Neither: the load failed. `i18n.load("account")` tries again.

More in [Split translations into namespaces](https://comvi.io/docs/i18n/namespaces).

## When a language cannot be loaded

`setLocale()` does not throw. If the new language's catalog cannot be loaded, the page keeps the
language it had, and the promise resolves with the `Error` (with `undefined` when the switch
worked):

```ts title="src/switch.ts" check=group=vue-ns
import { i18n } from "./i18n";

export async function switchTo(locale: string) {
  const failure = await i18n.setLocale(locale);
  if (failure) alert(`Could not switch to ${locale}. Check your connection and try again.`);
}
```

In development the library also prints each failed load and each missing key to the console. To
send them to your own logging, pass `onError` to `createI18n()`:
[Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling).

## Numbers, money and dates

`useFormat()` formats a value for the language on screen. It is imported from
`@comvi/vue/format`, so an app that does not format anything does not ship it:

```vue title="src/Total.vue" check=group=vue-app
<script setup lang="ts">
import { useFormat } from "@comvi/vue/format";
const f = useFormat();
</script>

<template>
  <p>
    {{ f.currency(9.5, "USD") }} ·
    {{ f.date(new Date(2026, 11, 8), { month: "long", day: "numeric" }) }}
  </p>
</template>
```

This reads "$9.50 · December 8" in English and "9,50 USD · 8 грудня" in Ukrainian. To put a
formatted value inside a sentence, pass it to `t()` like any other value: with
`"total": "Total: {amount}"`, write `t("total", { amount: f.currency(9.5, "USD") })`.
[Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting) lists the formatters.

## Server rendering

`@comvi/vue` renders on the server with Vue's `createSSRApp`, and the browser continues from the
catalogs the server used, without loading them again.
[Render on the server](https://comvi.io/docs/i18n/ssr) has the steps and the code. With Nuxt, use
[`@comvi/nuxt`](https://www.npmjs.com/package/@comvi/nuxt): it does this for you.

## Read next

- The [Vue guide](https://comvi.io/docs/i18n/vue) on the docs site, with the API reference beside it.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
