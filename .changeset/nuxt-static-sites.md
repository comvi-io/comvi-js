---
"@comvi/nuxt": patch
---

A site from `nuxt generate`, and an app with `ssr: false`, open in the visitor's language.

- The first visit to `/` goes to the visitor's language, as on a server with `ssr`: a German browser gets `/de`. It follows `localeDetection`, and `localeDetection: false` turns it off. Only `/` does this. The page has a small inline script for it; the browser bundle does not grow.
- In a generated site with `comvi.pathnames`, the old address of a translated page (`/de/pricing` where German has `/preise`) goes to the page. It was a 404.
- In a generated site with `localePrefix: "always"`, `/` goes to the default locale. It was a 404.
- A switch link to the default locale opened in a new tab (`/en/about` under `as-needed`) records the choice, in a generated site and with `ssr: false`. With `ssr: false` and `localePrefix: "never"` every switch link does.

A server build with `ssr` does not change.
