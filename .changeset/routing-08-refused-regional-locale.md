---
"@comvi/next": patch
"@comvi/nuxt": patch
---

A locale the `Accept-Language` header refuses with `q=0` is no longer chosen through a broader range. With the locales `de`, `en-US` and `en-GB`, the header `en, en-US;q=0, de;q=0.5` selects `en-GB`, where 0.7 selected `en-US`.
