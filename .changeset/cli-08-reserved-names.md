---
"@comvi/cli": minor
"@comvi/next": minor
"@comvi/nuxt": minor
"@comvi/vite-plugin": minor
---

**BREAKING** — One list of reserved names for `t()` and `<T>`, a portability rule: a message works the same through both. A message param or tag may not be named `ns`, `locale` or `markers` (options of `t()`: a value given for the message is read as the option too), `default` (reserved), `i18nKey`, `i18n-key` or `components` (props of `<T>`), or `key`, `ref`, `ref_for`, `ref_key` or an `onVnode…` hook (taken by React and Vue on `<T>`). An app that only calls `t()` is affected too: `t("k", { key: "K" })` renders `{key}`, but `<T>` could not pass it. `comvi typegen`, `@comvi/vite-plugin` and the typed builds of `@comvi/next` and `@comvi/nuxt` refuse a message that uses one, naming the namespace, the key, the param or tag and the fix (rename it); `comvi check` reports it as an error in the source and in every target's own messages, tags and keys the source lacks included (`reserved name  de:k  key: …`, one reason for each name; `--format json`: `reserved: [{ key, names }]` in the source and each locale report, and `summary.reserved`). The type generators check the declaration they emit, where a key's types come from the source locale when it has the key; `comvi check` checks each translation.
