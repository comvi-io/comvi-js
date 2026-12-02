---
"@comvi/cli": minor
---

**BREAKING** — `@comvi/cli` as a library exports the typegen Node API and nothing of the CLI's internals: `generate`, `watch`, `PlatformError` (the error `onFatal` hears for a refused key), their types (`GenerateOptions`, `GenerateResult`, `GenerateMessage`, `WatchOptions`, `Watcher`, `From`), the wire schema types (`WireSchema`, `WireKey`, `WireParam`, `ParamKind`) and `ComviConfig`. Removed from the entry: `ApiClient` and `API_ENDPOINTS`, `ConfigLoader`, `TranslationSync`, `CatalogCheck`, `createLogger`, `ConsoleLogger`, `SilentLogger`, `LogLevel`, `TypegenError`, `ErrorCodes`, `wrapError`, the `Mt*` types and the other option, result and report types of those classes. Use the `comvi` commands for what they did; `@comvi/vite-plugin`, Next and Nuxt generate types without the CLI.
