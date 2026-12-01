---
"@comvi/nuxt": minor
---

`comvi.pathnames`: localized paths for pages, under `localePrefix: "as-needed"` and `"always"`.

- The key is the page's path as its file names it; a locale's value renames its literal segments (`"/blog/[slug]": { de: "/artikel/[slug]" }`). `[name]`, `[[name]]` and `[...name]` keep their place and name. The module builds the locale routes from the map, case-sensitive, and checks it against the pages at build time: a key with no page, a route name ending in `___<locale>` or `___default`, two pages with one route name, and an `alias` of an unlisted page that matches the map stop the build. A page outside the map that overlaps it is listed by the module itself.
- The route middleware redirects a URL that names a page by its key or by another locale's path once (307) to the page's path in the locale, and to the page that owns the URL (`/de/neu/sale` → `/de/rabatt` when `/news/sale` has its own path).
- The module also stops the build for an alias that matches the map or starts with a locale code, a page outside the map that the module lists and that then breaks a rule (`listed_page`), a page it cannot read as a template beside the map (`unsupported_page`), a root `[[x]].vue`, a `definePageMeta` route field on a Nuxt that does not scan page meta, and `experimental.early404`. Pages it lists are case-sensitive like the map's.
- `useLocalePath()`, `<NuxtLinkLocale>` and `useLocaleRoute()` take the page's own path, a literal path one page has in some locale, or a named route (built from the page, not from the router's localized path); another locale's pattern is not read as that page. `useSwitchLocalePath()` and `useLocaleHead()` read the page on screen by its route and params (each encoded once); an alternate whose path is another page's in that locale is left out.
- A URL that names a page in another spelling (`%6E`, an escape's case), or that vue-router would answer with another page, is redirected to the page's own URL; `/de/` redirects to `/de` with and without a map. A locale outside `locales` given to `useLocalePath()` or `<NuxtLinkLocale locale>` is the default locale.
- The locale cookie is written by the route middleware, after the page is resolved (the plugin no longer writes it). An app without `pathnames` ships no matcher and no route name table.
- Route names come from the module's table: `useLocalePath({ name })` reads a name from its end (`a___b___de` is the page `a___b`).
- `useLocaleHead()` emits no hreflang alternates under `localePrefix: "never"`, where one URL serves every locale; the canonical stays.
- `pathnames` with `localePrefix: "never"` throws "not available yet" until a later 0.8 release.
