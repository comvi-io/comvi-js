---
"@comvi/svelte": minor
---

`applyHandover(i18n, catalogs)` hands a later server payload's catalogs to the instance, such as SvelteKit's `data` after a client navigation. Each slot in the payload replaces the instance's slot whole, as `<I18nHandover>` does in `@comvi/react`: a key the server no longer has is gone, `null` is a load that failed on the server, and a slot the payload omits is left as it is.
