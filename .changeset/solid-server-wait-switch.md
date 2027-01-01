---
"@comvi/solid": patch
---

A Solid server render whose locale switch fails or is overtaken now waits for the loads that start in its place, as in Vue; it could end with the keys instead of the text.
