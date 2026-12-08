---
"@comvi/cli": patch
"@comvi/vite-plugin": patch
"@comvi/next": patch
"@comvi/nuxt": patch
---

`comvi push` refuses a message that renders as its key before it sends any request, so offline, or with the platform down, it exits 4 naming the file and key instead of 2 "Failed to validate API key" (`--dry-run` too). With `--skip-unknown-locales` the check waits for the project's locales, because a broken message in a skipped locale does not block the push: offline, that run exits 2 like any other network failure. The `comvi typegen --check` hint now repeats the flags you passed (`--from`, `--source-locale`, `--out`, `-c`) and `--dotenv <file>` or `--no-dotenv`, with each value as you wrote it (a value that starts with `-` as `--out=<value>`), quoted for a POSIX shell (a value that starts with `=` too, which zsh would read as a command), so copying it works; on Windows, where cmd.exe and PowerShell quote differently, it prints the command line only when no value needs quoting and lists the arguments otherwise. A value with a control or bidirectional character, which the terminal output escapes, is listed as JSON on every platform. Counts read "1 key", "1 namespace", "1 locale" and "1 file" in the singular; JSON output is unchanged. `comvi typegen --help` now says what `--from` is. The `wrote … (1 key, 1 namespace)` line that the dev servers of `@comvi/vite-plugin`, `@comvi/next` and `@comvi/nuxt` print reads in the singular.
