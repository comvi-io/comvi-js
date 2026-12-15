---
"@comvi/nuxt": patch
---

`<NuxtLinkLocale>` still renders the `NuxtLink` your app registers (it imports it from `#components`, as in 0.8.0), so a `NuxtLink` you override is the one inside it. If `nuxt build` fails with `[unimport] failed to find "NuxtLink" imported from "#components"`, your lockfile has unimport 7.2.0, which cannot resolve `#components` imports; update unimport to 7.2.1 or later (unjs/unimport#601).
