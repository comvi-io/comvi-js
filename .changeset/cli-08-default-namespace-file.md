---
"@comvi/cli": minor
"@comvi/vite-plugin": minor
---

**BREAKING** — One rule for the root catalog file in `comvi pull`, `push`, `translate`, `typegen --from` and `@comvi/vite-plugin`: with the default `fileTemplate`, `<locale>.json` holds the namespace NAMED `default`, as the Comvi CDN publishes it and `@comvi/core/cdn` reads it. The CLI used to put whichever namespace the project marks as its default there (a project's `common` in `en.json`), while the generator typed the same file as `default` and `.comvi/schema.json` as `common`; a renamed default namespace now lives in `common/<locale>.json`, and the files and the schema type the same. Move `<locale>.json` to `<name>/<locale>.json` when your project's default namespace has another name. `default/<locale>.json` beside `<locale>.json` is the same catalog twice: the CLI refused it, and now the generator and the Vite plugin refuse it too, naming both files, instead of reading one of them.
