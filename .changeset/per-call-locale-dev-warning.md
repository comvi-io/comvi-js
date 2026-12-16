---
"@comvi/core": patch
---

A development build now warns, once per locale and namespace, when `t(key, { locale })` names a locale whose catalog is not in place and which nothing loads. `t()` reads only catalogs already held, so such a call renders a fallback locale's text or the key. `onError` may still get `missing_key` for a key that no catalog in place has, but nothing reports that the locale's own catalog is missing. The warning names the ways to prepare the catalog: the `messages` option (`comvi.messages` under `@comvi/nuxt`), the `catalogs` option for a named namespace (not under `@comvi/nuxt` or `@comvi/next`), `i18n.add()`, or `fallbackLocale`. The production build is unchanged.
