---
"@comvi/next": patch
---

`@comvi/next`: when `withComvi()` gives the browser the prefix-only routing core and a routing with `pathnames` is used in the browser, the app throws `COMVI_PREFIX_CORE_TABLE`. This happens, for example, with `createGetPathname()` of a second `defineRouting()` in a Client Component. `next dev` gives the browser the full core, and it throws the same error there when the app's routing has no `pathnames`, so the page fails in development as it does in production.
