---
"@comvi/core": patch
---

In development, the error for an instance read by another copy of the same core version now says that two copies of the core are loaded, and how to load one on a dev server that leaves the package importing `@comvi/core` to Node: `NODE_OPTIONS=--conditions=development`, or that package in `ssr.noExternal`. Production builds are unchanged.
