---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
---

Every member of the object `useI18n()` returns is typed `readonly`: `t`, `T`, `locale`, `dir`, `isReady`, `isLoading`, `isFetching`, `setLocale` and `i18n`. An assignment such as `r.locale = "de"` compiled before: in React it changed a memoized object other renders share, and in Svelte, whose state members are getters, it throws a `TypeError` in strict mode. Switch the locale with `setLocale()` (or Vue's `locale.value`). Nothing changes at run time.
