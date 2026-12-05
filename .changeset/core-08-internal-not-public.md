---
"@comvi/core": minor
---

`@comvi/core/internal`, the seam the framework packages (`@comvi/react`, `@comvi/vue`, `@comvi/svelte`, `@comvi/solid`, `@comvi/next`, `@comvi/nuxt`) read an instance through, is internal: an app never imports it. An app imports only `@comvi/core` and its public subpaths (`/cdn`, `/format`, `/plugins`, `/ssr`, `/devtools`).
