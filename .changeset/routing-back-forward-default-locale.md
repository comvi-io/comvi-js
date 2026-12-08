---
"@comvi/nuxt": patch
"@comvi/next": patch
---

Back and Forward in the browser from another locale's page to a URL of the default locale without a prefix (under `as-needed` and `prefix-and-default`) now record the default locale in the cookie, however that page was first opened, as Back and Forward to another locale's prefixed URL already did. Before, the cookie kept the locale of the page left, so a later visit to `/` opened that locale while the visitor had last seen the default one. A plain link to a URL without a prefix still records nothing.
