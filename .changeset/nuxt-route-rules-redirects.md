---
"@comvi/nuxt": patch
---

Redirects of old URLs in Nuxt's `routeRules` work as they are written.

- With `comvi.pathnames` on Nuxt 4, a redirect from a path under a locale's prefix (`"/de/pricing": { redirect: "/de/preise" }`) stopped `nuxt build` and `nuxt generate` with the error for a page under a locale's prefix. A wildcard redirect that overlaps `pathnames` stopped them too. Both build now; a page under a locale's prefix is still an error.
- With `comvi.pathnames` on Nuxt 4, a redirect from `/old-pricing` also made `/de/old-pricing` an empty page with status 200. It is a 404 now.
- A click on a link to a redirected path goes to the rule's target. The module's own redirect could come first and go elsewhere. This holds without `pathnames` too. The app's global middleware now sees the target, not the old path.
- The links of a language switch still work with a rule on a prefix the default locale's pages do not have, such as `/en/**`.
- With `comvi.domains`, a redirect under `/api` no longer stops the build when another `/api` route is cached.
