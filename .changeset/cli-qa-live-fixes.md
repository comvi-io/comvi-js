---
"@comvi/cli": patch
---

Clearer messages from the 2026-12-12 live QA. Where 0.8.0 succeeded, the same files are written and the exit codes are the same.

- `pull` and `translate` still refuse to write a locale whose namespace `default` is kept in `default/<locale>.json`. The message now says that they write that namespace to the root `<locale>.json`, and which file to move where.
- An `apiBaseUrl` (or `COMVI_API_BASE_URL`, `--api-url`) whose path ends in `/v1` is used as given. `comvi init` and every command that sends requests warn that they go to `…/v1/v1/…`, and that `/v1` should be removed unless a proxy expects it.
- The CLI prints the configured API address no further than its origin. The text of a server or network error is shown as received, with URLs removed.
- A rejected key (401), a 404, an unreachable server and a missing key say what to check. A push that got no answer says it may have been applied, and to check with `comvi pull --dry-run` before pushing again. A push refused because a locale-restricted key may not create a namespace says how to create it.
- `comvi init` also says why the key check failed, on stderr. It still writes `.comvirc.json` and exits `0`.
- `push --dry-run` and `translate --dry-run` warn when force mode `abort` would stop the real push on a conflict. They still exit as before.
- Reading a translations path that is a file exits `4` with a message, instead of `1` with a raw `ENOTDIR`. `push` and `check` say when the translations directory does not exist.
