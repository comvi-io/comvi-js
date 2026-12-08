---
"@comvi/cli": minor
---

**BREAKING** — `comvi check -s, --source <locale>` is now `comvi check --source-locale <locale>`, the name `comvi typegen --source-locale` and the `sourceLocale` setting use. There is no short form. `-s` and `--source`, with or without a value, are refused (exit `4`) with a message naming `--source-locale`; a script that passes either must change. An unreadable `.comvirc.json` (a directory, no permission) now exits `4` in `pull`, `push`, `translate` and `typegen`, as it did in `check`; they exited `1`, so a script that tells the two apart may notice. The message names the file and says it cannot be read; a `-c` path behind a directory without search permission says so too, where it said "Config file not found".
