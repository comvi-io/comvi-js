---
"@comvi/cli": patch
---

`comvi check` no longer warns `missing-category zero` for Arabic or Welsh when the message has `=0`: a category that selects one number alone in the locale's `Intl.PluralRules` (Arabic, Welsh, Colognian and Langi `zero`) counts as written by the exact selector for that number. Latvian `zero`, which also selects 10–20, 30 and so on, is still reported.
