---
"@comvi/nuxt": minor
---

**BREAKING** — The `./runtime/*` export is narrowed to the files the module registers with Nuxt: `./runtime/plugin.js`, `./runtime/components/*`, `./runtime/composables/*`, `./runtime/middleware/*` and `./runtime/server/*`. The vendored routing code (`runtime/_vendor/*`), the internal `runtime/utils/*` and `runtime/i18n.js` (use `@comvi/nuxt/i18n`) no longer resolve from outside the package. Everything under `@comvi/nuxt/runtime/` is outside the compatibility promise: an app imports the module from the root and its runtime options from `@comvi/nuxt/i18n`, and gets the composables and components as auto-imports.
