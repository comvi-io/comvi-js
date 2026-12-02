---
"@comvi/cli": minor
"@comvi/typegen": minor
---

**BREAKING** — `apiBaseUrl` must be `https:`, or `http:` to `localhost`, `127.0.0.1` or `[::1]`, with no credentials in it; a key from `COMVI_API_KEY` goes to a non-default origin (not `https://api.comvi.io`, not this machine) only when `COMVI_API_BASE_URL` names it: an `apiBaseUrl` from `.comvirc.json` alone is then a configuration error (a committed file cannot choose where your key goes); with the key in the file itself, the file's origin is named once on stderr. `comvi init --api-key` no longer writes the key into `.comvirc.json`. The file template is filled with names as text (`$'`, `$&`, `{namespace}` in a name are not patterns), and printed server text has its control characters escaped.
