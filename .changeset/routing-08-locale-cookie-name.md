---
"@comvi/next": minor
"@comvi/nuxt": minor
---

**BREAKING** — the locale cookie is `comvi_locale` by default in both packages, the name `detect()` and `persist()` of `@comvi/core/plugins` use, where it was `NEXT_LOCALE` in `@comvi/next` and `i18n_locale` in `@comvi/nuxt`. A visitor's stored choice under the old name is not read after the upgrade: the URL, then `Accept-Language`, decide, and the middleware writes `comvi_locale`. To keep the old cookie, name it: `localeCookie: { name: "NEXT_LOCALE" }` in `defineRouting()` / `createMiddleware()` (also the name next-intl writes), `localeCookie: { name: "i18n_locale" }` in the `comvi` options of `nuxt.config`.
