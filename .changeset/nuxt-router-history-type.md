---
"@comvi/nuxt": patch
---

No change in behaviour. The route middleware reads `useRouter().options.history` through its type instead of a cast.
