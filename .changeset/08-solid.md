---
"@comvi/solid": minor
---

**BREAKING:** `@comvi/solid` 0.8.0 is rebuilt on the 0.8 core. An app installs `@comvi/solid` alone and imports the core's functions and types from its root. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvisolid) for every removed name.

**Breaking changes**

- The root re-exports the core's functions and types as `@comvi/react` does, without `I18nHandover`; the 0.7 re-exports are gone. The `@comvi/core` 0.8.0 changes apply to all of them.
- The signal factories (`createLocaleSignal`, `createLoadingSignal` and the others) are replaced by the accessors of `useI18n()`. `useI18nInstance()` is `useI18n().i18n`. `useI18nLoader()` and `useI18nPlugins()` are `useI18n(ns)`, `i18n.load(ns)` and the `plugins` option.
- `useI18n(ns?)` returns `t`, `T`, `locale`, `dir`, `isReady`, `isLoading`, `isFetching`, `isFallback`, `has`, `setLocale` and `i18n`, each `readonly`; the state members are accessors, and `setLocale` resolves with `Error | undefined`. The other 0.7 members are gone. Formatters are `useFormat()` from `@comvi/solid/format`.
- `isLoading()` is now `!isReady() && isFetching()`: use `isFetching()` where 0.7 used `isLoading` beside visible text. `useI18n()` observes `default` and the `namespaces` option, `useI18n(ns)` observes `ns`.
- `<I18nProvider>`: `fallback` is `loading`, for the first paint only. `autoInit` and `ssrLocale` are removed, and `onError` is an option of `createI18n()`.
- `<T>` takes params as props, not `params`. `fallback` and children as a fallback are gone: use the `missing` option. `{ tag, props }` entries are `{ component, props }`.
- `UseI18nReturn` is `UseI18n`, `TProps` is removed (derive the props from `TComponent`), `ComponentMap` is `Record<string, TagComponent>`, and `DevtoolsOptions` is removed.
- With generated types, `useI18n<"shop">()` is `useI18n("shop")`, and a misspelt namespace, or `useI18n()` when the types declare no `default` namespace, is a type error. A tag handler annotated `(children: string)` is refused: Solid passes `JSX.Element`.

**New**

- `<T components={{ br: "br" }}>` renders a real `<br>` for an empty tag `<br/>` on the client and the server.
- On a server, a `<Suspense>` boundary above `useI18n(ns)` waits until the namespace's load settles, in `renderToStringAsync` and in a stream. `handover(i18n)` carries the catalogs to the browser, which hydrates without requesting them.
- `isFallback()` from `useI18n()` is `true` when an observed namespace has only a fallback locale's catalog, not one of the locale or its parents.
- `has(key, options?)` from `useI18n(ns)` checks a key in the hook's namespace, as `i18n.has()` does.
- Outside a provider, a production build throws `[@comvi/solid] no provider (no_provider)`; a development build explains the cause.
