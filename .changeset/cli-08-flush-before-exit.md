---
"@comvi/cli": patch
---

`comvi check`, `translate`, `pull`, `push` and `typegen` exit once their output has reached a pipe: a large `check --format json` report read by a slow next step was cut off and failed to parse.
