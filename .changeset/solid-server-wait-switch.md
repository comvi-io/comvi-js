---
"@comvi/solid": patch
---

A Solid server render whose locale switch fails or is overtaken now waits for the catalogs of the locale it renders, as in Vue; it could end with the keys instead of the text.
