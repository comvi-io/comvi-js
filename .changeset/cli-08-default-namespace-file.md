---
"@comvi/cli": minor
"@comvi/next": minor
"@comvi/nuxt": minor
"@comvi/vite-plugin": minor
---

**BREAKING** — One rule for the root catalog file in `comvi pull`, `push`, `translate`, `typegen --from`, `@comvi/vite-plugin` and the typed builds of `@comvi/next` and `@comvi/nuxt`: with the default `fileTemplate` (any spelling: `{namespace}\\{languageTag}.json` and `.{extension}` included), `<locale>.json` holds the namespace NAMED `default`, as the Comvi CDN publishes it and `@comvi/core/cdn` reads it. The CLI used to put whichever namespace the project marks as its default there, while the generator typed the same file as `default` and `.comvi/schema.json` used the real name; now the files and the schema type the same. `<locale>.json` beside `default/<locale>.json` is one catalog twice: every reader refuses it, naming both files, and no command writes it (a pull or translate that would exits 4 before it clears, pushes or asks for machine translation).

Migrating a tree CLI 0.7 wrote for a project whose default namespace has another name (say `common`):

- The project has no namespace named `default`: move each `<locale>.json` to `common/<locale>.json`. Until then `comvi push` and `comvi translate` exit 4 naming the move and send nothing (the import would otherwise create a `default` namespace and copy `common` into it), and `comvi pull` writes `common/<locale>.json`, leaves the old file and its local edits as they are (`--empty-dir` too) and prints the move.
- The project also has a namespace named `default` (0.7 kept it in `default/<locale>.json`): first check that nothing is in the way, then move the old `<locale>.json` to `common/<locale>.json`, then `default/<locale>.json` to `<locale>.json`. Until the second move every command refuses the pair `<locale>.json` + `default/<locale>.json`. With only the old `<locale>.json` and no `default/` file the CLI cannot tell the layouts apart: a push would send it to `default` — move it first.
