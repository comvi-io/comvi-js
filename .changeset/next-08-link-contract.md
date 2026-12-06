---
"@comvi/next": patch
---

`<Link>`, `useLocalizedRouter()` and `getPathname()` take next-intl's href contract: a key of `pathnames` (or a path without a locale prefix) or `{ pathname, params, query, hash }`; an external, relative or locale-prefixed href goes to Next.js as written (a development warning for another locale's prefix or slug). An object's `query` is formatted by Next.js; template `params` and `<LocaleParams>` values are checked in development only; an href whose URL has the scheme `javascript:`, `vbscript:` or `data:` (a string, an object's `href`, or the URL an object without an origin formats to, such as `{ pathname: "javascript:…" }`) renders the inert link, and the router and `getPathname()` give it no URL. The browser reads a routing table `withComvi()` precomputes, so the routed client bundle is smaller.
