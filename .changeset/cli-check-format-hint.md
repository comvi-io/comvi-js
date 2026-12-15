---
"@comvi/cli": patch
---

`comvi check` now says how to handle `{x, number}`, `{x, date}` and `{x, time}`: its `unsupported ICU` line adds that the value is formatted in code, with `useFormat()` or `formatNumber()` and `formatDate()` from `@comvi/core/format`. Exit codes are unchanged.
