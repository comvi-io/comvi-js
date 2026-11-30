---
"@comvi/cli": minor
---

**BREAKING** — One binary and one flag for the declaration file. The second binary `comvi-typegen` is gone: run `comvi typegen` (a removed binary cannot print a hint, so a script that calls `comvi-typegen` fails with the shell's "command not found"). `comvi init --output <path>` is now `comvi init --out <file>` (`-o`), as in `comvi typegen --out`; `--output`, with or without a value, is refused (exit `4`) with a message naming `--out`. The config key stays `outputPath`.
