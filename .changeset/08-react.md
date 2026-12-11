---
"@comvi/react": minor
---

**BREAKING:** `@comvi/react` 0.8.0 is rebuilt on the 0.8 core. An app installs `@comvi/react` alone and imports the core's functions and types from its root. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvireact) for every removed name.

**Breaking changes**

- The root exports `createI18n`, `negotiate`, `cdn`, `api`, `createCatalogStore`, `detect`, `persist`, `devtools`, `handover`, the formatters and their types. The 0.7 re-exports, `icuCompiler`, `loader`, `attachLoader`, `plugins` and `definePlugin` included, are gone. The `@comvi/core` 0.8.0 changes apply to everything the root re-exports.
- `TranslateFn` and `RichParts` are not re-exported. Type a wrapper's `t` as `UseI18n<NS>["t"]`. `@comvi/react/internal` is for `@comvi/next` only.
- `<I18nProvider>`: `fallback` is `loading` (or `suspense`), and it gates the first paint only. `autoInit` is removed. `ssrLocale`, `targetLocale` and `messages` are replaced by `<I18nHandover catalogs locale>` or `createI18n({ ...options, ...handover(i18n) })`.
- `useI18n(ns?)` returns `t`, `T`, `locale`, `dir`, `isReady`, `isLoading`, `isFetching`, `isFallback`, `has`, `setLocale` and `i18n`, each `readonly`. The other 0.7 members are gone: call instance methods through `i18n` and formatters through `useFormat()`.
- `isLoading` is now `!isReady && isFetching`, the placeholder test: use `isFetching` where 0.7 used `isLoading` beside visible text. `useI18n()` observes `default` and the `namespaces` option, `useI18n(ns)` observes `ns`.
- Hooks. `useI18nInstance()` is `useI18n().i18n`. `useI18nLoader()` and `useI18nPlugins()` are `useI18n(ns)` and `i18n.load(ns)`. `useSetLocaleTransition()` is `isFetching` with React's `startTransition`. `useIsLoading()` is `useI18n().isLoading`. `useFormatters()` is `useFormat()` from `@comvi/react/format`, with `number`, `date`, `currency` and `relative` in place of the four `format*` methods, and new `dateRange`, `list` and `displayName`; `relative` takes a date and defaults to `numeric: "auto"`.
- Types. `UseI18nReturn` is `UseI18n`, `TProps` is removed (derive the props from `TComponent`), `ComponentMap` is `Record<string, TagComponent>`, and `DevtoolsOptions` is removed. `I18n` is a type only.
- `<T>` takes params as props, `<T i18nKey="k" name="Ada" />`, not `params`. `<T fallback>` and children as a missing-key fallback are gone: use the `missing` option. A `components` entry is a tag name, a component or `{ component, props }`, not an element or `{ tag, props }`.
- With generated types, `useI18n<{}, "shop">("shop")` is `useI18n("shop")`, and a misspelt namespace, or `useI18n()` when the types declare no `default` namespace, is a type error. A tag handler annotated `(children: string)` is refused: React passes a node.
- `setLocale` from `useI18n()` resolves with `Error | undefined`.

**New**

- `<I18nHandover catalogs locale>` hands a later server payload to the instance at commit.
- `<T components={{ b: "strong", br: "br" }}>` renders tags by name without a handler. A `br` whose tag holds text in the message (`<br>x</br>`) renders `<br>`, then that text after it, instead of failing the render.
- `isFallback` from `useI18n()` is `true` when an observed namespace has only a fallback locale's catalog, not one of the locale or its parents.
- `has(key, options?)` from `useI18n(ns)` checks a key in the hook's namespace against what the render shows, so it agrees with `t` below an `<I18nHandover>`, on the server too.
- Outside a provider, a production build throws `[@comvi/react] two copies? (no_provider)`. A development build explains the cause, including a second copy of the package.
