---
"@comvi/cli": patch
---

`comvi push` refuses a message that renders as its key before it sends any request, so offline, or with the platform down, it exits 4 naming the file and key instead of 2 "Failed to validate API key" (`--dry-run` too). With `--skip-unknown-locales` the check still waits for the project's locales, because a broken message in a skipped locale does not block the push. The `comvi typegen --check` hint now repeats the flags you passed (`--from`, `--source-locale`, `--out`, `-c`), so copying it works. Counts read "1 key", "1 namespace", "1 locale" and "1 file" in the singular; JSON output is unchanged.

`comvi check -s, --source <locale>` is now `--source-locale <locale>`, the name `comvi typegen` and the `sourceLocale` setting use; there is no short form and the old flag is gone: `comvi check --source en` fails as an unknown option with exit 4. `comvi typegen --help` now says what `--from` is.

An unreadable `.comvirc.json` (a directory, no permission) now exits 4 in every command, as `comvi check` did: `pull`, `push`, `translate` and `typegen` exited 1, and the message now names the file and says it cannot be read.
