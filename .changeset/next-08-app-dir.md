---
"@comvi/next": minor
---

`withComvi()` takes the app's directory from the `next` command: the directory it names (`next build apps/web` from the repository root), or the working directory. This holds even when `withComvi()` is called in a shared config module, including one named `next.config.mjs` that the app's own config re-exports. The value of an option is never read as the directory (`--dist-dir out`, `-H host`, `--inspect 9229`), and worker processes started by `next build` use the same directory. A `next.config.base.mjs` of a shared package is no longer taken for the app's config. When the routed provider finds no generated routing, `COMVI_ROUTING_PLUGIN` names both causes: there is no `withComvi()` in `next.config`, or there is no routing file where `withComvi()` looked. In the second case, set the `routing` option (an absolute path from a shared module).
