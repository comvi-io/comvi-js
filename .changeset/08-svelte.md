---
"@comvi/svelte": minor
---

**BREAKING:** `@comvi/svelte` 0.8.0 is rebuilt on the 0.8 core with runes. An app installs `@comvi/svelte` alone and imports the core's functions and types from its root. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvisvelte) for every removed name.

**Breaking changes**

- The peer range is `svelte ^5.14.3` (0.7: `^5.3.0`). Svelte 5.3.0 to 5.14.2 do not compile `<T>` on a fresh install. `esm-env` is a new dependency.
- The root re-exports the core's functions and types as `@comvi/react` does, without `I18nHandover`; the 0.7 re-exports are gone. The `@comvi/core` 0.8.0 changes apply to all of them.
- `setI18nContext(i18n, options)` is `setI18n(i18n)`. It starts nothing: `await i18n.ready` before `mount()`, or read `isReady`.
- Runes replace stores. The store factories (`createLocaleStore` and the others) are gone, and `{$t("hi")}` is `{t("hi")}`. The state members of `useI18n()` are getters: read them through the object (`r.locale`).
- `useI18n(ns?)` returns `t`, `T`, `locale`, `dir`, `isReady`, `isLoading`, `isFetching`, `isFallback`, `has`, `setLocale` and `i18n`, each `readonly`; `setLocale` resolves with `Error | undefined`. The other 0.7 members are gone. `useI18nInstance()` is `useI18n().i18n`, and `useI18nLoader()` and `useI18nPlugins()` are `useI18n(ns)`, `i18n.load(ns)` and the `plugins` option.
- `isLoading` is now `!isReady && isFetching`: use `isFetching` where 0.7 used `isLoading` beside visible text. `useI18n()` observes `default` and the `namespaces` option, `useI18n(ns)` observes `ns`.
- `@comvi/svelte/format` exports `useFormat()` in place of the four format functions; the formatters come from the root.
- `t()` always returns a string, and a tag handler of `t()` gets the tag's text, `(text) => …`. With generated types, `t()` of a key whose message has tags is a type error: render it with `<T>` and `components` or a snippet named after the tag.
- `<T>` takes no handler props. `b={(c) => …}` becomes `{#snippet b(children)}…{/snippet}`, or a `components` entry for markup. `<T>` takes params as props, not `params`. `fallback` and fallback children are gone: use the `missing` option. `{ tag, props }` entries are `{ component, props }`.
- `UseI18nReturn` is `UseI18n`, `TProps` is removed (derive the props from `TComponent`), `ComponentMap` is `Record<string, TagComponent>`; the Svelte translation function types and `DevtoolsOptions` are removed.
- With generated types, `useI18n<{}, "shop">("shop")` is `useI18n("shop")`, and a misspelt namespace, or `useI18n()` when the types declare no `default` namespace, is a type error.

**New**

- `applyHandover(i18n, catalogs)` hands the catalogs of a later server payload to the instance, such as the catalogs of a later client navigation. `handover(i18n)` returns what a server render hands the browser.
- `<T components>` renders nested tags, and `<T components={{ br: "br" }}>` renders a real `<br>` on the client and the server.
- `isFallback` from `useI18n()` is `true` when an observed namespace has only a fallback locale's catalog, not one of the locale or its parents.
- `has(key, options?)` from `useI18n(ns)` checks a key in the hook's namespace, as `i18n.has()` does.
- On the dev server, a server render that loads the production build of `@comvi/core` warns that the development reports are off and names the `ssr.noExternal` fix.
