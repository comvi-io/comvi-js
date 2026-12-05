---
"@comvi/svelte": minor
---

`applyHandover(i18n, catalogs)` hands the catalogs of a later server payload to the instance, such as SvelteKit's `data.catalogs` after a client navigation; `catalogs` is an object of namespaces, each an object of locales. Each slot in it replaces the instance's slot whole, the slot rule of `<I18nHandover>` in `@comvi/react`: a key the server no longer has is gone, `null` is a load that failed on the server, and a slot the payload omits is left as it is. It does not switch the locale: the app calls `setLocale()`.
