---
"@comvi/cli": patch
---

`comvi pull` with a `--locale` or `--ns` the project does not have lists every locale the API key may read, or every namespace of the project, in its error; it listed only what the filtered request returned (`--ns nope` said `(none)`). `comvi check` with an unknown `--locale` or `--ns` lists the catalogs it has, too.
