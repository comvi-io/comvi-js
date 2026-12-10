<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/cli</h1>

<p align="center">Generate the typed-keys declaration and check catalogs from the terminal. Pull translations from a Comvi project and push local changes to it.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/cli"><img src="https://img.shields.io/npm/v/@comvi/cli?color=blue" alt="npm"></a>
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/cli">Documentation</a> · <a href="https://comvi.io/docs/cli/typegen">comvi typegen</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/cli">GitHub</a>
</p>

## Why use it

- **A wrong translation key does not compile.** `comvi typegen` reads your JSON files and writes
  the types that check every key and every value `t()` gets, with no account.
- **A missing translation shows up before your users see it.** `comvi check` compares each
  language with the source one and lists what is missing or incomplete. It needs no account either.
- **Your translators can work in Comvi.** With a Comvi project, `comvi pull` brings their
  translations into your JSON files and `comvi push` sends them your new keys.

## Install

```bash
npm install -D @comvi/cli # Node 22 or newer
```

Run it as `npx comvi <command>`.

## Types from your JSON files

Take an app that depends on `@comvi/vue` and keeps the messages of each language in one JSON
file, a _catalog_:

```json title="src/locales/en.json"
{
  "greeting": "Hello, {name}!",
  "cart": "{count, plural, one {# item} other {# items}}"
}
```

```json title="src/locales/uk.json"
{
  "cart": "{count, plural, one {# товар} few {# товари} other {# товару}}"
}
```

Generate the types from the English catalog:

```bash title="Terminal"
npx comvi typegen --from ./src/locales --source-locale en
```

```text
🔄 Reading the schema from src/locales...
✓ Generated 2 keys, 1 namespace → src/types/i18n.d.ts
```

The file it writes:

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts" check=group=cli-typed
/**
 * Comvi translation catalogs, augmenting '@comvi/vue'
 * DO NOT EDIT — this file is generated from your translation schema
 */

import '@comvi/vue';

declare module '@comvi/vue' {
  interface Catalogs {
    "default": {
      "cart": { "count": number };
      "greeting": { "name": string | number };
    };
  }
}

export {};
```

From now on `t("greting")` is a compile error, and so is `t("cart")` without `count`.
[`@comvi/vite-plugin`](https://www.npmjs.com/package/@comvi/vite-plugin) writes the same file
inside a Vite app.

## Check the translations

The Ukrainian catalog above has two problems: it has no `greeting`, and its plural leaves out
the form Ukrainian uses for 5 (`many`, "5 товарів"). `comvi check` compares every catalog with
the English one:

```bash title="Terminal"
npx comvi check --path ./src/locales --source-locale en
```

```text
Reading ./src/locales…
comvi check  ./src/locales  source=en  2 locales  2 keys
en  source: ok
uk  1 missing, 1 plural
missing  uk:greeting
plural  uk:cart  {count} missing-category many
✗ 1 missing, 1 plural — exit 1
```

It exits with code `1`, so a script that runs it stops there.

## With a Comvi project

Create an API key in your Comvi project. The CLI finds the project from that key:

```bash title="Terminal"
export COMVI_API_KEY=comvi_xxxxxxxxxxxxxxxx
npx comvi init   # once: writes .comvirc.json
npx comvi push   # your local catalogs go to the project
npx comvi pull   # the project's translations come back into src/locales
```

`.comvirc.json` holds the paths and is meant to be committed. The key is never written to it.

## Commands

| Command                       | What it does                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `comvi typegen --from <path>` | Writes the types of `t()` from a folder of JSON catalogs, offline.                                                               |
| `comvi typegen`               | Writes the same types from the Comvi project.                                                                                    |
| `comvi check`                 | Compares local catalogs with the source language, offline.                                                                       |
| `comvi init`                  | Writes `.comvirc.json`, the settings the commands read.                                                                          |
| `comvi pull`                  | Downloads the project's translations into local JSON files.                                                                      |
| `comvi push`                  | Uploads local JSON files to the project.                                                                                         |
| `comvi translate`             | Pushes the local files first (unless `--no-push`), machine-translates the values the project is missing and writes them locally. |

## When you need more

| You want to                                                                     | You use                                    | Guide                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| Regenerate the types on every change, or fail a build when they are out of date | `comvi typegen --watch` and `--check`      | [comvi typegen](https://comvi.io/docs/cli/typegen)     |
| Fail on warnings too, or keep the report as JSON                                | `comvi check --strict` and `--format json` | [comvi check](https://comvi.io/docs/cli/check)         |
| Pull only some languages                                                        | `comvi pull --locale`                      | [comvi pull](https://comvi.io/docs/cli/pull)           |
| Choose what happens when a pushed value differs from the project's              | `comvi push --force-mode`                  | [comvi push](https://comvi.io/docs/cli/push)           |
| Fill the missing translations with machine translation                          | `comvi translate`                          | [comvi translate](https://comvi.io/docs/cli/translate) |
| Keep the key in `.env`, set paths once, or act on the exit code in a script     | `.comvirc.json` and `COMVI_API_KEY`        | [Comvi CLI](https://comvi.io/docs/cli)                 |

## Read next

- [Type-check translation keys](https://comvi.io/docs/i18n/type-safety): how the generated file
  reaches `t()` in each framework.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do; the CLI has
  [no key extractor and no migration command](https://comvi.io/docs/i18n/limitations#no-extractor).
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
