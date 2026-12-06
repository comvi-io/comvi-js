---
"@comvi/next": patch
---

`@comvi/next`: the browser no longer bundles the routing engine. `<Link>`, the router, `useSwitchLocalePath()` and `<MapCookieRule />` resolve `pathnames` with a smaller client resolver that gives the same URLs; the middleware and `getAlternates()` keep the engine. The routing module `withComvi()` generates carries the map as written.
