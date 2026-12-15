---
"@comvi/nuxt": patch
---

A custom loader that requests a URL of the app no server route answers, through `event.$fetch` and without the header `x-comvi-catalog: 1`, no longer makes the server render nest page in page. The page rendered for that request loads once; the request of its own loader gets a 404, and the load fails with `load_failed`. With the header the request gets the 404 at once, as before.
