---
"@comvi/nuxt": minor
---

**BREAKING** — `@comvi/nuxt` exports two entry points only: the module (`@comvi/nuxt`) and the runtime entry for `comvi.i18n.ts` (`@comvi/nuxt/i18n`). The `./runtime/*` export is removed: no file under `@comvi/nuxt/runtime/` (the composables, components, plugin, middleware and Nitro files, the internal utilities, the vendored routing code, `runtime/i18n.js`) can be imported any more, and importing one fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Nuxt is unaffected: the module registers those files with Nuxt by absolute path, and an app gets the composables and components as auto-imports.
