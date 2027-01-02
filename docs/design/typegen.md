# One generator for typed translations

**Status:** accepted for 0.8.

## Context

0.7 generated `TranslationKeys` in two places: `@comvi/cli` from the platform's v1 schema, and
`@comvi/vite-plugin` from local JSON with its own ICU reader (`message-shape.ts`). The two were
kept in step by a shared emitter and parity tests, yet each had its own writer, its own watch loop
and its own reading of a message, and an app without Vite (Next first of all) had no offline
generation at all. Developers turn typed translations off when the editor lags or when the
generated file churns, so the generator also has to be stable: no half-written file, no rewrite
loop in a dev server, one message for a broken catalog.

## Decision

- **One input:** the wire schema v2 (`{ v: 2, sourceLocale, namespaces }`). The platform route
  `GET /v1/projects/:id/schema/v2`, a local directory of JSON catalogs and `.comvi/schema.json`
  (written by `comvi pull`) all become it; `sourceLocale` decides options and tags.
- **One reader:** a message is read by `@comvi/core`'s own scanner through its development-only
  shape observer. The types and the rendered text cannot disagree about a message; `comvi check`
  reads with it too.
- **One emitter:** `interface Catalogs` of the module the app declares, one member per namespace,
  each key's params directly (no `{ params }` wrapper), nothing per locale, flat string keys.
- **One Node API:** `generate()` and `watch()` in the workspace-private `@comvi/typegen`. The CLI,
  the Vite plugin, and the Next and Nuxt wrappers only choose when to call which; each inlines
  the package, so the bytes are the same whichever wrapper wrote the file.
- **One writer per declaration file:** writes are atomic (temporary file + rename) and skipped when
  the content is unchanged; a lock in the OS temp directory lets one `watch()` write a file while a
  second one (a reloaded config, a second dev server, a framework worker) waits and takes over.
  Every stop — `close()`, a refused key, a directory that cannot be watched — goes through one
  shutdown that frees the lock, and a run checks it still holds the lock right before writing (a
  platform answer late enough to arrive after a takeover is dropped). A batch whose reading fails
  is queued again whole, not only the namespace that failed.
- **Watching the platform** reuses the v1 SSE stream as the change signal and fetches v2 on each
  event: no platform endpoint of its own. The first fetch does not wait for the stream, so
  `ready` settles when the platform is down; a refused key stops the watcher (`onFatal`).
- **Watching files** trusts the OS watcher, plus a stat comparison for a few seconds after the
  first run: macOS FSEvents starts delivering asynchronously and loses a save made meanwhile.

## Consequences

- Every gate counts work, never milliseconds: files parsed per change, runs per burst, writes per
  change, `tsserver` instantiations per editor operation (`scripts/types-bench/ide.mjs`), and
  what the editor shows (exact completion sets, the hover, the diagnostic lines).
- One editor cost grows with the catalog, by design: after an edit tsserver builds a new
  program, which creates the used namespaces' key literals once (about 26k types @50k keys in
  2 namespaces, ≈100 ms here). Per-call work stays flat; "flat" does not mean "free".
- A message core refuses (`{x, number}`, a select without `other`, a closing tag that closes
  nothing) is reported by
  the generator and by `comvi check` as core reports it; params after the failure point are
  unknown, and the platform's extractor, which reads on, can differ there.
- A nested group is flat keys (`packages/core/src/flat.ts`), as the runtime reads it; a
  collision's later leaf and an invalid leaf are warned about and left out, as the runtime leaves them out.
- `"ns:key"` keys, `strictParams` and the 0.7 extractor are gone. Every param a message uses is
  required in `t()`, one only a translation has included
  (`translationParams` in `build.ts`: `{formality, select, …}` in German asks the caller for
  `formality`, and the run names such params in one line). A translator who adds one makes the
  calls that lack it compile errors at the next generation: that locale needs the value. It is
  not taken, and is a warning, only where the name is reserved or a message of the key uses it
  as a tag. A misspelt `{nmae}` is taken too: the generator does not guess what was meant, and
  `comvi check` fails on the missing `{name}` and lists every param typed from translations. A
  select in one translation and a plural in another is typed as a plain `{x}`, whichever locale
  comes first, and fails `comvi check`.
  `defaultParams` (and the generator option that made its names optional) was removed from 0.8.

## Alternatives rejected

- **Generation inside the bundler** (a webpack and a Turbopack plugin for Next): two
  implementations to keep equal. Generating where the config is loaded is the same under both.
- **A lock file beside the declaration:** it shows up in the app's tree and in `git status`.
- **A second ICU reader kept in step by tests:** it has to change with every grammar change, and
  0.8 changed several (`=1e3` exact selectors are valid; a never-closed opening tag is text, not
  a tag, and the compiled tree is at most 200 levels high).

## Where it lives

`packages/typegen/src/v2/` (`generate`, `watch`, `lockFileOf`, `readMessage`, `emitCatalogs`,
`LocalSource`, `PlatformSource`, `parseWireSchema`); `@comvi/cli` `createTypegenCommand`,
`platformSource`, `toCliError`, `CatalogCheck`; `@comvi/vite-plugin` `comviTypes`;
`scripts/typegen-e2e/run.test.mjs`; `packages/cli/e2e/typegen-v2.e2e.test.ts`.
