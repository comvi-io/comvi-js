---
"@comvi/nuxt": minor
---

**BREAKING** — a locale object's `iso` is `language`, the name @nuxtjs/i18n uses: `locales: [{ code: "de", language: "de-DE" }]`. It is what `<html lang>` and `og:locale` print, and what `dir` is derived from when the object declares none; without it they use the code. `hreflang` is the locale's code. `iso` is a type error, and `nuxt build` / `nuxt dev` stop with `` `comvi.locales[1].iso` is not an option: use `comvi.locales[1].language`. ``
