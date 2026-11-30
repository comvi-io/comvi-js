---
"@comvi/cli": minor
"@comvi/next": minor
"@comvi/nuxt": minor
"@comvi/vite-plugin": minor
---

**BREAKING** — One list of reserved names for `t()` and `<T>` (COM-214). A message param or tag may not be named `ns`, `locale`, `markers` or `default` (options of `t()`; `default` is kept for a default text), `i18nKey`, `i18n-key` or `components` (props of `<T>`), or `key`, `ref`, `ref_for`, `ref_key` or an `onVnode…` hook (taken by React and Vue on `<T>`): such a param never receives a value. `comvi typegen` and `@comvi/vite-plugin` refuse a message that uses one, naming the namespace, the key, the param or tag and the fix (rename it); `comvi check` reports it as an error in the source and in every target's own messages, tags and keys the source lacks included (`reserved name  de:k  key: …`; `--format json`: `reserved: [{ key, names }]` in the source and each locale report, and `summary.reserved`).
