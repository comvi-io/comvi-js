---
"@comvi/next": minor
---

`@comvi/next`: for an app with no `pathnames` entry (`pathnames` absent or `{}`) and no domains, `next build` with `withComvi()` sends a smaller routing core to the browser. Any `pathnames` entry turns this off, including an entry that maps every locale to the page's own path. This works with Turbopack and webpack, on Next 15.5 and 16. The server keeps the full core, and URLs, redirects and links do not change. `next dev` always uses the full core. Each build reads the routing config again, so a config that is different in dev and in build takes effect. If the light core is selected and the generated routing still has a pathnames table, the build fails with `COMVI_PREFIX_CORE_TABLE`. For `next build`, the generated routing module keeps only the compiled table and drops the pathnames map: 33,799 → 26,026 B gzip for 300 pages in five locales.
