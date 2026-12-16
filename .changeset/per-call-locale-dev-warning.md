---
"@comvi/core": patch
---

A development build now warns, once per locale and namespace, when `t(key, { locale })` names a locale whose catalog is not in place and which nothing loads. `t()` reads only catalogs already held, so such a call renders a fallback locale's text or the key. `onError` may still get `missing_key` for a key that no catalog in place has, but nothing reports that the locale's own catalog is missing. The warning names the ways to prepare the catalog: the `messages` and `catalogs` options (under `@comvi/nuxt`, `comvi.messages` for the default namespace only; under `@comvi/next`, neither), `i18n.add()`, or `fallbackLocale` when the instance has a loader. The production build is unchanged.
