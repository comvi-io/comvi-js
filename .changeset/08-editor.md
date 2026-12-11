---
"@comvi/editor": minor
---

**BREAKING:** The in-context editor is now `@comvi/editor`, a script that the Comvi browser extension loads. `@comvi/plugin-in-context-editor` gets no 0.8 version. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvieditor-was-comviplugin-in-context-editor) for every removed name.

**Breaking changes**

- Remove `@comvi/plugin-in-context-editor` from the app and add `plugins: [devtools()]` to `createI18n()`. Open the editor with the browser extension. No API key goes into the app.
- `inContextEditor()`, `inContextEditorPlugin()`, the `.use(…)` and npm modes, the production stub, `init()`, `stop()` and the encoder and scanner exports are removed.
- `@comvi/plugin-in-context-editor/standalone` is `@comvi/editor/standalone.iife.js`, which sets `window.ComviInContextEditor` with `activate`, `deactivate`, `isActive` and `version`. `getStatus` is gone; `activate()` and `deactivate()` still dispatch the `comvi-in-context-editor:lifecycle` event on `window`.
- The `collectContext` and `screenGroupResolver` options are removed. The editor collects no usage context.
- The editor needs `devtools()` of `@comvi/core` 0.8 and extension 0.8.0 or later, which speaks protocol 2.

**New**

- Each marked translation names its own instance, namespace and key, so text that ends in zero-width characters (Thai, Persian, emoji sequences) stays editable, and two instances with the same key no longer mix.
- Translations are marked only while an editor session is active. `t(key, { markers: false })` and `<T markers={false}>` leave one message unmarked.
- Text rendered only by a Next.js Server Component is not marked and is not editable in context.

**Fixes**

- The edit modal shows the key's namespace, closes with one Escape while a tooltip is open, keeps its layout on a right-to-left page and with a long key, and shows the platform's message and HTTP status when a save is refused.
