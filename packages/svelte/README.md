<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/svelte</h1>

<p align="center">i18n for Svelte 5 with type-checked translation keys, links inside translated sentences, and plurals for every language.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/svelte"><img src="https://img.shields.io/npm/v/@comvi/svelte?color=blue" alt="npm"></a>
  <a href="https://comvi.io/docs/i18n/bundle-size"><img src="https://img.shields.io/badge/min%2Bgzip-6.7%20kB-blue" alt="6.7 kB min+gzip"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n">Documentation</a> · <a href="https://comvi.io/docs/i18n/svelte">Svelte guide</a> · <a href="https://stackblitz.com/github/comvi-io/comvi-js/tree/main/examples/svelte">StackBlitz example</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/svelte">GitHub</a>
</p>

## Why use it

- **A typo in a translation key does not compile.** With the Vite plugin, TypeScript checks every
  key, and every value a message needs, against your JSON files
  ([Catch a wrong key](#catch-a-wrong-key-before-the-app-runs)):

  ```text
  ui.t("greting", { name: "Alice" })
  Error: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'. (ts)
  ```

- **A sentence with a link stays one sentence** in the catalog, so the translator can move the link while the `<a>` stays in your component ([A link or bold text](#a-link-or-bold-text-inside-a-sentence)).
- **Plurals follow each language's rules.** You pass the number: "3 items", "3 товари", "5 товарів" ([Plurals](#plurals)).
- **Small:** 6.7 kB min+gzip, Svelte not counted.

It works on its own, from JSON files in your repository: no account and no service is needed.

## Install

```bash
npm install @comvi/svelte # peer: svelte ^5.14.3
```

## Quick start

In SvelteKit, follow [SvelteKit: server rendering](https://comvi.io/docs/i18n/guides/sveltekit)
instead: create one i18n instance per server request. Development rejects the module-level
instance below on the second render; in production a shared instance can render one request in
another request's locale.

In a Svelte app (for example one made with `npm create vite@latest -- --template svelte-ts`), add
`src/i18n.ts` and replace `src/App.svelte` with these two files:

```ts title="src/i18n.ts" check=group=svelte-app
import { createI18n } from "@comvi/svelte";

export const i18n = createI18n({
  locale: "en",
  messages: { en: { greeting: "Hello, {name}!" }, uk: { greeting: "Привіт, {name}!" } },
});
```

```svelte title="src/App.svelte" check=group=svelte-app
<script lang="ts">
  import { setI18n, useI18n } from "@comvi/svelte";
  import { i18n } from "./i18n";

  setI18n(i18n);
  const ui = useI18n();
</script>

<button onclick={() => ui.setLocale(ui.locale === "en" ? "uk" : "en")}>
  {ui.t("greeting", { name: "Alice" })}
</button>
```

The button reads "Hello, Alice!". Click it and it reads "Привіт, Alice!": `setLocale()` changed
the language, and everything rendered with `t()` followed.

Read `ui.locale` through `ui`: it is a getter, and a destructured copy would not update.

The binding does not change `<html>`. To keep its `lang` and `dir` in step with the locale, add
`$effect(() => { document.documentElement.lang = ui.locale; document.documentElement.dir = ui.dir; })`
to the script.

In this example, `t()` with an unknown key shows the key itself and logs `missing_key` in
development.

A larger app, with a router, is in
[examples/svelte](https://github.com/comvi-io/comvi-js/tree/main/examples/svelte).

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

```ts title="src/i18n.ts" check=group=svelte-json
import { createI18n } from "@comvi/svelte";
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
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [svelte(), comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

`vite dev` and `vite build` now write `src/types/i18n.d.ts`. For the catalogs above it contains:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=svelte-typed
import '@comvi/svelte';

declare module '@comvi/svelte' {
  interface Catalogs {
    "default": {
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

`vite dev` and `vite build` write the file, but the scaffold's `build` is only `vite build` and `svelte-check` runs in `npm run check`, which finds no file on a fresh checkout, and then `t()` accepts any key. Run `npm run check` in CI or inside `build`, after the file is written. Commit the generated file, or install `@comvi/cli` (`npm install -D @comvi/cli`) and run `npx comvi typegen --from ./src/locales --source-locale en` (in an npm script write it without `npx`) before the type check, with the same `from`, `sourceLocale` and `out` as the plugin so both write the same file ([Type safety](https://comvi.io/docs/i18n/type-safety)).

Now a key that is not in the catalog is a type error. Here the key is misspelt on purpose,
`greting` for `greeting`:

```svelte title="src/Greeting.svelte" check=group=svelte-typed check=expect-error
<script lang="ts">
  import { useI18n } from "@comvi/svelte";
  const ui = useI18n();
</script>

<!-- A typo on purpose: "greting". The catalog has "greeting". -->
<h1>{ui.t("greting", { name: "Alice" })}</h1>
```

Your editor underlines it, and `npx svelte-check --tsconfig ./tsconfig.app.json --output human` reports it until you correct
the key (the path it prints is absolute):

```text
…/src/Greeting.svelte:7:11
Error: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'. (ts)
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

The `<T>` component renders such a message. `components` maps a tag to an element. A snippet
named after a tag renders that tag:

```svelte title="src/Terms.svelte" check=group=svelte-app
<script lang="ts">
  import { T } from "@comvi/svelte";
</script>

<T i18nKey="terms" components={{ b: "strong" }}>
  {#snippet link(children: string)}
    <a href="/terms">{children}</a>
  {/snippet}
</T>
```

In `App.svelte`, import `Terms` from `./Terms.svelte` and put `<Terms />` in the markup. It renders:

```html
Read the <a href="/terms">terms</a> <strong>in full</strong>.
```

With generated types, a prop or a snippet that is neither a param nor a tag of the message is a
type error, and so is an entry of an inline `components` map that names no tag of it. A tag you
leave out is not: it renders as its text.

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

`{count, plural, …}` lists one wording per plural form of the language, and `#` stands for the number. English has two forms, Ukrainian four. In markup, `{ui.t("cart", { count })}` renders, for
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

```ts title="src/i18n.ts" check=group=svelte-cdn
import { cdn, createI18n } from "@comvi/svelte";

export const i18n = createI18n({
  locale: "en",
  fallbackLocale: "en",
  loader: cdn("https://cdn.comvi.io/<project-token>"),
});
```

Until a catalog is in, `t()` renders the key (or your `missing` value);
[First paint](https://comvi.io/docs/i18n/svelte#first-paint)
shows how to wait for it.

The endpoint is public, so the app needs no API key and no project ID.
`api("https://api.comvi.io", { key })` reads the project itself through the
platform API, with a key that has the **Read translations** scope; `cdn()` reads what Content
Deploy published, which may be only the statuses ticked there. The API is rate-limited and
slower than the CDN, so production reads from the CDN; keep
`api()` for scripts and development, and never put the key in a browser bundle. Step by step:
[Connect to Comvi](https://comvi.io/docs/i18n/connect-comvi). Every option:
[`cdn()` and `api()`](https://comvi.io/docs/i18n/api/core-cdn).

## When the app grows

| You want to                                                   | You use                                        | Guide                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| Start in the visitor's language and remember their choice     | the `detect()` and `persist()` plugins         | [Switch the locale](https://comvi.io/docs/i18n/language-switching)             |
| Download a language's messages only when a visitor needs them | a `loader` function                            | [Load translations on demand](https://comvi.io/docs/i18n/loading-translations) |
| Show English text when a translation is missing               | the `fallbackLocale` option                    | [Handle missing keys and errors](https://comvi.io/docs/i18n/error-handling)    |
| Format numbers, money and dates for the language on screen    | `useFormat()` from `@comvi/svelte/format`      | [Format numbers, dates and currency](https://comvi.io/docs/i18n/formatting)    |
| Render on the server                                          | `render()` of `svelte/server` and `handover()` | [Render on the server](https://comvi.io/docs/i18n/ssr)                         |
| Use SvelteKit                                                 | `applyHandover()` in the root layout           | [SvelteKit: server rendering](https://comvi.io/docs/i18n/guides/sveltekit)     |

## Read next

[API reference](https://comvi.io/docs/i18n/api/svelte) ·
[Limitations](https://comvi.io/docs/i18n/limitations) ·
[Coming from 0.7](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md)

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
