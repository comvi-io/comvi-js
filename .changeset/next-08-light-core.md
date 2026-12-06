---
"@comvi/next": minor
---

`@comvi/next`: for an app with no `pathnames` entry (`pathnames` absent or `{}`) and no domains, `next build` with `withComvi()` sends a smaller routing core to the browser. Any `pathnames` entry turns this off, including an entry that maps every locale to the page's own path. This works with Turbopack and webpack, on Next 15.5 and 16. The server keeps the full core, and URLs, redirects and links do not change. `next dev` always uses the full core. If the light core is selected and the generated routing still has a pathnames table, the build fails with `COMVI_PREFIX_CORE_TABLE`.
