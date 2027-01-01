---
"@comvi/cli": patch
---

`comvi check --unused` searches the source code for the keys of the source catalog and lists the ones it does not find. The list is there to be checked by hand: the command never deletes a key or edits a file.

- `not in the code`: the command found neither the key nor a part of it.
- `possibly used`: the key is in quotes outside a call, or the code writes a part of it, as in ``t(`status.${code}`)``. Each is listed with the file and line. A part shorter than three characters does not count.
- The places that read a key known only at run time, such as `t(item.labelKey)`, are printed too.
- It searches the text of the JavaScript, TypeScript, `.vue`, `.svelte`, `.astro`, `.mdx` and `.html` files of the project, without `node_modules`, build output and what `.gitignore` names. `--src` names other folders, files or globs, `--exclude` leaves files out, and `--keep "errors.*"` leaves keys out. The same settings go under `check` in `.comvirc.json`: `unused`, `src`, `exclude`, `keep`.
- A listed key never fails the run. A file that cannot be opened is a warning, which fails it with `--strict`.
- `--format json` adds `usage` and `summary.unread` when the flag is given. Without the flag the output is the same as before.
