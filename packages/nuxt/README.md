<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/nuxt</h1>

<p align="center">i18n for Nuxt with type-checked translation keys, the locale in the URL, and plurals for every language.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/nuxt"><img src="https://img.shields.io/npm/v/@comvi/nuxt?color=blue" alt="npm"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/nuxt">Nuxt guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/nuxt">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/nuxt">GitHub</a>
</p>

## Why use it

- **A typo in a translation key does not compile.** With `types` on, TypeScript checks every key,
  and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  t("greting", { name: "Alice" })
  error TS2345: Argument of type '"greting"' is not assignable to parameter of type 'NotAKey | "greeting"'.
  ```

- **The locale is in the URL.** A language switcher takes the visitor from `/about` to `/uk/about`
  and back ([Switch the locale](#switch-the-locale-and-stay-on-the-page)), and the paths
  themselves can be translated.
- **A sentence with a link stays one sentence**, and the HTML stays in your template
  ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **Plurals follow each language's rules.** You pass a number and get "3 items", "3 товари" or
  "5 товарів" ([Plurals](#plurals)).

`useI18n()` and `<T>` need no import in pages and components, and a server route translates with
`useTranslation(event)`. It works on its own, from JSON files in your repository: no account and
no service is needed.

## Install

```bash
npm install @comvi/nuxt # peer: nuxt ^3.12.3 || ^4.0.0; Vue 3.5 or newer; Node 22 or newer
```

On Nuxt 4.0.0, override `nitropack` to `2.12.9`.

## Quick start

In a Nuxt app (for example one made with `npm create nuxt@latest`), add the module and list the
locales, the languages of the app, in `nuxt.config.ts`. `timeZone` is required: the zone for dates.
`catalogs.dir` is the directory of your translation files:

```ts title="nuxt.config.ts" check=group=nuxt-app
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "uk"],
    defaultLocale: "en",
    timeZone: "UTC",
    catalogs: { dir: "./locales" },
  },
});
```

Give each locale one JSON file with its messages. Such a file is called a _catalog_:

```json title="locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

The module finds every catalog in the directory and loads each one the first time a page needs
it. A namespace is a subdirectory: `locales/account/en.json` is the `account` namespace in
English. This is the layout `comvi pull` writes.

Render the pages in `app/app.vue`, and add a home page:

```vue title="app/app.vue" check=group=nuxt-app
<template>
  <NuxtPage />
</template>
```

```vue title="app/pages/index.vue" check=group=nuxt-app
<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <h1>{{ t("greeting", { name: "Alice" }) }}</h1>
</template>
```

On Nuxt 3, the files under `app/` go to the project root.

Run `npm run dev` and open `http://localhost:3000`. On a visit with no saved locale cookie, a
browser set to English shows "Hello, Alice!", and a browser set to Ukrainian is sent to `/uk`,
which reads "Привіт, Alice!".
English is the default locale, so its URLs have no prefix. The server sends each page already
translated.

A larger app is in
[examples/nuxt](https://github.com/comvi-io/comvi-js/tree/main/examples/nuxt).

## Catch a wrong key before the app runs

Add `types` to `comvi` in `nuxt.config.ts` (it needs Nuxt 3.21.11 or 4.6.0 and later):

```ts title="nuxt.config.ts" check=group=nuxt-types
export default defineNuxtConfig({
  modules: ["@comvi/nuxt"],
  comvi: {
    locales: ["en", "uk"],
    defaultLocale: "en",
    timeZone: "UTC",
    catalogs: { dir: "./locales" },
    types: { from: "./locales" },
  },
});
```

`nuxt dev`, `nuxt build` and `nuxt typecheck` now write `.nuxt/types/comvi.d.ts`. For the
catalogs above it contains:

<!-- prettier-ignore -->
```ts title=".nuxt/types/comvi.d.ts (generated)" check=group=nuxt-types
import '@comvi/nuxt';

declare module '@comvi/nuxt' {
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

```vue title="app/pages/index.vue" check=group=nuxt-types check=expect-error
<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <!-- A typo on purpose: "greting". The catalog has "greeting". -->
  <h1>{{ t("greting", { name: "Alice" }) }}</h1>
</template>
```

`nuxt typecheck` needs `vue-tsc` and `typescript`:

```bash
npm install -D vue-tsc typescript
```

Your editor underlines the typo, and `npx nuxt typecheck` reports it until you correct the key:

```text
app/pages/index.vue(7,12): error TS2345: Argument of type '"greting"' is not assignable to parameter of type 'NotAKey | "greeting"'.
```

A call that leaves out `name` is an error too.

## Switch the locale and stay on the page

A second page needs its own message. Add `about` to each catalog, next to `greeting`:

```json title="locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us"
}
```

```json title="locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас"
}
```

Then the page that shows it, `app/pages/about.vue`:

```vue title="app/pages/about.vue" check=group=nuxt-app
<script setup lang="ts">
const { t } = useI18n();
</script>

