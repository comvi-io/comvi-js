---
"@comvi/nuxt": patch
---

Apps on unimport 7.2.0 can build again. That release cannot resolve a `#components` import inside a module's runtime file, so `nuxt build` failed with `[unimport] failed to find "NuxtLink" imported from "#components"` in every app that installed `@comvi/nuxt` 0.8.0. `<NuxtLinkLocale>` now imports `NuxtLink` from `#app/components/nuxt-link`, Nuxt's own component. An app that registers its own `NuxtLink` over Nuxt's (a `components/NuxtLink.vue` or a component of higher priority) no longer has it rendered inside `<NuxtLinkLocale>`; wrap that component around `useLocalePath()` instead.
