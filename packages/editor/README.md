<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="420">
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

## What it does

- **Edit in place.** Hold `Alt` (`Option` on macOS), click a translated element, and edit its key
  in a modal ([Use it](#use-it)).
- **Nothing to install in the app.** The app adds `devtools()` to its i18n instance; the Comvi
  browser extension loads the editor ([Set up the app](#set-up-the-app)).
- **No API key in the app.** The key stays in the extension.

`@comvi/editor` is the in-context editor the Comvi browser extension puts on a page: a translator
clicks text the app rendered through `t()` and edits it in place. Saves go to the
[Comvi platform](https://comvi.io). The app does not install this package; it composes
`devtools()` on its instance, and the extension does the rest.

## Set up the app

```ts title="src/i18n.ts"
import { createI18n } from "@comvi/core";
import { devtools } from "@comvi/core/devtools";

export const i18n = createI18n({ locale: "en", plugins: [devtools()] });
```

A framework app imports both names from the package it installed, in one line:
`import { createI18n, devtools } from "@comvi/react"` (or `@comvi/vue`, `@comvi/solid`,
`@comvi/svelte`). `@comvi/next` exports `devtools` for the `plugins` of `<I18nClientOptions>`, and
a Nuxt app imports it from `@comvi/nuxt/i18n` for the `plugins` of `defineI18nOptions`.

`devtools()` loads the editor only when the browser extension asks, so it can stay in the deployed
app. An app that does not want the extension to reach the instance in production adds the plugin
under a development condition. In Vite: `plugins: import.meta.env.DEV ? [devtools()] : []`; in
Next.js `process.env.NODE_ENV === "development"`, in Nuxt `import.meta.dev`. The production bundle
then holds no code of the plugin.

No API key goes into the app: the key stays in the extension.

## Use it

Open the extension on the page and press **Enable editor**.

| Do this                                  | And                                                           |
| ---------------------------------------- | ------------------------------------------------------------- |
| Hold `Alt` (`Option` on macOS) and hover | translated elements light up with an overlay naming their key |
| `Alt` + click a highlighted element      | the edit modal opens on that key; with several keys, pick one |
| `Cmd` or `Ctrl` + `S` in the modal       | saves without closing                                         |
| `Escape`                                 | closes the modal, or warns about unsaved edits                |

## How it works

`devtools()` adds the instance and a handle to the `window.__COMVI__` list. On **Enable editor** the
extension asks the handle to load `dist/standalone.iife.js` of this package from
`https://cdn.jsdelivr.net`, so a Content Security Policy needs that host in `script-src`. The
editor then marks every Comvi instance on the page: each `t()` result carries an invisible frame
naming its instance, namespace and key, and a scanner maps the frames back to keys on the DOM.
Pass `{ markers: false }` to one `t()` call, or `markers={false}` to `<T>`, for a string that is
compared, measured or drawn to a canvas; it is then not editable in context. Markers are not
removed from strings the app sends elsewhere, such as a document title or the clipboard; text
copied from the page into the edit modal has its complete recognised markers removed on save.

Marking starts in the browser when the editor is enabled: a server render never carries a frame.
**Text rendered only by a Next.js Server Component is not editable in context**: the browser never
renders it again, so it gets no frame and clicking it opens nothing. The editor has no key search
either; change such a string in the Comvi platform. Text the same page renders in a Client
Component is marked and editable as usual.

**Disable editor** in the extension re-renders the app's output without frames, and what it renders
after that has none. A string the app kept elsewhere while the editor was on (a `document.title`
set once, a value written to the DOM by hand or copied into a store or an input) keeps its frames
until the app renders it again or the page reloads.

Complete recognised markers are removed from a value on save; natural ZWSP, ZWNJ and ZWJ stay.
A damaged marker (a marked string the app cut, with `slice` for example) is not recognised: text
pasted from it keeps its leftover tag characters, a limit of this version. A key whose name holds
a lone surrogate is read back as U+FFFD.

The extension runs in Chromium, where marked text measures and draws the same as unmarked
text. In WebKit on macOS a frame changes the shaping of the neighbouring glyph during an editing session
and breaks Arabic joining, a known defect; without an editor session no page carries a frame in
any browser.

A save goes to the platform for every language whose text changed in the modal. The page shows the new text at once
in each language whose catalog it has loaded; the others show it once the app loads them from a
catalog that has it. The editor sends no usage context to the platform.

## Read next

- [In-context editor](https://comvi.io/docs/i18n/plugins/in-context-editor): the extension and
  the editor.
- [Devtools API](https://comvi.io/docs/i18n/api/core-devtools): `devtools()` and its handle.
- [Limitations](https://comvi.io/docs/i18n/limitations): the editor's limits in one place, among them
  [Server Component text](https://comvi.io/docs/i18n/limitations#editor-server-components),
  [damaged markers](https://comvi.io/docs/i18n/limitations#editor-damaged-marker) and [WebKit](https://comvi.io/docs/i18n/limitations#editor-webkit).

Coming from 0.7: every renamed or removed name is in [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md).

## Contributing

Bug reports, docs fixes and pull requests are welcome.
[CONTRIBUTING.md](https://github.com/comvi-io/comvi-js/blob/main/CONTRIBUTING.md) explains the setup
and what CI checks.

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
