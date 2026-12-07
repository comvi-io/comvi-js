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

## What it does

- **Typed keys and params.** An unknown key or a missing param in `t()` is a type error, from
  plain JSON catalogs ([What gets generated](#what-gets-generated)).
- **Up to date in dev.** `vite dev` rewrites the declaration when a catalog changes; `vite build`
  writes it once and fails on a broken catalog ([How it works](#how-it-works)).
- **The same file as the CLI.** `comvi typegen` writes it byte for byte, for CI or without Vite.

`@comvi/vite-plugin` reads your translation JSON and writes the declaration that makes `t()`
check keys and parameters: once per `vite build`, and on every change during `vite dev`. For
catalogs on the Comvi platform, or without Vite, `comvi typegen` writes the same file byte for
byte.

## Install

```bash
npm install -D @comvi/vite-plugin
# Peer: vite ^5 || ^6 || ^7 || ^8. Node 22 or newer.
```

## Configure

The app's `package.json` lists the Comvi package it imports `t()` from (`@comvi/core` or a
framework binding) in `dependencies` or `devDependencies`: the declaration augments that package,
and the build fails when it finds none (`augment` names another module). With catalogs in
`src/locales`, such as `src/locales/en.json`, add the plugin to `vite.config.ts`:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import { comviTypes } from "@comvi/vite-plugin";

export default defineConfig({
  plugins: [comviTypes({ from: "./src/locales", sourceLocale: "en" })],
});
```

`from` and `out` resolve against the Vite root. Keep `out` inside your `tsconfig.json` `include`;
most `src/**/*` setups already cover it.

Commit the generated file. The plugin writes it when `vite dev` starts or `vite build` runs, so a
type check that runs earlier (`tsc -b && vite build`, `vue-tsc`, `svelte-check`, CI on a fresh
clone) finds no file, and without it `t()` accepts any key: the check passes. To keep the file out
of git, install `@comvi/cli` as a dev dependency and write it before the type check:
`npx comvi typegen --from ./src/locales --source-locale en`. In CI,
`npx comvi typegen --from ./src/locales --source-locale en --check` writes nothing and exits `1`
when the file is missing or outdated.

## Options

| Option         | Default                            | Behaviour                                                                                 |
| -------------- | ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `from`         | required                           | The catalogs directory, or a schema file such as `.comvi/schema.json` from `comvi pull`.  |
| `out`          | `'./src/types/i18n.d.ts'`          | Where the declaration is written.                                                         |
| `sourceLocale` | the only locale                    | The locale the types come from. Required when the directory has more than one locale.     |
| `fileTemplate` | `'{namespace}/{languageTag}.json'` | Maps a file to its locale and namespace. With the default, `<locale>.json` is `default`.  |
| `augment`      | from `package.json`                | The module the declaration augments: `@comvi/core` when declared, otherwise your binding. |

## What gets generated

`src/locales/en.json` is the `default` namespace and `src/locales/shop/en.json` the `shop`
namespace:

```json title="src/locales/en.json"
{
  "welcome": "Hello, {name}!",
  "terms": "Read the <link>terms</link>.",
  "title": "Comvi"
}
```

```json title="src/locales/shop/en.json"
{
  "cart.items": "{count, plural, one {# item} other {# items}}"
}
```

For an app that depends on `@comvi/react`, `src/types/i18n.d.ts` becomes (byte for byte):

<!-- prettier-ignore -->
```ts title="src/types/i18n.d.ts"
/**
 * Comvi translation catalogs, augmenting '@comvi/react'
 * DO NOT EDIT — this file is generated from your translation schema
 */

import type { Tag } from '@comvi/react';

declare module '@comvi/react' {
  interface Catalogs {
    "default": {
      "terms": { "link": Tag };
      "title": never;
      "welcome": { "name": string | number };
    };
    "shop": {
      "cart.items": { "count": number };
    };
  }
}

export {};
```

`never` means the key takes no parameters. A plain `{name}` takes `string | number`, a `plural`
or `selectordinal` count is a `number`, a `select` takes its options, and a tag is a `Tag` param:
the handler that renders it. `cart.items` is one key, written flat or nested
(`{ "cart": { "items": … } }`), as the runtime reads it.

### How it works

`vite build` generates once and fails the build when it cannot: broken JSON, a param or tag
with a reserved name (an option of `t()` such as `ns`, `locale` or `markers`, the reserved `default`,
a prop of `<T>` such as `i18nKey` or `components`, or `key`/`ref`), or a `package.json` that declares no
Comvi package. `vite dev` follows the catalogs until the server closes: a burst of saves is generated
once, only the namespace that changed is read again (every one after a folder is renamed or moved), a file whose content is unchanged is not
rewritten, and broken JSON is reported once while the previous declaration stays. Writes are
atomic. Two dev servers of one app write the file from one of them.

Messages are read with the scanner `@comvi/core` renders them with, so the types and the
rendered text agree on every message.

## Read next

- [Type safety](https://comvi.io/docs/i18n/type-safety): what the declaration checks, and how it
  reaches `useI18n()`.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the library does not do, such as
  [`{x, number}` in a message](https://comvi.io/docs/i18n/limitations#no-number-date-args), which
  the generator warns about.

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome.
[CONTRIBUTING.md](https://github.com/comvi-io/comvi-js/blob/main/CONTRIBUTING.md) explains the setup
and what CI checks.

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
