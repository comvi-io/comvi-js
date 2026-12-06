---
"@comvi/next": patch
---

`@comvi/next`: the browser no longer bundles the routing engine. `<Link>`, the router, `useSwitchLocalePath()` and `<MapCookieRule />` resolve `pathnames` with a smaller client resolver that reads a table of the map; the middleware and `getAlternates()` keep the engine. The routing module `withComvi()` generates carries the map as written and that table.
