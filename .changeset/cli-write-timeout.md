---
"@comvi/cli": patch
---

Writes other than the push commit (the `translate` enqueue) now wait up to two minutes instead of 30 seconds. A client that gives up does not cancel the write: a proxy that holds the request while the platform restarts still delivers it, so `translate` could report a timeout for jobs that were started. Reads keep 30 seconds, a dry run counts as a read, and a timeout is still never retried. `COMVI_TIMEOUT_MS` can lengthen writes but not shorten them below two minutes; `ApiClient` takes a `writeTimeout` option, and a caller that passes only `timeout` keeps that value for writes.
