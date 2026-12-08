---
"@comvi/vite-plugin": patch
---

On the dev server, a server render now loads the development builds of the Comvi packages. Before, most setups loaded the production core there, so `missing_key`, `load_failed`, the fallback warnings and the development checks (such as `handover()` without `timeZone`) said nothing in the terminal. `comviTypes()` now has the dev server process `@comvi/*` itself on every server environment; `vite build` is unchanged.
