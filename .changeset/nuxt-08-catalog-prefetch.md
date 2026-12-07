---
"@comvi/nuxt": patch
---

In a production build, a loader that imports each catalog (`() => import("./locales/uk.json")`) no longer makes every page download every locale. Nuxt adds a `<link rel="prefetch">` for every dynamic import of the app, so a visitor reading English also fetched the Ukrainian and Arabic catalogs. The module now leaves the `.json` catalogs out of those hints. Each catalog is still its own file and loads when its locale or namespace is first needed. Other dynamic imports keep their hints, and dev mode is unchanged.
