---
"@comvi/vue": patch
"@comvi/solid": patch
"@comvi/svelte": patch
"@comvi/cli": patch
---

Every message of `@comvi/vue`, `@comvi/solid` and `@comvi/svelte` names the package the app installed (`[@comvi/nuxt]` in a Nuxt app). In production, `@comvi/solid`'s hooks outside an `<I18nProvider>` throw `Error` with the message `[@comvi/solid] no provider (no_provider)`, instead of a `TypeError`. Vue's `<T>` keeps a param passed in its own camelized spelling when the hyphenated attribute is given too. `@comvi/cli` escapes bidirectional control characters in what it prints, and escapes what an Error or an object prints, not only strings.
