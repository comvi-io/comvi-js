---
"@comvi/cli": patch
"@comvi/vite-plugin": patch
"@comvi/next": patch
"@comvi/nuxt": patch
---

A param that only a translation has, a plain `{x}` or a `select`, `plural` or `selectordinal`, is now a required param of the key. With `Your files` in English and `{formality, select, formal {Ihre} other {Deine}} Dateien` in German, the generated types ask `t()` for `formality`; before, they refused it and typegen printed a warning for each key. The same goes for a plain `{count}` in the source that a translation writes as a plural: it is typed as a number; written as a select, it takes a string. A param no language has is a type error, as before. When the types come from local catalogs, one line names these params and their locales. `comvi check` no longer reports them as `params` or `select` errors, unless no one value fits every language: a select in one and a plural or a tag in another.

After you regenerate, a `t()` call that leaves such a param out is a type error: pass the value. A translation that has `{nmae}` where the source has `{name}` is still a warning, and an error in `comvi check`: `{nmae}` does not reach the types. A misspelt param the source does not have at all is typed, and shows in the line that names these params.

`comvi check` also warns about a tag that only a translation has (`addedTag`): with `Or` in English and `Oder <link>weiter</link>` in German, the app shows `Oder weiter` without the link unless the code renders it. Before, the check passed without a word. `--strict` fails on it, as on every warning.
