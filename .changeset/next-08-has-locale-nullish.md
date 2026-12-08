---
"@comvi/next": patch
---

`hasLocale(locales, locale)` takes `string | null | undefined`, so a value from `searchParams.get()` or an optional param needs no cast. `null` and `undefined` give `false`; `true` still narrows the value to one of the locales.
