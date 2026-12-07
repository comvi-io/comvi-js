---
"@comvi/nuxt": patch
---

A page `redirect` to a path with a query or a fragment keeps them in each locale's copy of the page: a redirect to `/de?plan=pro#billing` goes to `/en?plan=pro#billing` from the English copy under `localePrefix: "always"`, where it went to the unmatched `/en/de?plan=pro#billing`.

`useLocaleRoute()` returns `undefined` for a path no page matches; it returned a route with no matched records. A catch-all page (`[...slug].vue`) matches every path.
