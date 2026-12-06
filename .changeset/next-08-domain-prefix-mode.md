---
"@comvi/next": minor
---

A domain's own `localePrefix`, and `getPathname({ forcePrefix })`.

- `domains: [{ domain, defaultLocale, locales, localePrefix }]`: the domain's mode replaces the routing's on that domain, as next-intl's per-domain `localePrefix` does. It decides the middleware's redirects, rewrites and cookie on the domain's host, and every URL whose destination is that domain: `<Link>`, the router, `useSwitchLocalePath()`, `getPathname()`, `redirect()`, `getAlternates()` and the `Link` header. A URL to a `"never"` domain carries the locale's prefix; the destination records the locale and drops it. A page outside i18n (`pathnames: { "/admin": false }`) carries none in any mode: its one URL, which the destination serves. Under a domain's `"never"`, a localized slug names its locale when it is the only one of the domain's locales that uses it. `localePrefixes` stay the routing's. A value outside the four modes is `invalid_value`. The browser learns each domain's mode from the server `<I18nProvider>`'s destination table: an app without domains ships none of it.
- `getPathname({ href, locale, forcePrefix: true })` returns the named switch's URL (`/en/about` for the default locale too), the one `redirect({ forcePrefix: true })` goes to. `forcePrefix: false` is the same as leaving it out.

Coming from next-intl: `forcePrefix: false` does not remove a prefix the mode requires, and a page outside i18n has no `forcePrefix` URL (`""`).
