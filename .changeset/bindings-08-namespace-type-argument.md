---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

In an app with generated types, a namespace type argument is now the namespace value's own: `useI18n<"shop">()`, `useI18n<"shop">("admin")`, `useI18n<"shop" | "typo">("shop")` and `useI18n<string>()` (React, Vue, Solid, Svelte, a Next Client Component) are type errors, as are the same forms of `getI18n<…>({ ns })` on the Next server and `useTranslation<…>(event, { ns })` in a Nuxt server route. Each typed `t` by one namespace while it read another. Write `useI18n("shop")`, `getI18n({ ns: "shop" })`, `useTranslation(event, { ns: "shop" })`; the type is inferred. `GetI18nOptions<"shop">` and `UseTranslationOptions<"shop">` now require `ns`. A hook namespace that may be `undefined` (`useI18n(props.ns)` with `ns?: "shop"`) reads `default` or `shop`, so its `t` and `<T>` take the keys both have; `getI18n` and `useTranslation` refuse such a value (pass a defined name, or none and `t(key, { ns })`). A union-valued `ns` in `t(key, { ns })` or `<T ns>` (`ns: "shop" | "admin"` from a variable) is refused: the key and its params are checked against one catalog, and which one the call reads is not known — narrow it first, one call per namespace. A wrapper hook types its namespace `N extends NsArg<string>` (exported by every binding, `@comvi/next` and `@comvi/nuxt`) and forwards it: `<N extends NsArg<string>>(ns: N) => useI18n(ns)`. A misspelt namespace — `useI18n("acount")`, `getI18n({ ns: "acount" })`, `useTranslation(event, { ns: "acount" })` — reports one error that lists the declared namespaces (`… is not assignable to … '"default" | "shop"'`). An app without generated types gets no new restriction. Nothing changes at run time.
