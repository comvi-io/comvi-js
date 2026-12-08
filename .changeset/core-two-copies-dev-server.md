---
"@comvi/core": patch
---

In development, the error for an instance read by another copy of the same core version now says that two copies of the core are loaded, and how to load one on a dev server that leaves the package importing `@comvi/core` to Node: list that package in `ssr.noExternal`; where `@comvi/core` itself is left to Node too, `NODE_OPTIONS=--conditions=development` also works. Production builds are unchanged.
