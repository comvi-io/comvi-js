---
"@comvi/core": patch
---

A plugin whose `setup` is async (possible from JavaScript or through a cast) no longer makes `destroy()` throw an uncaught `TypeError` later: a teardown that is not a function is skipped. In development, `createI18n()` throws a `TypeError` naming the plugin when its `setup` returns a promise, and a rejection of that promise is not a second, unhandled error. `detect({ order })` with an entry other than the strings `query`, `cookie`, `storage` or `navigator` (possible from JavaScript, `["storage"]` included) no longer reads it as `navigator` and stops there: the entry reads nothing and the next source is tried. In development, `detect()` throws a `TypeError` naming the entry.
