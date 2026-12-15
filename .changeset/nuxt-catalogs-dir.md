---
"@comvi/nuxt": patch
---

New option `comvi.catalogs: { dir, fileTemplate? }`: the module finds the JSON catalogs in a directory and loads them itself, so `comvi.i18n.ts` no longer needs one `import()` per locale and namespace. The layout is the one `comvi pull` writes: `<locale>.json` for the `default` namespace, `<namespace>/<locale>.json` for the others, or `fileTemplate`. Each catalog is its own chunk, loaded the first time a page needs it, in the browser, the server render and Nitro routes. The build stops when the directory is missing, holds both `en.json` and `default/en.json`, or lacks a namespace that `comvi.namespaces` names. In `nuxt dev` an added or deleted catalog is picked up without a restart.

A `loader` returned by `comvi.i18n.ts` still wins. The factory now gets a second argument, `{ catalogs }`: the same files keyed as `cdn()`'s `fallback` (`"<locale>"`, `"<locale>:<namespace>"`), so `cdn(url, { fallback: catalogs })` falls back to them. It is `{}` without `comvi.catalogs`.
