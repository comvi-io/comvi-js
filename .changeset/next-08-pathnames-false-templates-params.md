---
"@comvi/next": minor
---

`false`, template hrefs and translated slugs in `pathnames`.

- `"/admin": false` takes a page out of i18n: its folder is outside `src/app/[locale]`, the middleware lets `/admin` through untouched in every mode (no locale, no cookie, no rewrite, no redirect), `/de/admin` is a 404, links to it are `/admin` from every locale, it has no alternates, and a locale switch to it is inert. `"/admin/[[...path]]": false` covers a whole section.
- `"/about": { de: false }` gives a page no German URL: `/de/about` is a 404; on an unprefixed URL a source that chose `de` is skipped once (the same sources in the same order, else the default; nothing suitable is a 404) and nothing is written to the cookie; `getPathname()` returns `""`, `getAlternates()` leaves `de` out, `<Link locale="de">` is inert and `push`/`replace`/`prefetch` do nothing, without a warning. The 404 is Next.js's own not-found route, with status 404 for page loads, RSC requests and prefetches.
- An object href whose `pathname` has brackets names a page by its key: `<Link href={{ pathname: "/blog/[slug]", params: { slug } }}>`, the same in `useLocalizedRouter()`, `getPathname()` and `getAlternates()`; values are encoded once per segment, and a wrong one throws `href_template`, `param_missing`, `param_value` or `param_kind`. A string href stays a concrete path. Typed hrefs are opt-in: `declare module "@comvi/next" { interface Register { routing: typeof routing } }` makes `pathname` offer the keys and `params` follow the key.
- `<LocaleParams value={{ de: { slug: "hallo" } }} />` in a page and `useSwitchLocalePath()` (`(locale) => string`, `""` without a URL) give a locale switcher the page's translated slugs; `getAlternates(routing, { locale, href, params })` takes the same map. The values arrive after hydration, so a switcher's server HTML has the untranslated slug.
