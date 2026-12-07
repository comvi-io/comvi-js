---
"@comvi/cli": minor
---

`comvi push` and the push of `comvi translate` refuse a message with a syntax error or a plural or selectordinal without `other`, which `@comvi/core` renders as its key (an unclosed `{`, a closing tag that closes nothing, a select without `other`, `{n, plural, one {# item}}`; `comvi check` reports them as errors): they exit `4`, name each file and key, and send nothing, `--dry-run` included. Only what would be uploaded is judged: a locale `--skip-unknown-locales` leaves out is not. A never-closed opening tag (rendered as text) is pushed as before, and so is a message with an argument type core does not support (`{x, number}`), which core also renders as its key: `comvi check` reports it as `unsupportedIcu`.
