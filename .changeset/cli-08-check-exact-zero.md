---
"@comvi/cli": patch
---

`comvi check` no longer warns `missing-category zero` for Arabic or Welsh when the message has `=0`: a category that selects only one number in the locale's `Intl.PluralRules` (Arabic and Welsh `zero`, for example) counts as written by the exact selector for that number. Latvian `zero`, which also selects 10–20, 30 and so on, is still reported, and so is a category under `offset:`, which picks the category from the value minus the offset.
