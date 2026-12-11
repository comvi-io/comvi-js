---
"@comvi/vue": minor
---

**BREAKING:** `@comvi/vue` 0.8.0 is rebuilt on the 0.8 core. `createI18n(options)` from `@comvi/vue` creates the instance and makes it a Vue plugin, and an app imports the core's functions and types from this package. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvivue) for every removed name.

**Breaking changes**

- The peer range is `vue ^3.5.0` (0.7: `^3.0.0`).
- `createI18nFromCore(core)` and `new VueI18n(core)` are `createI18n(options)`; `createApp(App).use(i18n)` stays. `.use(installer)` on the instance is the `loader` and `plugins` options. `VueI18n` is a type only, and `VueI18nOptions` is `I18nOptions`. `I18N_INJECTION_KEY` is removed: use `useI18n()`. The `ssrLocale` option is `createI18n({ ...options, ...handover(i18n) })`.
- The root re-exports the core's functions and types as `@comvi/react` does, without `I18nHandover`; the 0.7 re-exports are gone. The `@comvi/core` 0.8.0 changes apply to all of them.
- `useI18n(ns?)` returns `t`, `T`, `locale`, `dir`, `isReady`, `isLoading`, `isFetching`, `isFallback`, `has`, `setLocale` and `i18n`, each `readonly`; `setLocale` resolves with `Error | undefined`. The other 0.7 members are gone. Formatters are `useFormat()` from `@comvi/vue/format`.
- `locale` is a `Ref<string>`, not a writable computed. Setting it switches the locale; it keeps the old value until the new catalogs are in, and a failed switch is reported to `onError`, never thrown.
- `isLoading` is now `!isReady && isFetching`: use `isFetching` where 0.7 used `isLoading` beside visible text. `useI18n()` observes `default` and the `namespaces` option, `useI18n(ns)` observes `ns`.
- `useI18nLoader()` and `useI18nPlugins()` are removed: use `useI18n(ns)`, `i18n.load(ns)` and the `plugins` option. `UseI18nReturn` is `UseI18n`, `ComponentMap` is `Record<string, TagComponent>`, and `DevtoolsOptions` is removed.
- `<T>` takes params as attributes, not `params`. `fallback` and the default slot as a missing-key fallback are gone: use the `missing` option. `<T ns>` reads a namespace and no longer loads it; load it with `useI18n(ns)`, `i18n.load(ns)` or the `namespaces` option. `{ tag, props }` entries are `{ component, props }`. No attribute falls through on `<T>`: `class` and `style` are message params.
- With generated types, `useI18n<{}, "shop">("shop")` is `useI18n("shop")`, and a misspelt namespace, or `useI18n()` when the types declare no `default` namespace, is a type error. A tag handler annotated `(children: string)` is refused: Vue passes `Children`, and `t()` of a key with tags returns `string | VNodeArrayChildren`.

**New**

- `<T :components>` renders tags by name. A slot of the tag's name receives the tag's text.
- In a server render, `useI18n(ns)` loads its namespace before the component renders, and `handover(i18n)` carries the catalogs to the browser, which hydrates without requesting them. A development build throws when a server render's instance has no `timeZone`.
- `isFallback` from `useI18n()` is `true` when an observed namespace has only a fallback locale's catalog, not one of the locale or its parents.
- `has(key, options?)` from `useI18n(ns)` checks a key in the hook's namespace, as `i18n.has()` does.
