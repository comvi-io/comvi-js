---
"@comvi/vite-plugin": patch
"@comvi/nuxt": patch
"@comvi/core": patch
---

On `vite dev` with `comviTypes()`, and on `nuxt dev` with `comvi.catalogs`, saving a catalog puts the new texts on the open page in place. The page used to reload, and what was typed into a form was lost.

- The next server render has the edit too, so a manual reload shows the same text.
- A key removed from the file becomes a missing key. A file that does not parse no longer breaks the open page, and a save of a catalog the page has not loaded does not touch it.
- The page still reloads when it has messages that are not in the catalog files as they are, for example when a loader changes them, and when it has no i18n instance. The README of `@comvi/vite-plugin` ("Editing a catalog on the dev server") lists the cases.

Update `@comvi/core` or your binding together with the plugin: with an older core the page reloads on every save. Production builds are unchanged.
