---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
"@comvi/editor": minor
---

**BREAKING:** The runtime packages and the editor now require Node.js 22 or later, and `@comvi/core` and every binding in an app must be on the same version.

- `engines.node` is `>=22` (0.7: `>=20`). `@comvi/cli` and `@comvi/vite-plugin` already required 22.
- With two copies of `@comvi/core` in an app, nothing fails at import. An error is thrown, in production too, when an instance made by one copy reaches code of the other (a binding, `handover()` or `@comvi/core/format`): `two copies of @comvi/core: <a>, <b>`, with `undefined` for an instance of a core older than 0.8.
- There are no aliases for removed names. [MIGRATION.md](https://github.com/comvi-io/comvi-js/blob/main/MIGRATION.md) lists every removed or renamed name with what to use instead, and [Upgrade to 0.8](https://comvi.io/docs/i18n/guides/upgrade-to-v08) walks through the upgrade.
