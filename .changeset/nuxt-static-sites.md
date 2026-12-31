---
"@comvi/nuxt": patch
---

A site from `nuxt generate` opens in the visitor's language and answers its old addresses.

- The first visit to `/` goes to the visitor's language, as on a server: a German browser gets `/de`. It follows `localeDetection`, and `localeDetection: false` turns it off. Only `/` does this. The root page has a small inline script for it; the browser bundle does not grow.
- With `comvi.pathnames`, the old address of a translated page (`/de/pricing` where German has `/preise`) goes to the page. It was a 404.
- Under `localePrefix: "always"`, `/` goes to the default locale. It was a 404.
- A switch link to the default locale opened in a new tab (`/en/about` under `as-needed`) records the choice.

An app with a server does not change.
