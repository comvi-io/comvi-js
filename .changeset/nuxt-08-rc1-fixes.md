---
"@comvi/nuxt": patch
---

A page `redirect` to a path with a query or a fragment keeps them in each locale's copy of the page: a redirect to `/de?plan=pro#billing` goes to `/en?plan=pro#billing` from the English copy under `localePrefix: "always"`, where it went to the unmatched `/en/de?plan=pro#billing`.
