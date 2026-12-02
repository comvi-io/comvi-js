---
"@comvi/next": minor
---

`trailingSlash`, `redirectStatusCode` and `createRedirect`.

- `defineRouting({ trailingSlash: true })` ends every URL Comvi generates with one `/`: `<Link>`, the router, `getPathname()`, `getAlternates()` and the `Location` of every middleware redirect (`/de/ueber-uns/`; the prefixed root `/de/`; no slash after a last segment with a dot, `/files/a.pdf`). `false` writes none. Unset keeps the slash as written, as before. The middleware never redirects for a slash alone. It must equal next.config's `trailingSlash`, which Next.js applies with its own 308 before the middleware: a difference throws `slash_mismatch` in development and in `next build`.
- `createMiddleware({ ...routing, redirectStatusCode: 308 })` (301, 302, 303, 307 or 308; anything else is `invalid_value`) sets the status of the redirects whose locale comes from the URL path and that write no cookie: a slug to the localized slug, an unprefixed path to its default-locale URL, a slug to a page outside i18n. Every other redirect stays 307: a locale from the cookie, `Accept-Language`, the query or `detectLocale`, a reselection, and a redirect that drops the request's prefix (the named switch, `/en/about` to `/about`). A redirect whose target can depend on the visitor (any redirect once `detectLocale` is set, a locale from the cookie or a header) is 307 with `Cache-Control: private, no-store`. The default is 307, as before.
- `createRedirect(routing)`, from the root's server build, gives `redirect({ href, locale, forcePrefix? }, type?)`: Next.js's `redirect` to the URL `<Link>` gives, for Server Components, Server Actions and Route Handlers. `locale` is required; `forcePrefix` builds the named switch's URL; Next.js adds `basePath`. An href with no URL in that locale, `""` included, throws `no_url`; an unknown locale throws `unknown_locale`. In a Route Handler Next.js adds no `basePath` to a redirect (its own `redirect()` neither); there, return `NextResponse.redirect` with it.
- A reselection (a page `false` in the locale the cookie or a header chose) matches `Accept-Language` against the locales the page has: `{ en: false }` with `en,de;q=0.5` shows German instead of a 404.
- `""` means "no URL" everywhere: `<Link href="">` (and `{ pathname: "" }`) is the inert link with or without `locale`, `push`, `replace` and `prefetch` do nothing, `getPathname({ href: "" })` returns `""` and `redirect` throws `no_url`. `""` is what the path functions return where a page has no URL, so passing it on never yields the home page.

Migration notes:

- `<Link href="">` without `locale` was the current locale's root; it is now the inert link. `getPathname({ href: "" })` was the locale's root; it is now `""`. Write `"/"` for the root.
