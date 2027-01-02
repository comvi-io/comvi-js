---
"@comvi/cli": patch
"@comvi/vite-plugin": patch
"@comvi/next": patch
"@comvi/nuxt": patch
---

Every param that any language uses is now required in the generated types. With `Your files` in English and `{formality, select, formal {Ihre} other {Deine}} Dateien` in German, `t()` asks for `formality`; before, the types refused it. **After you regenerate the types, a `t()` call that leaves such a param out is a type error: pass the value.**

- A plain `{count}` in the source that a translation writes as a plural takes a number; written as a select, a string.
- A misspelt param counts too: with `{nmae}` in German where the source has `{name}`, `t()` asks for both until the translation is fixed. `comvi check` fails on the missing `{name}`, so run it before the type check.
- `comvi typegen` from local catalogs and `comvi check` list these params on one line: `Params typed from translations: formality (126 keys: de, fr)`. The JSON report of `comvi check` has them under `translationParams`. They are not findings and do not change the exit code.
- A name that is a select in one language and a plural in another, or a param in one and a tag in another, is an error in `comvi check`: no one value fits both.

`comvi check` also warns about a tag that only a translation has (`addedTag`). With `Or` in English and `Oder <link>weiter</link>` in German, the app shows `Oder weiter` without the link unless the code renders it.
