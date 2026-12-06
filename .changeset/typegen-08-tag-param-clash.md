---
"@comvi/cli": minor
"@comvi/next": minor
"@comvi/nuxt": minor
"@comvi/vite-plugin": minor
---

**BREAKING** — `comvi typegen`, `@comvi/vite-plugin` and the typed builds of `@comvi/next` (`withComvi({ types })`) and `@comvi/nuxt` (`comvi.types`) refuse a message whose tag has the name of one of its params (`{n, plural, one {# item} other {# items}} <n>more</n>`): core calls the param of a tag's name with the tag's children, so the one value would have to be a count and a handler at once. The declaration used to type it `n: Tag`, silently dropping the `number`. The error names the namespace, the key and the name; rename the tag or the param. `comvi check` reports it as an error in the source and every target (`tag and param  de:k  n: …`; `--format json`: `tagParam: [{ key, names }]` in the source and each locale report, and `summary.tagParam`). The type generators check the declaration they emit and `comvi check` checks each message, so run both.
