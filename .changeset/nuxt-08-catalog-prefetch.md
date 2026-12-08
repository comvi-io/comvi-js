---
"@comvi/nuxt": patch
---

In a production build, a loader that imports each catalog (`() => import("./locales/uk.json")`) no longer makes every page download every locale. Nuxt adds a `<link rel="prefetch">` for every file the app loads with `import()`, so a visitor reading English also fetched the Ukrainian and Arabic catalogs. The module now leaves out of those hints every `.json` file the app loads with `import()` and imports nowhere else, the translation catalogs among them, in `comvi.i18n.ts` or in a page. Each such file is still its own chunk and loads when it is first needed. Other dynamic imports keep their hints. This applies to builds with Vite, Nuxt's default builder; dev mode is unchanged.
