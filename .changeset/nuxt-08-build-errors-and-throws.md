---
"@comvi/nuxt": minor
---

**BREAKING** — what now stops the build or throws, in one list:

- `runtimeConfig.public.comvi` in `nuxt.config` is a build error: the module bakes its options into the build (`#build/comvi.routing`) and reads no runtime config for them.
- A page with a parameter named `locale` (`[locale].vue`, `:locale`) is a build error (`locale_page`): the module reserves the name.
- With `comvi.domains`, a route rule that prerenders or caches a route a page can answer (`routeRules` `prerender`, `swr`, `isr`, `cache`, `static`; `nitro.prerender.routes`; the crawler) is a build error (`domain_shared_render`). A rule for a server route or a path no page matches (`/sitemap.xml`, `/feed.xml`, a module's own paths) stands.
- `useLocaleHead({ baseUrl })` throws: the option is `origin` (or `comvi.alternateLinks: { origin }`); with `comvi.domains` an `origin` is not read, each locale's URLs are on its domain.
- `useTranslation(event)` in a Nitro route throws when a catalog it needs fails to load, instead of rendering what the fallback chain has.
- A route name the router cannot resolve gives no URL (`""`, an inert link) in `useLocalePath()`; so does a locale outside `locales` in `useSwitchLocalePath()` (it gave the default locale's URL).
