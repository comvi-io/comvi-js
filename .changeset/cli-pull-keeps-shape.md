---
"@comvi/cli": patch
---

`comvi pull` keeps the key order and nesting of the files it updates. It used to write every catalog flat, in the platform's order, so a sorted or nested file was rewritten on each pull.

- A key the file already has keeps its place, and only its value changes. A key the platform no longer has is removed, with any group that leaves empty.
- A new key goes to the end of the deepest group that is a prefix of it, or to the end of the file. A key that cannot be nested, such as `a.b` beside a string `a`, is written as a flat dotted key. When the platform has a string under the name of a top-level group, the keys of that group are written as dotted keys.
- A file that already holds the platform's translations is left byte for byte as it is. `Files written` no longer counts it: `Files unchanged` does, and `pull --dry-run` shows both numbers. `--empty-dir` does not remove it either.
- A file that does change is written with one key per line, in its own indentation and line endings.
- A new file takes its key order and nesting from the source locale's file for the same namespace. Without one it is flat, as before.
- A file the CLI cannot read as a catalog is still replaced with a flat one, with a warning.

`comvi translate` keeps the file's order of number-like keys such as `404` too, leaves escaped characters as they are written, and puts a new key in an existing group with a dotted name.
