---
"@comvi/core": patch
---

A development build now warns, once per locale and namespace, when `t(key, { locale })` names a locale whose catalog is not in place and which nothing loads. `t()` reads only catalogs already held, so such a call renders the key (or a fallback locale's text) without any report. The warning names the three ways to prepare the catalog: the `messages` option, `i18n.add()`, or `fallbackLocale`. The production build is unchanged.
