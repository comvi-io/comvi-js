---
"@comvi/nuxt": minor
---

**BREAKING** — `@comvi/nuxt` needs Nuxt `^3.10.0 || ^4.0.0` (0.7 took `^3.0.0 || ^4.0.0`): Nuxt 3.10 is the lowest Nuxt whose generated `tsconfig` resolves types with `bundler` by default. TypeScript's `node10` resolution is not supported by any Comvi package: an app that sets `moduleResolution: "node"` does not see the packages' subpath types.
