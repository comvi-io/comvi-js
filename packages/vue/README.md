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

## Quick start

Create an i18n instance with your messages, install it in the app, and call `t()` in a component.
`index.html` needs `<div id="app"></div>`.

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

Each section below adds one thing to this app.

## Keep the messages in JSON files

A _catalog_ is a JSON file with the messages of one locale. Move the messages out of `main.ts`,
one file per locale:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

Then give the instance a `loader` in place of `messages`. It is called with a locale the first
time that locale is needed, so a visitor downloads only the language they read:

```ts title="src/i18n.ts" check=group=vue-files
import { createI18n } from "@comvi/vue";

export const i18n = createI18n({
  locale: "en",
  loader: (locale) => import(`./locales/${locale}.json`).then((module) => module.default),
});
```

In `main.ts`, import that instance and mount once the first catalog has arrived, so the first
paint already has its text:

```ts title="src/main.ts" check=group=vue-files
import { createApp } from "vue";
import App from "./App.vue";
import { i18n } from "./i18n";

i18n.ready.then(() => createApp(App).use(i18n).mount("#app"));
```

For catalogs on a server or a CDN, and for other file layouts, see
[Load translations on demand](https://comvi.io/docs/i18n/loading-translations).

## Catch a wrong key before the app runs

The Vite plugin reads your JSON files and writes a type declaration for them:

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

`vite dev` and `vite build` now write `src/types/i18n.d.ts`. For the catalog above it contains:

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

From then on `vue-tsc` and your editor reject a key that is not in the catalog, and a call
without the `name` param:

```vue title="src/Greeting.vue" check=group=vue-typed check=expect-error
<script setup lang="ts">
import { useI18n } from "@comvi/vue";
const { t } = useI18n();
</script>

<template>
  <h1>{{ t("greting", { name: "Alice" }) }}</h1>
</template>
```

Commit the generated file, so a type check that runs before Vite (CI on a fresh clone) has it.
More in [Type safety](https://comvi.io/docs/i18n/type-safety).

## Plurals

A message chooses its wording by a number. Write the forms in the catalog:

```json title="src/locales/en.json"
{ "cart": "{count, plural, one {# item} other {# items}}" }
```

```json title="src/locales/uk.json"
{ "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}" }
```

`t("cart", { count: 3 })` renders "3 items" in English and "3 товари" in Ukrainian: each
language has its own set of forms, and its plural rules pick one. `#` is the number.
[Pluralization](https://comvi.io/docs/i18n/pluralization) covers `select`, ordinals and nesting.

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark the parts with tags:

```json title="src/locales/en.json"
{ "terms": "Read the <link>terms</link> <b>in full</b>." }
```

`<T>` renders it. Import the component where you use it, and say what each tag becomes:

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

The translator can move the link inside the sentence; the markup stays in your template. More in
[Tags in messages](https://comvi.io/docs/i18n/tag-interpolation).

## Start in the visitor's language

Two plugins choose the first language and remember a switch:

```ts title="src/i18n.ts" check=group=vue-detect
import { createI18n, detect, persist } from "@comvi/vue";

export const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
  plugins: [detect({ locales: ["en", "uk"] }), persist()],
});
```

A first-time visitor whose browser prefers Ukrainian gets Ukrainian. After a `setLocale()` the
choice is stored in a cookie and wins on the next visit.
[Language switching](https://comvi.io/docs/i18n/language-switching) has the options.

## Load one area's messages when it opens

A _namespace_ is a second catalog for one part of the app, in its own file:
`src/locales/account/en.json`. Give the loader its second argument, so it can find that file:

```ts title="src/i18n.ts" check=group=vue-ns
import { createI18n } from "@comvi/vue";

export const i18n = createI18n({
  locale: "en",
  loader: (locale, ns) =>
    (ns === "default"
      ? import(`./locales/${locale}.json`)
      : import(`./locales/${ns}/${locale}.json`)
    ).then((module) => module.default),
});
```

`useI18n("account")` loads the namespace when the component mounts, and tells you where the load
stands:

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

`isLoading` is true while the first catalog is on its way. If both flags are false, the load
failed, and `i18n.load("account")` tries again. More in
[Namespaces](https://comvi.io/docs/i18n/namespaces).

## When a language cannot be loaded

`setLocale()` does not throw. If the new language's catalog cannot be loaded, the page keeps the
language it had, and the call resolves with the error:

```ts title="src/switch.ts" check=group=vue-detect
import { i18n } from "./i18n";

export async function switchTo(locale: string) {
  const failure = await i18n.setLocale(locale);
  if (failure) console.error("Could not switch to", locale, failure);
}
```

To log every problem in one place, missing keys included, pass `onError` to `createI18n()`:
[Handle errors](https://comvi.io/docs/i18n/error-handling).

## Numbers, money and dates

`useFormat()` formats values for the language on screen:

```vue title="src/Total.vue" check=group=vue-app
<script setup lang="ts">
import { useFormat } from "@comvi/vue/format";
const f = useFormat();
</script>

<template>
  <p>
    {{ f.currency(9.5, "EUR") }} ·
    {{ f.date(new Date(2026, 11, 8), { month: "long", day: "numeric" }) }}
  </p>
</template>
```

In English this reads "€9.50 · December 8"; in Ukrainian the date reads "8 грудня". To put a formatted value inside a message, pass
it as a param: `t("total", { amount: f.currency(9.5, "EUR") })`.
[Formatting](https://comvi.io/docs/i18n/formatting) lists the formatters.

## Server rendering

On the server, create an instance per request, wait for `i18n.ready`, render, and send
`handover(i18n)` with the page. In the browser, start from it:
`createI18n({ ...options, ...payload })`. The browser then renders the same text as the server
and loads nothing the server already sent. The steps, with code, are in
[Server-side rendering](https://comvi.io/docs/i18n/ssr). For Nuxt, use
[`@comvi/nuxt`](https://www.npmjs.com/package/@comvi/nuxt).

## Requirements

- Vue 3.5 or a later 3.x release.
- Node 22 or later for the build. The package is an ES module.
- `@comvi/vue` is the only Comvi package the app installs: every import in the examples is from
  it.

## Read next

- The [Vue guide](https://comvi.io/docs/i18n/vue) on the docs site, with the API reference beside it.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
