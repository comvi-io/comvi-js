---
"@comvi/next": minor
---

**BREAKING** — `@comvi/next`: `<CanonicalPath />`, `<MapCookieRule />` and `<LocaleParams>` (with `LocaleParamsProps`) move from `@comvi/next/navigation` to a new entry, `@comvi/next/navigation/extras`, with the same export conditions. `@comvi/next/navigation` no longer exports them. In a development build, importing one of them from `@comvi/next/navigation` gives a function that throws and says to import it from `@comvi/next/navigation/extras`; the production build has no such export. Before this change, a webpack build sent all three to the browser whenever a Server Component imported `@comvi/next/navigation`, even if the app rendered none of them. Now an app that imports none of them ships none. With Turbopack, an app ships only the opt-ins it imports. With webpack, importing any one of them ships all three (about 140 B gzip in a prefix-only app). `withComvi()` sets no `experimental` option.
