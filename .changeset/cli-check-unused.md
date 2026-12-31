---
"@comvi/cli": patch
---

`comvi check --unused` lists the keys of the source catalog that the source code does not use. It only reports: it never deletes a key or edits a file.

- A key is called unused only when its text is nowhere in the code and no text in the code can be a part of it. ``t(`status.${code}`)`` makes the keys that start with `status.` "possibly used", listed with the file and line. `t(key)` with an unknown `key`, or a `t` passed to another function, does so for its whole namespace.
- It cannot see a key made of run-time values alone that is handed to a library, or a key used outside the files it reads: name those with `--keep`.
- It reads the JavaScript, TypeScript, `.vue`, `.svelte`, `.astro`, `.mdx` and `.html` files of the project, without `node_modules`, build output and what `.gitignore` names. `--src` names other folders, files or globs, `--exclude` leaves files out, and `--keep "errors.*"` counts keys as used. The same settings go under `check` in `.comvirc.json`: `unused`, `src`, `exclude`, `keep`.
- An unused key is a warning: it fails the run only with `--strict`. A file that cannot be read is a warning too, and the run then calls no key unused.
- `--format json` adds `usage`, `summary.unused` and `summary.unread` when the flag is given. Without the flag the output is the same as before.

`@comvi/cli` now depends on `@babel/parser`. A `.vue` or `.svelte` file is read with the compiler the app has installed.
