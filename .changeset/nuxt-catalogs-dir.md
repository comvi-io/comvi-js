---
"@comvi/nuxt": patch
---

New option `comvi.catalogs: { dir, fileTemplate? }`: the module finds the JSON catalogs in a directory and loads them itself, so `comvi.i18n.ts` no longer needs one `import()` per locale and namespace. The layout is the one `comvi pull` writes: `<locale>.json` for the `default` namespace, `<namespace>/<locale>.json` for the others, or `fileTemplate`. A file's locale is matched to `locales` ignoring case and separator (`pt-br.json` is `pt-BR`). Each catalog is its own chunk, loaded the first time a page needs it, in the browser, the server render and Nitro routes. The build stops when the directory is missing or unreadable, when two files are one catalog, when a locale or namespace name contains `:` or a path `#` or `?`, or when `comvi.namespaces` names a namespace no file has; under `nuxt prepare` a missing directory is a warning. In `nuxt dev` an added or deleted catalog is picked up without a restart.

A `loader` returned by `comvi.i18n.ts` still wins. The factory gets a second argument, `{ catalogs }`: the same files keyed as `cdn()`'s `fallback` reads them (`"<locale>:<namespace>"`, `"en:default"` included), so `cdn(url, { fallback: catalogs })` falls back to them whatever its `root`. It is `{}` without `comvi.catalogs`, and optional in the `I18nOptionsFactory` type, so a call with the event alone still type-checks.
