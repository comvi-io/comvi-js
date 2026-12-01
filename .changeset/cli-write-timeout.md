---
"@comvi/cli": patch
---

Writes other than the push commit (the `translate` enqueue) now wait up to 150 seconds instead of 30. A client that gives up does not cancel the write: a proxy that holds the request while the platform restarts still delivers it, so `translate` could report a timeout for jobs that were started. 150 seconds outlasts Cloudflare's 125-second proxy timeout. Reads keep 30 seconds, a dry run counts as a read, and a timeout is still never retried. `COMVI_TIMEOUT_MS` can lengthen writes but not shorten them below 150 seconds; `ApiClient` takes a `writeTimeout` option, and a caller that passes only `timeout` keeps that value for writes.

`ApiClient` now refuses a `timeout`, `writeTimeout` or `commitTimeout` that is NaN, Infinity, zero or negative, or above 2147483647 ms, as `COMVI_TIMEOUT_MS` already did. Each of these used to make every request give up after about 1 ms.
