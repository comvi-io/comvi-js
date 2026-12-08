---
"@comvi/next": minor
---

`@comvi/next`: `<MapCookieRule />` and `<LocaleParams>` (with `LocaleParamsProps`) come from `@comvi/next/navigation/extras`, which has the same export conditions as `@comvi/next/navigation`. In a development build, importing one of them from `@comvi/next/navigation` gives a function that throws and says to import it from `@comvi/next/navigation/extras`; the production build has no such export. An app that imports neither ships neither. With Turbopack, an app ships only the opt-in it imports; with webpack, importing one of them ships both. `withComvi()` sets no `experimental` option.
