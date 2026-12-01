---
"@comvi/nuxt": minor
---

Routing: four new `comvi` options. `localePrefix: "prefix-and-default"` answers the default
locale with and without its prefix (`/en/about` is 200; links, canonical and hreflang stay
`/about`). `localePrefixes: { "en-GB": "/uk" }` gives a locale a custom URL prefix; the cookie,
hreflang and route names keep the code. `domains: [{ domain, defaultLocale, locales }]` serves
locales on their own domains: a link to a locale on another domain is absolute on its home, a
request for it is one 307 there, and canonical and hreflang name each locale's home;
`trustForwardedHost` reads `X-Forwarded-Host`. `alternateLinks` sets a `Link` header of the
alternates on page responses (`{ origin }` without domains, `true` with them). The code of
`domains` and `alternateLinks` is in the build only when the key is set. `nuxt generate` with
`domains` is a build error.
