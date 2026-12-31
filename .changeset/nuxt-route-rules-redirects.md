---
"@comvi/nuxt": patch
---

`routeRules` redirects of old URLs work with `comvi.pathnames`. A redirect from a path under a locale's prefix (`"/de/pricing": { redirect: "/de/preise" }`) stopped `nuxt build` and `nuxt generate` with the error for a page under a locale's prefix, and so did a wildcard redirect that overlaps `pathnames`. A redirect from an unprefixed path (`/old-pricing`) also made `/de/old-pricing` an empty page with status 200; it is a 404 now. A client navigation to a redirected path now goes to the target the rule names, as on the server: a redirect of the module could come first.
