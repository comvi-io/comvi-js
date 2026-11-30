---
"@comvi/cli": minor
---

**BREAKING** — Paths in `.comvirc.json` (`translationsPath`, `outputPath`) resolve from the directory of the file, not from the working directory: a command started in a subdirectory of the project (the file is found by walking up) or with `--config` naming a file elsewhere reads and writes the project's catalogs and declaration, where it used to write a second copy under the working directory. `comvi pull` writes `.comvi/schema.json` beside the config, and `comvi typegen` reads the project's `package.json` there to choose the module to augment. A path given as a flag (`--path`, `--out`, `--from`) stays relative to the working directory. `pull --empty-dir` clears only inside the config's directory for a path from the config (the working directory for `--path`), so it works from a subdirectory or with `--config` too.
