---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

The root re-exports the core's `TranslateFn`, `KeysOf`, `ParamsFor` and `RichParts` (types only), so an app types a wrapper's `t` (`TranslateFn<"shop">`), a key or its params with the package it installed. They are the core's own types. `@comvi/nuxt`'s reports, in the app and in a Nitro route, name `@comvi/nuxt`.
