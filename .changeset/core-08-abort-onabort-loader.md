---
"@comvi/core": patch
---

A loader that assigns `signal.onabort` does not leave promises waiting: the instance listens to the signal with `addEventListener`, so `load(ns)` followed by `destroy()`, a `setLocale()` superseded by another, a `setLocale()` pending at `destroy()` and `ready` at `destroy()` settle whether the loader assigns `onabort`, listens with `addEventListener` or ignores its signal.
