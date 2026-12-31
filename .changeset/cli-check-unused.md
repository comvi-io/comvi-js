---
"@comvi/cli": patch
---

`comvi check --unused` lists the keys of the source catalog that look unused. They are candidates for deletion, not a guarantee. The command only reports: it never deletes a key or edits a file.

- `unused`: the code does not contain the key or a part of it, and the CLI found no place that could read it.
- `unnamed`, to check by hand: the code does not contain the key or a part of it, but some places read keys known only at run time, such as `t(item.labelKey)` or a `t` passed to another function. Those places are listed too.
- `possibly used`: the key, or a part of it, is written in the code. ``t(`status.${code}`)`` can be any key that starts with `status.`. Each is listed with the file and line.
- It can miss a key that is put together at run time and handed to a library, and a key used outside the files it reads: name those with `--keep`. The README lists the known cases.
- It reads the JavaScript, TypeScript, `.vue`, `.svelte`, `.astro`, `.mdx` and `.html` files of the project, without `node_modules`, build output and what `.gitignore` names. `--src` names other folders, files or globs, `--exclude` leaves files out, and `--keep "errors.*"` counts keys as used. The same settings go under `check` in `.comvirc.json`: `unused`, `src`, `exclude`, `keep`.
- An unused key is a warning: it fails the run only with `--strict`. A file that cannot be read is a warning too, and the run then calls no key unused. Unnamed and possibly used keys never fail the run.
- `--format json` adds `usage`, `summary.unused` and `summary.unread` when the flag is given. Without the flag the output is the same as before.

`@comvi/cli` now depends on `@babel/parser`. A `.vue` or `.svelte` file is read with the compiler the app has installed.