<template>
  <h1>{{ t("about") }}</h1>
</template>
```

`useSwitchLocalePath()` gives the URL of the page on screen in another locale:

```vue title="app/components/LocaleSwitcher.vue" check=group=nuxt-app
<script setup lang="ts">
const switchLocalePath = useSwitchLocalePath();
</script>

<template>
  <nav>
    <NuxtLink :to="switchLocalePath('en')">English</NuxtLink>
    <NuxtLink :to="switchLocalePath('uk')">Українська</NuxtLink>
  </nav>
</template>
```

In `app/app.vue`, put `<LocaleSwitcher />` above `<NuxtPage />`. Nuxt imports the components in
`app/components` by itself, so no import is needed. On `/about` the links are
`/about` and `/uk/about`. Click "Українська" and the page reads "Про нас" at `/uk/about`; click
"English" and it reads "About us" at `/about` again. A cookie remembers the choice.

## A link or bold text inside a sentence

Keep the sentence whole in the catalog and mark its parts with tags. Add a `terms` message to each
catalog:

```json title="locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us",
  "terms": "Read the <link>terms</link> <b>in full</b>."
}
```

```json title="locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>."
}
```

The `<T>` component renders such a message. `components` maps a tag to an element. A slot named
after a tag renders that tag:

```vue title="app/components/Terms.vue" check=group=nuxt-app
<template>
  <T i18n-key="terms" :components="{ b: 'strong' }">
    <template #link="{ children }">
      <a href="/terms">{{ children }}</a>
    </template>
  </T>
</template>
```

In `app/pages/index.vue`, put `<Terms />` under the heading; no import is needed here either. It
renders:

```html
Read the <a href="/terms">terms</a> <strong>in full</strong>.
```

With generated types, a slot or an entry of an inline `:components` map is a type error when the
message has no tag of that name. A tag you leave out is not: it renders as its text.

## Plurals

A message can choose its wording by a number. Add one more message, `cart`, to each catalog:

```json title="locales/en.json"
{
  "greeting": "Hello, {name}!",
  "about": "About us",
  "terms": "Read the <link>terms</link> <b>in full</b>.",
  "cart": "{count, plural, one {# item} other {# items}}"
}
```

```json title="locales/uk.json"
{
  "greeting": "Привіт, {name}!",
  "about": "Про нас",
  "terms": "Прочитайте <link>умови</link> <b>повністю</b>.",
  "cart": "{count, plural, one {# товар} few {# товари} many {# товарів} other {# товару}}"
}
```

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the
number. English has two forms, Ukrainian four. In `app/pages/index.vue`,
`{{ t("cart", { count }) }}` renders, for each count:

| `t("cart", { count })` | 1       | 3        | 5         | 21       |
| ---------------------- | ------- | -------- | --------- | -------- |
| English                | 1 item  | 3 items  | 5 items   | 21 items |
| Ukrainian              | 1 товар | 3 товари | 5 товарів | 21 товар |

`select`, ordinals and exact values such as `=0` are in
[Pluralize with ICU](https://comvi.io/docs/i18n/pluralization).

## When the app grows

| You want to                                                         | You use                      | Guide                                                                                                                              |
| ------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Translate the URLs too, `/uk/pro-nas` in place of `/uk/about`       | the `pathnames` option       | [Localized pathnames](https://comvi.io/docs/i18n/guides/nuxt-routing#localized-pathnames)                                          |
| Serve each language on its own domain                               | the `domains` option         | [Domains](https://comvi.io/docs/i18n/guides/nuxt-domains)                                                                          |
| Open the site in the visitor's language                             | the `localeDetection` option | [Locale detection](https://comvi.io/docs/i18n/guides/nuxt-routing#locale-detection)                                                |
| Help search engines find each language of a page                    | `useLocaleHead()`            | [Canonical, hreflang and the `Link` header](https://comvi.io/docs/i18n/guides/nuxt-routing#canonical-hreflang-and-the-link-header) |
| List every language of every page in `sitemap.xml`                  | Nuxt Sitemap                 | [Nuxt: sitemap](https://comvi.io/docs/i18n/guides/nuxt-sitemap)                                                                    |
| Load the translations from a CDN or from Comvi                      | `cdn()`                      | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations)                                                     |
| Show a placeholder while translations load, and retry a failed load | `isLoading` and `isReady`    | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)                                                        |
| Translate in a server route                                         | `useTranslation()`           | [Server-side rendering](https://comvi.io/docs/i18n/nuxt#server-side-rendering)                                                     |
| Format numbers, money and dates for the language on screen          | `useFormat()`                | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)                                                        |

## Read next

[API reference](https://comvi.io/docs/i18n/api/nuxt) ·
[Composables](https://comvi.io/docs/i18n/api/nuxt-composables) ·
[Limitations](https://comvi.io/docs/i18n/limitations#vue-and-nuxt) ·
[Coming from 0.7](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md)

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
