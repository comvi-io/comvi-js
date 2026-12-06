---
"@comvi/next": patch
---

`@comvi/next`: when `withComvi()` gives the browser the prefix-only routing core, and a routing with `pathnames` is used in the browser, the app now throws `COMVI_PREFIX_CORE_TABLE`. This happens, for example, with `createGetPathname()` of a second `defineRouting()` in a Client Component. Before, the browser silently returned a URL without the slug, unlike the server, and hydration failed. `next dev` gives the browser the full core, so it now throws the same error in the browser when the app's routing has no `pathnames`, and the page fails in development as it would in production.
