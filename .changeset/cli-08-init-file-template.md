---
"@comvi/cli": patch
---

`comvi init --file-template` refuses a template that `pull` and `push` would refuse (not exactly one `{languageTag}` and one `{namespace}`, or not ending in `.json`): it exits `4` and writes no `.comvirc.json`, where it wrote the file and the next command failed on it.
