---
"@comvi/cli": patch
---

`comvi typegen --from <dir>` matches `sourceLocale` to the catalogs as `comvi check` does (`pt-BR` reads `pt-br.json`, two matching files are an error naming both), and a directory with no catalog, emptied or moved away, is an error that leaves the declaration as it was instead of writing one with no keys that `--check` then called current. The Vite, Next and Nuxt type generators read catalogs the same way.
