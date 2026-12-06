---
"@comvi/next": minor
---

`false`, template hrefs and translated slugs in `pathnames`.

- `"/admin": false` takes a page out of i18n: its folder is outside `src/app/[locale]`, the middleware lets `/admin` through untouched in every mode (no locale, no cookie, no rewrite, no redirect), `/de/admin` is a 404, links to it are `/admin` from every locale, it has no alternates, and a locale switch to it is inert. `"/admin/[[...path]]": false` covers a whole section.
- `"/about": { de: false }` gives a page no German URL: `/de/about` is a 404; on an unprefixed URL a source that chose `de` is skipped once (the same sources in the same order, else the default; nothing suitable is a 404) and nothing is written to the cookie; `getPathname()` returns `""`, `getAlternates()` leaves `de` out, `<Link locale="de">` is inert and `push`/`replace`/`prefetch` do nothing, without a warning. The 404 is Next.js's own not-found route, with status 404 for page loads, RSC requests and prefetches.
- An object href whose `pathname` is a key of `pathnames` with brackets is a template: `<Link href={{ pathname: "/blog/[slug]", params: { slug } }}>`, the same in `useLocalizedRouter()`, `getPathname()` and `getAlternates()`; values are encoded once per segment, and a missing or malformed one throws `param_missing`, `param_value` or `param_kind` in development; a production build writes the URL they make, and `getAlternates()` throws in every build. Any other pathname, brackets included, and a string href stay a concrete path (a development warning for a bracketed pathname that is not a key). Typed hrefs are opt-in: `declare module "@comvi/next" { interface Register { routing: typeof routing } }` makes `pathname` offer the keys and `params` follow the key (required where the key has a required parameter).
- One normalization of an object href for all four APIs: a `?` or `#` in `pathname` is path text and is encoded, and one trailing slash is kept (in `getAlternates()` too); `<Link>`, the router and `getPathname()` leave `query` and `hash` to Next.js.
- `<LocaleParams value={{ en: { slug: "hello" }, de: { slug: "hallo" } }} />` in a page and `useSwitchLocalePath()` (`(locale) => string`, `""` without a URL, the current query and hash kept) give a locale switcher the page's translated slugs; `getAlternates(routing, { locale, href, params })` takes the same map. List every locale. The values belong to the page they are given on (one `<LocaleParams>` per page; of two, the last mounted wins). Unusable values throw in development where they are given; a production build writes the URL they make. The values arrive after hydration, so a switcher's server HTML has the untranslated slug. `<Link href={switchLocalePath(l)} locale={l}>` renders the inert link where the page has no URL in `l` (`href=""` with a `locale`).
- A page that has no URL in the visitor's language does not change their language: the reselection and the page it lands on keep the locale cookie (a navigation from another locale of the same page is a switch and records it).

Migration notes:

- An object href whose `pathname` is a key with brackets is a template and needs `params`.
- `<Link href="/de/artikel/x">`, a path written with a locale's prefix, goes to Next.js as written; write the page's key (`href={{ pathname: "/blog/[slug]", params: { slug: "x" } }}`) with `locale`.
