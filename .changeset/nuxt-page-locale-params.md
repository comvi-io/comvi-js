---
"@comvi/nuxt": patch
---

New page meta `definePageMeta({ localeParams })`: a function of the route that returns the page's translated parameter values (`{ de: { slug: "hallo" } }`), or a promise of them. It runs before the page renders, so a language switch in `app.vue` or a layout has the translated URL in the server HTML; with `useLocaleParams()` it has it only after hydration. It works with streaming and `nuxi generate`, and the browser does not call it again at hydration. `useLocaleParams()` works as before, for values only a component knows; a page's `localeParams` wins over it.
