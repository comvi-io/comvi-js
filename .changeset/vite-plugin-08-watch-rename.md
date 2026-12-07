---
"@comvi/vite-plugin": patch
"@comvi/cli": patch
---

`vite dev` with `comviTypes()` and `comvi typegen --watch` regenerate the declaration when a folder inside the catalogs directory is renamed or moved (`locales/shop` → `locales/store`): the change named the folder and no catalog file, and was ignored until the next catalog edit.
