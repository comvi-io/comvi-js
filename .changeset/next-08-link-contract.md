---
"@comvi/next": patch
---

`<Link>`, `useLocalizedRouter()` and `getPathname()` take next-intl's href contract: a key of `pathnames` (or a path without a locale prefix) or `{ pathname, params, query, hash }`; an external, relative or locale-prefixed href goes to Next.js as written (a development warning for another locale's prefix or slug). An object's `query` is formatted by Next.js; template `params` and `<LocaleParams>` values are checked in development only; a `javascript:` href, string or object, renders the inert link. The browser reads a routing table `withComvi()` precomputes, so the routed client bundle is smaller.
