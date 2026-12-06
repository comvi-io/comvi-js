---
"@comvi/next": minor
---

`withComvi()` called in a module that `next.config` imports (a shared config) finds the app's directory from the `next` command (`next build apps/web` from the repository root) instead of the working directory, and a `next.config.base.mjs` of a shared package is no longer taken for the app's config. When the routed provider finds no generated routing, `COMVI_ROUTING_PLUGIN` names both causes: no `withComvi()` in `next.config`, or no routing file where `withComvi()` looked, with the `routing` option (an absolute path from a shared module).
