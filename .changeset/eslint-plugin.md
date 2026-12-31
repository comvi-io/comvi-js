---
"@comvi/eslint-plugin": patch
---

New package: ESLint rules for apps translated with Comvi, in JSX, Vue templates and Svelte markup. `no-raw-text` reports text that did not go through `t()` or `<T>`. `no-dynamic-keys` reports a translation key put together from parts. `tag-names` reads your catalogs and reports a slot, a snippet or a `components` entry of `<T>` named after no tag of the message, in any language; with `requireAll` it also reports a tag that nothing renders.
