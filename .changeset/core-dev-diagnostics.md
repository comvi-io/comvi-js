---
"@comvi/core": patch
---

Development diagnostics. The default development reporter prints a `load_failed` with its namespace and cause, as `[@comvi/core] load_failed (de, namespace "shop"): 404 shop`, so two namespaces failing in one locale print two different lines.
