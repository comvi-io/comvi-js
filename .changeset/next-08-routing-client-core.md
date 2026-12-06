---
"@comvi/next": patch
---

`@comvi/next`: the browser does not bundle the routing engine. `<Link>`, the router, `useSwitchLocalePath()` and `<MapCookieRule />` resolve `pathnames` with a smaller client resolver that reads a table of the map; the middleware and `getAlternates()` keep the engine. The routing module `next build` generates carries that table and not the map.
