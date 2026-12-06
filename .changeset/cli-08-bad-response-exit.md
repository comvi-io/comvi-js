---
"@comvi/cli": patch
---

`comvi typegen` exits `2` (the platform), not `4` (invalid input), when the platform answers the project lookup without a valid project id or sends any other answer that is not what the route promises; of the platform source's own settings, only a missing API key, an `apiBaseUrl` the CLI refuses (a URL with credentials, or one that is neither `https:` nor `http:` to `localhost`, `127.0.0.1` or `[::1]`) or a key destination it refuses is a configuration error (`4`). A `404` whose body says `PROJECT_NOT_FOUND` (the key's project was deleted), on the project lookup or the schema route, exits `3` like every other command; a `404` of the schema route without it is a platform that predates the route (`4`).
