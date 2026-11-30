---
"@comvi/svelte": minor
---

`locale`, `dir`, `isReady`, `isLoading` and `isFetching` of `useI18n()` are typed `readonly`: they are getters, so an assignment such as `r.locale = "de"` did nothing at run time and is now a type error. Switch the locale with `setLocale()`. Nothing changes at run time.
