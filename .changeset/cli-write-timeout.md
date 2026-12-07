---
"@comvi/cli": patch
---

Writes other than the push commit (the `translate` enqueue) now wait up to 150 seconds instead of 30. A client that gives up does not cancel the write: a proxy that holds the request while the platform restarts still delivers it, so `translate` could report a timeout for jobs that were started. 150 seconds outlasts Cloudflare's 125-second proxy timeout. Reads keep 30 seconds, a dry run counts as a read, and a timeout is still never retried. `COMVI_TIMEOUT_MS` can lengthen writes but not shorten them below 150 seconds.
