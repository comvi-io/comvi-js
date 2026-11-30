---
"@comvi/core": minor
---

`@comvi/core/internal`, the seam the framework packages (`@comvi/react`, `@comvi/vue`, `@comvi/svelte`, `@comvi/solid`, `@comvi/next`, `@comvi/nuxt`) read an instance through, is outside the compatibility promise: it can change in any release, a patch included. An app imports only `@comvi/core` and its public subpaths (`/cdn`, `/format`, `/plugins`, `/ssr`, `/devtools`).
