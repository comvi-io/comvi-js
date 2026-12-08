---
"@comvi/next": patch
---

The middleware marks a page whose locale depends on the visitor `Cache-Control: private, no-store`, as it already marked its redirects and its own 404 in that case: the locale came from the cookie, `Accept-Language`, the query, a header or `detectLocale`. With the defaults this is `/` only, which is the default locale's page for one visitor and a redirect for another; before, Next.js could serve it with `s-maxage` and a shared cache could give one visitor's language to the next. A URL that names its locale (a prefix, or an unprefixed URL of the default locale under `as-needed`) keeps Next.js's own caching, unless `detectLocale` is set: then every response is private. Under `localePrefix: "never"` with detection on, every page is private.
