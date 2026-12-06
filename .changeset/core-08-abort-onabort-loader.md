---
"@comvi/core": patch
---

A loader that assigns `signal.onabort` does not leave promises waiting: the instance listens to the signal with `addEventListener`, so `load(ns)` followed by `destroy()`, a `setLocale()` pending at `destroy()`, `ready` at `destroy()` and a `setLocale()` whose loads a newer switch aborts settle whether the loader assigns `onabort`, listens with `addEventListener` or ignores its signal. A load the newer switch shares stays in flight until it settles.
