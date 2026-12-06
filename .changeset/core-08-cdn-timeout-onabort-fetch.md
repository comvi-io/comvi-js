---
"@comvi/core": patch
---

`cdn()` and `api()` enforce their timeout even when `fetch` never settles or assigns `signal.onabort`: unless a stored or bundled catalog answers, the load rejects with `[@comvi/core/cdn] timeout <ms> ms: <url>`, reported as `load_failed`.
