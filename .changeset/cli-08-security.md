---
"@comvi/cli": minor
"@comvi/typegen": minor
---

**BREAKING** — `apiBaseUrl` must be `https:`, or `http:` to `localhost`, `127.0.0.1` or `[::1]`, with no credentials in it; a key from the shell goes to a non-default origin (not `https://api.comvi.io`, not this machine) only when that origin comes from the shell (`COMVI_API_BASE_URL`) or `comvi init --api-url` too. The loaded `.env` is checkout content like `.comvirc.json`: an origin from either confirms only a key from that same file (the origin is then named once on stderr); every other pair is a configuration error (a checkout file cannot choose where your key goes). `comvi init --api-key` no longer writes the key into `.comvirc.json`. The file template is filled with names as text (`$'`, `$&`, `{namespace}` in a name are not patterns), and printed server text has its control characters escaped.
