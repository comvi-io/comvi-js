---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/cli": minor
---

Release-review fixes. `@comvi/next`: an app builds under Next 16 `cacheComponents` (the create-next-app 16 default): the request's instance takes its clock without `Date.now()`, so a relative time rendered on the server is the prerender's time until the page hydrates (`createGetI18n` takes no `now`: it runs once per server, so a server-rendered relative time is the request's time); a client-only hook (`useFormat()`, the routing hooks) imported into a Server Component throws a message that says to add `"use client"` or read with `getI18n()`; plugins are set up before every effect below the provider, layout effects included; each catalog load on the server gets a signal of its own. `cdn()` removes its abort listener when a load settles, so a long-lived signal collects none. Reports name the package the app installed (`[@comvi/react]`, `[@comvi/next]`, …) instead of `[@comvi/core]`. Vue's `<T>` fills a hyphenated parameter (`{first-name}`) as written as well as camelized. The `fallbackLocale` map is read through its own entries only. In development, an `ns` prop on the `<T>` that `useI18n("shop")` returns warns once: only the exported `<T>` takes `ns`. `@comvi/solid` supports Solid `^1.8.0`; its public types name the element through `ReturnType<typeof createComponent>`, identical to `JSX.Element` on Solid 1. `@comvi/core`'s root exports what an app types with (`Catalogs`, `CoreUntypedParams`, `KeysOf`, `NsArg`, `NsName`, `ParamsFor`, `RichParts`, `Tag`, `TagChildren`, `TranslateFn`); the type machinery the bindings' declarations are built from is in `@comvi/core/internal`. `@comvi/react` and `@comvi/next` no longer export `ProviderCatalogs`, which no signature used. `@comvi/cli`: `comvi typegen --watch` exits 4 when its directory cannot be watched, and `WatchOptions.onFatal` hears an `Error`; typegen and the CLI share one rule for which directory or file is a catalog (`.backup/en.json` is none); `typegen --from` with several locales names `--source-locale`.
