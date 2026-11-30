---
"@comvi/cli": patch
---

`comvi typegen` exits `2` (the platform), not `4` (invalid input), when the platform answers the project lookup without a project id or sends any other answer that is not what the route promises. Only a missing API key or an `apiBaseUrl` that is not an http(s) URL is a configuration error (`4`).
