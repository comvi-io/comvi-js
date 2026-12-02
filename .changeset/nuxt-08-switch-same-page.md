---
"@comvi/nuxt": patch
---

A switch from a page with translated parameter values (`useLocaleParams`) to its URL in another locale records the locale in the cookie, and so does a switch link after `setLocale()` outside a navigation. A nested layout inside a nested layout keeps the pages it renames under `localePrefix: "never"` and with `comvi.domains`, at any depth. The root exports `UseI18n`, the type of a wrapper's `t`: `UseI18n<"shop">["t"]`.
