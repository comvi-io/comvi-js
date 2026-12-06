---
"@comvi/next": minor
---

**BREAKING** — `@comvi/next`: two browser behaviours of the routed `<I18nProvider>` are opt-in. `<CanonicalPath />` and `<MapCookieRule />` come from `@comvi/next/navigation/extras`; render them once under the routed provider, in the `[locale]` layout. Each takes effect only while mounted: importing one does nothing, and unmounting it ends it. `<CanonicalPath />` puts the public URL back in the address bar after a client navigation lands on a prefix the mode drops (`/en/about` → `/about` under `as-needed`); without it a switch back to a page the tab has already shown can leave the prefixed URL until the next page load. `<MapCookieRule />` records the locale of a client navigation, with `pathnames`, only where the middleware would; without it every client navigation that lands on another locale's prefixed URL records that locale.

A production build throws routing errors in the browser as their codes, without the development sentence: `useLocalizedRouter()`'s `push`, `replace` or `prefetch` given a locale string as the second argument throws `router_options`.
