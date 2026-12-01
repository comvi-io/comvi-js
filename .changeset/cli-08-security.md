---
"@comvi/cli": minor
"@comvi/typegen": minor
---

**BREAKING** — `apiBaseUrl` must be `https:`, or `http:` to `localhost`, `127.0.0.1` or `[::1]`, with no credentials in it; the CLI names a non-default origin from `.comvirc.json` once on stderr. `comvi init --api-key` no longer writes the key into `.comvirc.json`. The file template is filled with names as text (`$'`, `$&`, `{namespace}` in a name are not patterns), and printed server text has its control characters escaped.
