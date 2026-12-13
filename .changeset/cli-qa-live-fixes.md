---
"@comvi/cli": patch
---

Clearer messages from the 2026-12-12 live QA. Where 0.8.0 succeeded, the same files are written and the exit codes are the same.

- `pull` and `translate` still refuse a tree that keeps namespace `default` in `default/<locale>.json`. The message no longer names an `<locale>.json` that does not exist. It says they write that namespace to the root `<locale>.json`, and to move the files there.
- An `apiBaseUrl` (or `COMVI_API_BASE_URL`, `--api-url`) whose path ends in `/v1` is used as given. A warning says requests go to `…/v1/v1/…`, and that `/v1` should be removed unless a proxy expects it.
- Messages name the API server by scheme, host and port only. A server's error message and a network error are printed without the URLs and paths in them.
- A rejected key (401), a 404, an unreachable server and a missing key say what to check. A push refused because a locale-restricted key may not create a namespace says how to create it.
- `comvi init` says why the key check failed. It still writes `.comvirc.json` and exits `0`.
- `push --dry-run` and `translate --dry-run` warn when force mode `abort` would stop the real push on a conflict. They still exit as before.
- A translations path that is a file exits `4` with a message, instead of `1` with a raw `ENOTDIR`. `push` and `check` say when the translations directory does not exist.
- A `--locale` in another spelling (`pt_br`) is previewed under the project's spelling (`pt-BR`). A requested locale with no local file is still read from the platform.
