---
"@comvi/nuxt": minor
---

**BREAKING** — what now stops the build or throws, in one list:

- `runtimeConfig.public.comvi` in `nuxt.config` is a build error: the module bakes its options into the build (`#build/comvi.routing`) and reads no runtime config for them.
- A page with a parameter named `locale` (`[locale].vue`, `:locale`) is a build error (`locale_page`): the module reserves the name.
- With `comvi.domains`, a route rule that prerenders or caches a route a page can answer (`routeRules` `prerender`, `swr`, `isr`, `cache`, `static`; `nitro.prerender.routes`; the crawler) is a build error (`domain_shared_render`). Under domains such a rule stands only on a path whose first segment, as written, is exactly `api` or starts with `_` (`/api/**`, `/_nuxt/**`), and only when no page's path or alias begins with that segment. A server handler no longer exempts a rule: a build with a cache rule on a handler's path elsewhere (`/sitemap.xml`, `/feed.xml`) now fails; move the route under `/api/` or `/_…/`, or drop the rule. A page whose first segment is dynamic (`[slug].vue`, `[...slug].vue`, `[[lang]]/…`), or pages switched off, takes the exemption away entirely: cache inside the handler instead (`defineCachedEventHandler`); the final page records are read after every module's `pages:resolved` (Nuxt 3.14 and later).
- `useLocaleHead({ baseUrl })` throws: the option is `origin` (or `comvi.alternateLinks: { origin }`); with `comvi.domains` an `origin` is not read, each locale's URLs are on its domain.
- `useTranslation(event)` in a Nitro route throws when a catalog it needs fails to load, instead of rendering what the fallback chain has.
- A route name the router cannot resolve gives no URL (`""`, an inert link) in `useLocalePath()`; so does a locale outside `locales` in `useSwitchLocalePath()` (it gave the default locale's URL).
