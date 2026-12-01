---
"@comvi/nuxt": minor
---

`comvi.pathnames`: localized paths for pages, under `localePrefix: "as-needed"` and `"always"`.

- The key is the page's path as its file names it; a locale's value renames its literal segments (`"/blog/[slug]": { de: "/artikel/[slug]" }`). `[name]`, `[[name]]` and `[...name]` keep their place and name. The module builds the locale routes from the map, case-sensitive, and checks it against the pages at build time: a key with no page, a route name ending in `___<locale>` or `___default`, two pages with one route name, and an `alias` of an unlisted page that matches the map stop the build. A page outside the map that overlaps it is listed by the module itself.
- The route middleware redirects a URL that names a page by its key or by another locale's path once (307) to the page's path in the locale, and to the page that owns the URL (`/de/neu/sale` → `/de/rabatt` when `/news/sale` has its own path).
- `useLocalePath()`, `<NuxtLinkLocale>` and `useLocaleRoute()` take the page's path in any locale or a named route; `useSwitchLocalePath()` and `useLocaleHead()` read the page on screen by its route and params.
- Route names come from the module's table: `useLocalePath({ name })` reads a name from its end (`a___b___de` is the page `a___b`).
- `useLocaleHead()` emits no hreflang alternates under `localePrefix: "never"`, where one URL serves every locale; the canonical stays.
- `pathnames` with `localePrefix: "never"` throws "not available yet" until a later 0.8 release.
