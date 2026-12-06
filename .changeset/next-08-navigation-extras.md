---
"@comvi/next": minor
---

`@comvi/next`: `<CanonicalPath />`, `<MapCookieRule />` and `<LocaleParams>` (with `LocaleParamsProps`) come from `@comvi/next/navigation/extras`, which has the same export conditions as `@comvi/next/navigation`. In a development build, importing one of them from `@comvi/next/navigation` gives a function that throws and says to import it from `@comvi/next/navigation/extras`; the production build has no such export. An app that imports none of them ships none. With Turbopack, an app ships only the opt-ins it imports; with webpack, importing any one of them ships all three. `withComvi()` sets no `experimental` option.
