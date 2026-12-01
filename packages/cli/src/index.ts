/**
 * `@comvi/cli` as a library: the typegen Node API, the same `generate()`/`watch()` the
 * `comvi typegen` command, the Vite plugin, Next and Nuxt call (one output for the same
 * catalogs), with its types, the wire schema and the `.comvirc.json` shape. The CLI's own
 * machinery (API client, config loader, sync, check, loggers, errors) is not exported.
 */
export { generate, watch } from "@comvi/typegen";
export type {
  From,
  GenerateMessage,
  GenerateOptions,
  GenerateResult,
  WatchOptions,
  Watcher,
  WireSchema,
  WireKey,
  WireParam,
  ParamKind,
  PlatformError,
} from "@comvi/typegen";
export type { ComviConfig } from "./types";
