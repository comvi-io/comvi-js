---
"@comvi/next": patch
---

A plugin in `<I18nClientOptions plugins>` whose `setup` is async (possible from JavaScript or through a cast) no longer makes the provider's cleanup throw an uncaught `TypeError` (for example under Strict Mode): a teardown that is not a function is skipped. In development, the provider throws a `TypeError` naming the plugin when its `setup` returns a promise, and a rejection of that promise is not a second, unhandled error.
