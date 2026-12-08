---
"@comvi/next": minor
---

**BREAKING** — `@comvi/next`: with `pathnames`, the map's cookie rule of the routed `<I18nProvider>` is opt-in. `<MapCookieRule />` comes from `@comvi/next/navigation/extras`; render it once under the routed provider, in the `[locale]` layout. It takes effect only while mounted: importing it does nothing, and unmounting it ends it. `<MapCookieRule />` records the locale of a client navigation, with `pathnames`, only where the middleware would; without it every client navigation that lands on another locale's prefixed URL records that locale.

A production build throws routing errors in the browser as their codes, without the development sentence: `useLocalizedRouter()`'s `push`, `replace` or `prefetch` given a locale string as the second argument throws `router_options`.
