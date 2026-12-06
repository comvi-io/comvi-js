---
"@comvi/next": minor
"@comvi/nuxt": minor
---

**BREAKING** — Locale routing follows one contract in both packages.

- `localeDetection.redirectOn: "root" | "all"`, default `"root"`: under `localePrefix: "as-needed"` the cookie and `Accept-Language` act on `/` only, and `/about` is the default locale's URL and shows it (Next redirected `/about` by the cookie before; write `redirectOn: "all"` for that). A response for such a URL writes no cookie. A `query` source in `order` can choose the locale on every unprefixed path; a locale prefix in the path wins over it, and in Next a `detectLocale` result wins over both.
- A switch to another locale (`<Link locale>`, `push(href, { locale })`, `useSwitchLocalePath()`, `<NuxtLinkLocale locale>`) always goes to that locale's prefixed URL, the default locale's included: `useSwitchLocalePath()("en")` returns `/en/about` from another locale, which records the cookie and redirects to `/about`. For the locale on screen it returns the public path.
- Nuxt's redirects default to 307 too (0.7: 302).
- Unknown options are errors, at the top level and inside `localeCookie` and `localeDetection`, in both packages; `localePrefix` and `redirectOn` outside their values are errors. In Next, a development build refuses `alternateLinks: true` and points to `use`.
- `pathnames` is checked (Next: by `defineRouting` during `next build` and in development; nothing is checked at production runtime): a key or value with a trailing slash, `?`, `#`, `%`, `//`, `(`, `)`, `:`, `*`, a locale code as its first segment, an unknown locale, or a path two pages share in one locale throws and names it. Write slugs as readable text (`/über-uns`); links and redirects carry them encoded, and an encoded request matches them. A path that is one locale's slug of a page resolves to that page first (`/fr/info` no longer resolves to the page whose `de` slug is `/info`).
- `@comvi/next`: `defineRouting` returns `Routing<T, P>`, which `createGetPathname` and `getAlternates` take; `useLocalizedRouter()`'s `push`, `replace` and `prefetch` take an options object (`push(href, { locale, scroll })`); the positional locale throws and names the new form.
- `@comvi/nuxt`: an array or `pathnames` key set in two layers is a build error (`layer_merge`); `useLocaleHead()` puts `app.baseURL` between the origin and the path.
