<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/vite-plugin</h1>

<p align="center">A Vite plugin that writes the typed-keys declaration from your translation JSON, at dev and build time.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/vite-plugin"><img src="https://img.shields.io/npm/v/@comvi/vite-plugin?color=blue" alt="npm"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n/plugins/vite-plugin">Documentation</a> · <a href="https://comvi.io/docs/i18n/type-safety">Type safety</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/vite-plugin">GitHub</a>
</p>

Add the plugin to `vite.config.ts`, and a misspelt translation key stops compiling.

## Install

```bash
npm install -D @comvi/vite-plugin # peer: vite ^5 || ^6 || ^7 || ^8
```

## Configure

Keep the messages of each language in one JSON file, a _catalog_:

```json title="src/locales/en.json"
{ "greeting": "Hello, {name}!" }
```

```json title="src/locales/uk.json"
{ "greeting": "Привіт, {name}!" }
```

Add the plugin to the `plugins` you already have in `vite.config.ts`, and name the folder and the
language the types come from:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

## The file it writes

`vite build` writes `src/types/i18n.d.ts` once, and `vite dev` updates the declaration when its generated
contents change. Vitest writes it once when the run starts, not again when a catalog changes, and a
catalog that does not parse stops the run, as it stops `vite build`. In an app that depends on `@comvi/react`, it reads:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=vite-plugin-typed
/**
 * Comvi translation catalogs, augmenting '@comvi/react'
 * DO NOT EDIT — this file is generated from your translation schema
 */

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

A type check that runs before Vite (`tsc -b && vite build`, or a separate `svelte-check`) finds no file on a fresh checkout, and then `t()` accepts any key. Commit the generated file, or install `@comvi/cli` (`npm install -D @comvi/cli`) and run `npx comvi typegen --from ./src/locales --source-locale en` (in an npm script write it without `npx`) before the type check, with the same `from`, `sourceLocale` and `out` as the plugin so both write the same file ([Type safety](https://comvi.io/docs/i18n/type-safety)).

## The error it catches

Here the key is misspelt on purpose, `greting` for `greeting`:

```tsx title="src/Greeting.tsx" check=group=vite-plugin-typed check=expect-error=TS2345
import { useI18n } from "@comvi/react";

export function Greeting() {
  const { t } = useI18n();
  // A typo on purpose: "greting". The catalog has "greeting".
  return <h1>{t("greting", { name: "Alice" })}</h1>;
}
```

Your editor underlines it, and `npx tsc -b` reports it until you correct the key:

```text
src/Greeting.tsx(6,17): error TS2345: Argument of type '"greting"' is not assignable to parameter of type '"greeting" | NotAKey'.
```

A call that leaves out `name` is an error too.

## Editing a catalog on the dev server

On `vite dev`, saving a catalog puts the new texts on the open page in place: no reload, and what a
visitor typed into a form stays. The next server render has the edit too. A key you remove from the
file becomes a missing key. A file that does not parse changes nothing on the page until you repair
it. A save of a catalog the page has not loaded leaves it alone, unless one of the cases below makes
it reload. After several quick saves the page has the last one.

The page reloads instead when the plugin cannot tell that the page has exactly what was in your
files, or was not connected yet when you saved:

- the loader changes the messages, merges files, or reads some of them from elsewhere, such as the
  CDN;
- the page has catalogs from outside `from`, such as inline messages, or ones under another locale
  or namespace than the file's;
- the page has no i18n instance: another page of the same dev server reloads too;
- the page runs the production build of `@comvi/core`, or one of another version than this plugin
  knows;
- a catalog you saved fails to load, or arrives after the save changed by the loader;
- a web worker imports the catalog, or two files Vite has served hold the same locale and
  namespace.

The plugin compares messages, not where they came from: a catalog from elsewhere with exactly the
file's messages is taken for the file, and so is the result of a loader that changes messages but
happened to leave these as they are. After a save, code that adds exactly the file's earlier
messages gets the new ones, unless the file has new keys since: `add()` merges, so the page then
shows what your code added.

Two cases keep the old text until you reload. An instance of the production core is not updated when
an instance of the development core is on the same page. A loader that changes or merges a file's messages and
returns them under another locale or namespace is not recognized when its load was under way during
the save.

A catalog you add or delete reloads the page once a server render has imported a catalog; in an app
rendered only in the browser Vite handles it. In that app Vite also handles an edit of a catalog
your own code accepts with `import.meta.hot.accept()`.

Text that is not read again when the messages change keeps its old wording until you reload: a
`t()` call at the top level of a module, or code that reads the imported JSON itself.

## Server renders on the dev server

With Vite 6 or later, on `vite dev` the plugin has every server render load the development
builds of `@comvi/*`, so `missing_key`, `load_failed` and the other development reports print in
the terminal. It has Vite process `@comvi/*` itself, and it adds the `development` condition for
the packages Vite leaves to Node: any other package of your app that ships a `development` build
loads that build on the dev server too. `vite build`, `vite preview`, `vite dev --mode production`
and Vitest are unchanged. On Vite 5 the plugin generates the types and leaves package resolution
on the dev server as it is.

Without the plugin (or on Vite 5), most dev servers load the production core for a server
render, which reports nothing: add `ssr: { noExternal: [/^@comvi\//] }` to `vite.config`.

A package of your own that creates the i18n instance and is left to Node (a shared wrapper, say)
loads its own copy of the core, while your app reads that instance through the copy Vite
processes. The read fails with "two copies of the core are loaded". List that package in
`ssr.noExternal` too, so that Vite processes it as well. If your config or a framework lists that
package in `ssr.external`, remove it from there first: `ssr.external` wins over `ssr.noExternal`.
`NODE_OPTIONS=--conditions=development` does not help here: Node and Vite would each load a
development core.

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" })],
  ssr: { noExternal: ["@acme/ui"] }, // the package that creates the instance
});
```

## Options

| Option         | Default                            | What it sets                                                                                                                               |
| -------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `from`         | required                           | The folder of catalogs, or a schema file such as `.comvi/schema.json`.                                                                     |
| `sourceLocale` | the only language                  | The language the types come from. Required when the folder has more than one. A `select` or plural only a translation has is required too. |
| `out`          | `'./src/types/i18n.d.ts'`          | Where the file is written.                                                                                                                 |
| `fileTemplate` | `'{namespace}/{languageTag}.json'` | The layout of the folder. `en.json` at its top level is read as well.                                                                      |
| `augment`      | from `package.json`                | The Comvi package your app imports `t()` from.                                                                                             |

## Read next

- [Vite plugin](https://comvi.io/docs/i18n/plugins/vite-plugin): each option in detail.
- [Type-check translation keys](https://comvi.io/docs/i18n/type-safety): what the file checks in
  each framework.
- [`@comvi/cli`](https://www.npmjs.com/package/@comvi/cli): `comvi typegen` writes the same file
  without Vite.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
