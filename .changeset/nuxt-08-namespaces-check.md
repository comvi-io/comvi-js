---
"@comvi/nuxt": minor
---

A name in `comvi.namespaces` that the `comvi.types.from` catalogs (a directory of JSON catalogs or a wire schema file) do not have stops the build, with an error that names it and lists the namespaces the catalogs have. Without `comvi.types` the module has no catalog at build time, and there is no check.
