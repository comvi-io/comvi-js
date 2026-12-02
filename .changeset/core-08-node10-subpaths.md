---
"@comvi/core": patch
---

The subpaths (`/cdn`, `/plugins`, `/format`, `/devtools`, `/ssr`, `/internal`) resolve their types under TypeScript's `node10` resolution too (`typesVersions`), so a Nuxt 3.7–3.9 app, which resolves with `node10` by default, type-checks `@comvi/nuxt`'s declarations.
