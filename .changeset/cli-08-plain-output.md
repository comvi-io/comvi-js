---
"@comvi/cli": patch
"@comvi/vite-plugin": patch
"@comvi/next": patch
"@comvi/nuxt": patch
---

`comvi push` refuses a message that renders as its key before it sends any request, so offline, or with the platform down, it exits 4 naming the file and key instead of 2 "Failed to validate API key" (`--dry-run` too). With `--skip-unknown-locales` the check waits for the project's locales, because a broken message in a skipped locale does not block the push: offline, that run exits 2 like any other network failure. When `comvi typegen --check` finds the types outdated, it now says to run the same command again without `--check`, instead of a `comvi typegen` command that left out `--source-locale`, `--out` and `-c`. Counts read "1 key", "1 namespace", "1 locale" and "1 file" in the singular; JSON output is unchanged. `comvi typegen --help` now says what `--from` is. The `wrote … (1 key, 1 namespace)` line that the dev servers of `@comvi/vite-plugin`, `@comvi/next` and `@comvi/nuxt` print reads in the singular.
