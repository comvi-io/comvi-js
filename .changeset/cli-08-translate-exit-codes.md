---
"@comvi/cli": minor
---

**BREAKING** — `comvi translate` maps a request the platform refused as it does in every other command: a `400` or a route `404` of the results fetch or of a job's status exits `4` (it was `2` and `1`), a deleted project `3`. A run that met several outcomes exits with the first of `3`, `4`, `1`, `2` (it was `3`, `1`, `2`).
