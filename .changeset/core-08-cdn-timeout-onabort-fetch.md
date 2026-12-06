---
"@comvi/core": patch
---

`cdn()` and `api()` time out even when their `fetch` assigns `signal.onabort`, ignores its signal or never answers: the timeout and the caller's abort settle the load themselves. A timeout rejects with the timeout error (`[@comvi/core/cdn] timeout <ms> ms: <url>`, reported as `load_failed`) unless a `fallback` entry supplies the catalog, and `load(ns)` asks again. Without a `store`, the caller's abort rejects with its reason; with one, the shared request goes on for the other callers.
