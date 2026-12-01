---
"@comvi/next": minor
"@comvi/nuxt": minor
---

Link and redirect helpers resolve dot segments before anything else: `/..//evil.com`, `/%2e%2e//evil.com` and `{ pathname: "/..//evil.com" }` become `/de/evil.com` in `<Link>`, the router, `getPathname`, `getAlternates`, `redirect` (Next) and `localePath`, `<NuxtLinkLocale>`, the route middleware (Nuxt), never a protocol-relative URL or a path outside the locale's prefix. The `Link` header of `alternateLinks` is sent only while it fits in 4,096 bytes; Nuxt sends it for matched routes only. Next: the middleware drops a client's `x-comvi-locale` on every response it continues; `alternateLinks()` without a usable `origin` and without `domains` throws `link_origin` at creation in production too; a routing 404 decided by the cookie or `Accept-Language` is `Cache-Control: private, no-store`. Nuxt: the payload carries the matched configured domain, never the raw `Host`.
