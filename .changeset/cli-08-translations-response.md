---
"@comvi/cli": patch
---

`comvi pull`, `push` and `translate` check the whole translations answer before they plan anything from it: locale names are strings, every namespace and locale level is an object and every value a string. An answer with a `null` catalog used to be read as an empty one, and `pull` wrote `{}` over a good local file and exited `0`; it now exits `2` and leaves the files as they were.
