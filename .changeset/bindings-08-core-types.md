---
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

The root re-exports the core's `KeysOf` and `ParamsFor` (types only), so an app types a key or its params with the package it installed; they are the core's own types. A wrapper's `t` is typed `UseI18n<"shop">["t"]` (`@comvi/nuxt` now exports `UseI18n` too): the binding's own `t`. The core's `TranslateFn` and `RichParts` are not re-exported, since a rich key renders the core's parts through them, not the binding's elements. `@comvi/nuxt`'s reports, in the app and in a Nitro route, name `@comvi/nuxt`.
