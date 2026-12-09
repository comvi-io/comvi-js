---
"@comvi/vite-plugin": minor
---

**BREAKING:** `@comvi/vite-plugin` 0.8.0 writes the 0.8 `Catalogs` declaration, the same bytes as `comvi typegen`, and loads the development builds of `@comvi/*` on the dev server. See [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md#comvivite-plugin) for every change.

**Breaking changes**

- `comviTypes({ translations, output })` is `comviTypes({ from, out })`. `from` may also name `.comvi/schema.json`.
- `defaultNs` is removed: namespaces are members of `Catalogs`. `strictParams` is removed: every param is required.
- A directory with catalogs of more than one locale needs `sourceLocale`, the locale the types come from.
- A JSON file outside the `fileTemplate` layout is not read (0.7 read it into the default namespace). The default layout also reads a root `<locale>.json` as the namespace `default`.
- The re-exported `EmitOptions`, `KeySchema`, `ProjectSchema` and `SchemaParam` types are removed.
- On the dev server (Vite 6 or later), the plugin loads the development build of `@comvi/*`. An app package that creates the i18n instance and that Vite leaves to Node then gets a "two copies of the core" error, in dev only. If the app or a framework lists that package in `ssr.external`, remove it from there first, then list it in `ssr.noExternal`.
- A param or tag with a reserved name (`ns`, `locale`, `markers`, `default` and the others listed for `comvi typegen`), or a tag with the name of a param of its message, fails generation. Rename it.

**New**

- `vite dev` also regenerates when a folder inside the catalogs directory is renamed or moved, and keeps the previous file when a catalog does not parse. `vite build` fails on a catalogs folder with no catalog. Nested catalogs are read as `@comvi/core` reads them.
- Under Vitest, the plugin writes the declaration once and starts no watcher.
- On `vite dev`, once a server render has imported a catalog through Vite, saving a catalog reloads the page, so a server-rendered page shows the edit. In an app rendered only in the browser, Vite handles the edit as before.
