---
"@comvi/cli": minor
"@comvi/vite-plugin": minor
---

`comvi typegen` and `@comvi/vite-plugin` refuse a message whose tag has the name of one of its params (`{n, plural, one {# item} other {# items}} <n>more</n>`): core calls the param of a tag's name with the tag's children, so the one value would have to be a count and a handler at once. The declaration used to type it `n: Tag`, silently dropping the `number`. The error names the namespace, the key and the name; rename the tag or the param.
