---
"@comvi/core": patch
---

Reading an exact plural selector (`=1`, `=1.5`, `=1e3`) takes time linear in its length, a malformed one (`=111…1x`) included.
