---
"@comvi/nuxt": minor
---

`trailingSlash`, `redirectStatusCode` and layers.

- `comvi.trailingSlash: true` ends every URL the module makes with one `/`: `useLocalePath()`, `useSwitchLocalePath()`, `useLocaleRoute()`, `<NuxtLinkLocale>`, `useRouteConfig()`, canonical and hreflang from `useLocaleHead()`, and every redirect of the route middleware (`/de/ueber-uns/`; a locale's root `/de/`; no slash after a last segment with a dot). `false` writes none; unset keeps the slash as written. The middleware never redirects for a slash alone: `/de/` is no longer redirected to `/de`. With `router.options.strict: true` in nuxt.config, `trailingSlash: true` is a build error (`slash_strict`). Anything but a boolean is `invalid_value`.
- `comvi.redirectStatusCode` (301, 302, 303, 307 or 308; anything else is `invalid_value`) sets the status of a redirect whose locale the URL names (its prefix, or the default an unprefixed path is) and that writes no cookie. Every other routing redirect is 307: a locale from the cookie, a header or the query, a reselection, and a redirect that drops the request's prefix (the named switch). Such a path-locale redirect whose target keeps the prefix no longer writes the cookie on the redirect response: the target page's load does. Redirects were 307 before in every case.
- `comvi.i18n.ts` is looked up in the app's layers (`nuxt.options._layers`, the app first): the first found is the factory; factories are not merged. A list (`comvi.locales`) or a `comvi.pathnames` key set in two layers is a build error (`layer_merge`) naming the layers; a layer's single values merge as Nuxt merges config.
- `localePath("")` is `""` and `localeRoute("")` is `undefined`: `""` is "no URL"; the root is `"/"`.
- A reselection (a page `false` in the locale the cookie or a header chose) matches `Accept-Language` against the locales the page has, through the shared selection.
