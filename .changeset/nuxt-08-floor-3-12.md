---
"@comvi/nuxt": minor
---

**BREAKING** — `@comvi/nuxt` needs Nuxt `^3.12.3 || ^4.0.0` (0.7 took `^3.0.0 || ^4.0.0`): earlier Nuxt 3 releases render no page with a current Rollup (4.22 or newer, which Nitro installs today), and 3.12.0–3.12.2 send a lower-case percent-encoded URL to a double-encoded one. TypeScript's `node10` resolution is not supported by any Comvi package: an app that sets `moduleResolution: "node"` does not see the packages' subpath types.
