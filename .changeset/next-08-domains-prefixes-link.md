---
"@comvi/next": minor
---

Domains, custom prefixes, `prefix_and_default` and the `Link` header.

- `localePrefix: "prefix_and_default"`: the default locale answers with and without its prefix (`/en/about` and `/about` are both pages, `/en/about` records the cookie); links, canonical, hreflang and `x-default` stay unprefixed, and the named switch to the default keeps its prefix without a redirect. `LocalePrefixMode` gains this fourth value: an exhaustive `switch` over it needs the case.
- `localePrefixes: { "en-GB": "/uk" }`: every URL of the locale carries the prefix; the `[locale]` param, the cookie, hreflang and `useLocale()` keep the code; `usePathname()` strips the prefix; `/en-GB/…` goes as written. Errors `prefix_value`, `prefix_taken`.
- `domains` in `defineRouting` with `use: [domains]` (`domains` from `@comvi/next`): the host (`X-Forwarded-Host` only with `trustForwardedHost: true` in `createMiddleware`) scopes detection to the domain's locales; another domain's locale is one 307 to its home, always prefixed, without a cookie; `<Link>`, the router, `useSwitchLocalePath()` stay on the domain when it serves the locale and otherwise give an absolute URL (a plain `<a>`, a full navigation, no cookie); `getPathname()` and `createRedirect()`'s `redirect` take an optional `domain`; `getAlternates()` gives every locale's URL on its home. Errors `domain_entry`, `domain_host`, `domain_duplicate`, `domain_missing`, `domain_default_false`, `use_missing`, `use_place`, and `domain_static` for `output: "export"`.
- `alternateLinks` from `@comvi/next/middleware` (and `/proxy`): `createMiddleware({ ...routing, use: [...(routing.use ?? []), alternateLinks({ origin })] })` adds the `Link` header (absolute, `x-default`, no locale where the page is `false`) to every page the middleware serves; with domains `alternateLinks()`. The header is never built from `Host` or `X-Forwarded-Host` (`link_origin`).
- An app that uses none of these ships none of their code.

Coming from next-intl: `X-Forwarded-Host` is read only with `trustForwardedHost: true`; with domains the `Link` header and `getAlternates()` carry `x-default` (the top default's home); a cross-domain redirect carries the page's localized path in its first response.
