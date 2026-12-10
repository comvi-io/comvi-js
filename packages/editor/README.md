<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/editor</h1>

<p align="center">Edit translations inside your running app: hold Alt, click the text, save to Comvi.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/editor"><img src="https://img.shields.io/npm/v/@comvi/editor?color=blue" alt="npm"></a>
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

<p align="center">
  <a href="https://comvi.io/docs/i18n/plugins/in-context-editor">Documentation</a> · <a href="https://github.com/comvi-io/comvi-js/tree/main/packages/editor">GitHub</a>
</p>

A translator changes a text where it appears on the page, and does not have to find its key in a
list first.

## Turn it on

You do not install this package. Add `devtools()` to the `plugins` of your i18n instance:

```ts title="src/i18n.ts" check=group=editor-readme
import { createI18n, devtools } from "@comvi/vue";

export const i18n = createI18n({ locale: "en", plugins: [devtools()] });
```

`@comvi/react`, `@comvi/svelte` and `@comvi/solid` export `devtools` the same way, and `@comvi/core/devtools`
without a framework. In Next.js pass it to `<I18nClientOptions plugins>` from a `'use client'` module; in
Nuxt import it from `@comvi/nuxt/i18n` and put it in the `plugins` that the factory of
`defineI18nOptions()` returns.

Then, in a Chromium browser:

1. Install the
   [Comvi In-Context Editor](https://chromewebstore.google.com/detail/comvi-in-context-editor/cagnofoiemcjefealefbkccnmcbkilfm)
   extension, version 0.8.0 or later. An older version of the extension cannot drive this editor.
2. Open your app, click the extension's icon and paste an API key of your Comvi project.
3. Press **Enable editor**.

Hold `Alt` (`Option` on macOS) and the translated text lights up with the name of its translation
key. `Alt` + click opens it for editing, and a save goes to your Comvi project.

## What it needs

A [Comvi](https://comvi.io) project, and an API key of that project that is allowed to write
translations. The key goes into the extension, never into your app. The rest of the library works
with no account.

## What it loads, and from where

Your app's bundle holds no editor code. When you press **Enable editor**, `devtools()` adds one
script to the page:

```text
https://cdn.jsdelivr.net/npm/@comvi/editor@<version>/dist/standalone.iife.js
```

The host and the path are fixed in the library. The extension supplies only `<version>`: its build's
exact editor version, such as `0.8.0`. Nothing else in the address can be changed from outside.

Until that click `devtools()` requests nothing, in a development build and in a production build
alike, so a visitor without the extension never gets the script. Without `devtools()` the
extension cannot find the app.

## Read next

- [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor): setup in each
  framework, Content Security Policy, editing and saving.
- [`@comvi/core/devtools`](https://comvi.io/docs/i18n/api/core-devtools): `devtools()` and what it
  puts on the page.
- [Limitations](https://comvi.io/docs/i18n/limitations): what the editor does not do.
- Coming from 0.7: [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
