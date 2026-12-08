---
"@comvi/vite-plugin": patch
---

On the dev server (Vite 6 or later), a server render now loads the development builds of the Comvi packages. Before, most setups loaded the production core there, so `missing_key`, `load_failed`, the fallback warnings and the development checks (such as `handover()` without `timeZone`) said nothing in the terminal. `comviTypes()` now has the dev server process `@comvi/*` itself on every server environment, and adds the `development` condition for the packages the dev server leaves to Node, so any other package that ships a `development` build loads that build on the dev server too. A config that lists a `@comvi/*` package as external keeps that choice. `vite build` and `vite preview` are unchanged. On Vite 5 the plugin still generates the types; the dev-server part needs Vite 6.
