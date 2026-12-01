---
"@comvi/svelte": minor
---

`<T>` keeps a param passed as a value (`count={3}`) when `components` has an entry of the same name, as React, Solid and Vue do; before, the entry replaced the param. A snippet of the tag's name still yields to its `components` entry.
