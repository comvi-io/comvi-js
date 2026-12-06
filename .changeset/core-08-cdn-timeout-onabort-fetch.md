---
"@comvi/core": patch
---

`cdn()` and `api()` time out even when their `fetch` assigns `signal.onabort` and never answers: the timeout and the caller's abort settle the load themselves. It rejects with the timeout error (`[@comvi/core/cdn] timeout <ms> ms: <url>`, reported as `load_failed`) whether the `fetch` assigns `onabort`, listens with `addEventListener` or ignores its signal, and `load(ns)` asks again.
