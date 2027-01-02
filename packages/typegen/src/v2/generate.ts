/**
 * The one Node API of 0.8 typegen: `generate()` once, `watch()` for
 * development. The CLI (`comvi typegen --from`), the Vite plugin, the Nuxt module and
 * `withComvi({ types })` of `@comvi/next/plugin` are thin wrappers over these two, so
 * every one of them writes the same bytes for the same catalogs.
 *
 * `from` is a directory of JSON catalogs (`local.ts`), a wire schema v2 file (what
 * `comvi pull` writes to `.comvi/schema.json`) or the Comvi platform (`platform.ts`).
 * Writes are atomic (a temporary file in the same directory, then
 * rename: tsserver never reads half a file) and skipped when the content is unchanged
 * (no dev-server reload loop). In `watch()`, bursts of changes are debounced into one
 * run, only the namespaces whose files changed are re-read, and a broken catalog file
 * is reported once while the declaration file stays as it was. One declaration file has
 * one writer: a second `watch()` of the same file — in this process (a reloaded config)
 * or another (a second dev server, a framework worker) — stays idle until the first
 * closes or its process dies (a lock file per declaration file in the OS temp directory).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveAugmentationTarget } from "../augment";
import type { SchemaWarning, TranslationParam } from "./build";
import { emitCatalogs, selectsWithoutOptions } from "./emit";
import { CatalogFileError, DEFAULT_NAMESPACE, LocalSource, stampOf } from "./local";
import { PlatformError, PlatformSource, type PlatformSourceOptions } from "./platform";
import { byCodeUnit, parseWireSchema, type WireSchema } from "./wire";

export type From = string | { platform: PlatformSourceOptions };

export interface GenerateOptions {
  /**
   * A directory of JSON catalogs, a wire schema v2 file (`.comvi/schema.json`, written by
   * `comvi pull`), or `{ platform: {} }` (key from `COMVI_API_KEY`).
   */
  from: From;
  /** The declaration file to write, e.g. `./comvi.d.ts`. */
  out: string;
  /** The app's root: relative paths resolve against it and its package.json names `augment`. @default process.cwd() */
  root?: string;
  /** Directory source: the locale the types come from (required with more than one). */
  sourceLocale?: string;
  /** Directory source: @default '{namespace}/{languageTag}.json' */
  fileTemplate?: string;
  /** The module to augment; by default the Comvi package the app's package.json declares. */
  augment?: string;
  /** Write nothing; report whether the file on disk is stale. */
  check?: boolean;
  /** Warnings and notices. @default prints each distinct line once to the console */
  onMessage?: (message: GenerateMessage) => void;
}

export interface GenerateMessage {
  level: "info" | "warn" | "error";
  text: string;
}

export interface GenerateResult {
  /** The declaration file's content. */
  content: string;
  /** The file on disk was replaced (never in `check` mode). */
  written: boolean;
  /** `check` mode: the file on disk differs from `content` (or is missing). */
  stale: boolean;
  namespaces: number;
  keys: number;
  warnings: SchemaWarning[];
}

/**
 * The declaration file on disk, or `undefined` when there is none. A file that exists and
 * cannot be read (a directory in its place, no permission) is an error, never "missing":
 * `check` would call it outdated, and a write would fail on it anyway.
 */
function readCurrent(file: string): string | undefined {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error(`Cannot read ${file}: ${(e as Error).message}`);
  }
}

/** Writes `content` to `file` atomically, unless the file already holds exactly it. */
export function writeIfChanged(file: string, content: string): boolean {
  if (readCurrent(file) === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return true;
}

const describeWarning = (w: SchemaWarning) =>
  `${w.namespace} ${JSON.stringify(w.key)}${w.locale ? ` (${w.locale})` : ""}: ${w.message}`;

/**
 * One line naming each param whose type comes from translations, most keys first: why `t()`
 * asks for a param the source message does not show. A param of one key names that key — a
 * misspelt `{formalty, select, …}` stands out there.
 */
function describeTranslationParams(found: readonly TranslationParam[]): string {
  const byName = new Map<string, TranslationParam[]>();
  for (const f of found) {
    const uses = byName.get(f.param);
    if (uses) uses.push(f);
    else byName.set(f.param, [f]);
  }
  const parts = [...byName]
    .sort(([a, x], [b, y]) => y.length - x.length || byCodeUnit(a, b))
    .map(([name, uses]) => {
      const locales = [...new Set(uses.flatMap((u) => u.locales))].sort(byCodeUnit).join(", ");
      const where =
        uses.length === 1
          ? (uses[0].namespace === DEFAULT_NAMESPACE ? "" : `${uses[0].namespace}:`) + uses[0].key
          : `${uses.length} keys`;
      return `${name} (${where}: ${locales})`;
    });
  return `Params typed from translations: ${parts.join(", ")}`;
}

/** To the console: a warning once, and an info line again only after a different one. */
function defaultReporter(): (m: GenerateMessage) => void {
  const warned = new Set<string>();
  let lastInfo = "";
  return ({ level, text }) => {
    const line = `[comvi typegen] ${text}`;
    if (level === "warn" ? warned.has(line) : level === "info" && line === lastInfo) return;
    if (level === "warn") warned.add(line);
    if (level === "info") lastInfo = line;
    (level === "info" ? console.log : level === "warn" ? console.warn : console.error)(line);
  };
}

interface Context {
  root: string;
  out: string;
  augment: string;
  options: GenerateOptions;
  report: (m: GenerateMessage) => void;
  /** The params typed from translations as last reported. */
  described?: string;
}

function context(options: GenerateOptions): Context {
  const root = path.resolve(options.root ?? process.cwd());
  return {
    root,
    out: path.resolve(root, options.out),
    augment: resolveAugmentationTarget(root, options.augment),
    options,
    report: options.onMessage ?? defaultReporter(),
  };
}

/**
 * Emits the catalogs, reports the warnings and writes (or, with `check`, compares) the
 * file. `mayWrite` is asked after every reporter has returned, right before the write: a
 * reporter that closes the watcher (and so hands the file to a successor) is never
 * followed by this run's write.
 */
function finish(
  ctx: Context,
  schema: WireSchema,
  read: SchemaWarning[],
  fromTranslations: readonly TranslationParam[] = [],
  mayWrite: () => boolean = () => true,
): GenerateResult {
  const content = emitCatalogs(schema, { augment: ctx.augment });
  const warnings = [
    ...read,
    ...selectsWithoutOptions(schema).map(([namespace, key, param]) => ({
      namespace,
      key,
      message: `{${param}, select} has no options and no \`other\`; typed as string`,
    })),
  ];
  for (const w of warnings) ctx.report({ level: "warn", text: describeWarning(w) });
  const described = fromTranslations.length > 0 ? describeTranslationParams(fromTranslations) : "";
  // A watcher says it again only when it changes.
  if (described && described !== ctx.described) ctx.report({ level: "info", text: described });
  ctx.described = described;
  let stale = false;
  let written = false;
  if (!mayWrite()) {
    // Dropped: the file belongs to someone else now.
  } else if (ctx.options.check) stale = readCurrent(ctx.out) !== content;
  else written = writeIfChanged(ctx.out, content);
  const nss = Object.values(schema.namespaces);
  return {
    content,
    written,
    stale,
    namespaces: nss.length,
    keys: nss.reduce((n, keys) => n + Object.keys(keys).length, 0),
    warnings,
  };
}

const isPlatform = (from: From): from is { platform: PlatformSourceOptions } =>
  typeof from === "object" && from !== null && "platform" in from;

/** A string `from` naming a file (not a directory) is a wire schema v2 file. */
const isSchemaFile = (file: string): boolean => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return file.endsWith(".json");
  }
};

/** Reads a wire schema v2 file; a missing, broken or invalid file is a {@link CatalogFileError}. */
function readSchemaFile(file: string): WireSchema {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    throw new CatalogFileError(file, (e as Error).message, { cause: e });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new CatalogFileError(file, `invalid JSON (${(e as Error).message})`);
  }
  try {
    return parseWireSchema(json);
  } catch (e) {
    throw new CatalogFileError(file, (e as Error).message);
  }
}

function localSource(ctx: Context, from: string): LocalSource {
  return new LocalSource({
    dir: path.resolve(ctx.root, from),
    sourceLocale: ctx.options.sourceLocale,
    fileTemplate: ctx.options.fileTemplate,
  });
}

/** What opens the platform source; a wrapper that reads files only leaves it out of its bundle. */
type OpenPlatform = (options: PlatformSourceOptions) => PlatformSource;
const openPlatform: OpenPlatform = (options) => new PlatformSource(options);

/** The options of the wrappers that read files only (`@comvi/nuxt`). */
type FromFiles<T extends { from: From }> = Omit<T, "from"> & { from: string };

/**
 * Generates the declaration file once. Throws on a broken catalog file, an unreachable
 * platform or a schema the declarations cannot express; the file on disk is then left
 * as it was.
 */
export const generate = (options: GenerateOptions): Promise<GenerateResult> =>
  generateFrom(options, openPlatform);

/** `generate()` from files, without the platform's client in the bundle. */
export const generateFiles = (options: FromFiles<GenerateOptions>): Promise<GenerateResult> =>
  generateFrom(options);

async function generateFrom(
  options: GenerateOptions,
  open?: OpenPlatform,
): Promise<GenerateResult> {
  const ctx = context(options);
  if (isPlatform(options.from)) {
    const schema = await open!(options.from.platform).schema();
    return finish(ctx, schema, []);
  }
  const file = path.resolve(ctx.root, options.from);
  if (isSchemaFile(file)) return finish(ctx, readSchemaFile(file), []);
  const source = localSource(ctx, options.from);
  source.refresh();
  const { schema, warnings, fromTranslations } = source.schema();
  return finish(ctx, schema, warnings, fromTranslations);
}

export interface WatchOptions extends Omit<GenerateOptions, "check"> {
  /** Quiet time before a burst of changes is generated. @default 100 */
  debounceMs?: number;
  /**
   * The watcher has stopped for good: the platform refused the API key (HTTP 401/403), or the
   * source directory cannot be watched (missing, removed while watched, out of watches). Its
   * message says which. Also reported through `onMessage` as an error.
   */
  onFatal?: (error: Error) => void;
}

export interface Watcher {
  /** Resolves after the first generation (or its reported failure), or once idle as a second writer. */
  ready: Promise<void>;
  /** Resolves when no change is pending and no run is in flight. */
  idle(): Promise<void>;
  close(): void;
  /**
   * This watcher writes the file. `false` while another watcher of the same file — in this
   * process or another — holds its lock; it takes over when that one closes or dies.
   */
  readonly active: boolean;
  /** Counted work, for the gates: runs, catalog files read and parsed, files written. */
  readonly stats: { runs: number; readFiles: number; parsedFiles: number; writes: number };
}

/** How often an idle second watcher checks whether the writer's process is still alive. */
const LOCK_POLL_MS = 1000;

/**
 * After the first run, the source is compared with what that run read at these delays
 * (a stat per file, no read): a save whose file-system event was lost while the OS
 * watcher was still starting (macOS FSEvents delivers asynchronously) is generated all
 * the same. Later saves come through the watcher's events.
 */
const CATCH_UP_MS = [100, 400, 1000, 2500];

/**
 * Watchers of this process waiting for a file's lock, by lock path: told at once when a
 * watcher here releases it. On `globalThis`, so two copies of this module (a bundled
 * plugin and the CLI) share it.
 */
const waiting: Map<string, Set<() => void>> = ((globalThis as Record<symbol, unknown>)[
  Symbol.for("comvi.typegen.lockWaiters")
] ??= new Map()) as Map<string, Set<() => void>>;

/**
 * Whether the lock's holder still runs. The lock is per user (its name carries the uid),
 * so a pid that answers EPERM belongs to another user: a recycled pid, not a watcher.
 */
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * The lock of one declaration file: in the OS temp directory, so the app's tree stays
 * clean, and per user, so another user's watcher on a shared `/tmp` is never mistaken
 * for this one's.
 */
export const lockFileOf = (out: string): string =>
  path.join(
    os.tmpdir(),
    `comvi-typegen-${process.getuid?.() ?? "u"}-${createHash("sha256").update(path.resolve(out)).digest("hex").slice(0, 16)}.lock`,
  );

/**
 * Takes `lock` for `token`, or reports who holds it. A lock left by a process that
 * no longer runs (or that cannot be read) is taken over.
 */
function acquire(lock: string, token: string): { owned: true } | { owned: false; pid: number } {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, token }), { flag: "wx" });
      return { owned: true };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    let holder: { pid?: unknown } | undefined;
    try {
      holder = JSON.parse(fs.readFileSync(lock, "utf8")) as { pid?: unknown };
    } catch {
      holder = undefined;
    }
    if (typeof holder?.pid === "number" && alive(holder.pid))
      return { owned: false, pid: holder.pid };
    fs.rmSync(lock, { force: true });
  }
  return { owned: false, pid: -1 };
}

function release(lock: string, token: string): void {
  try {
    if ((JSON.parse(fs.readFileSync(lock, "utf8")) as { token?: unknown }).token === token)
      fs.rmSync(lock, { force: true });
  } catch {
    // Gone already, or not ours.
  }
  for (const wake of [...(waiting.get(lock) ?? [])]) wake();
}

/**
 * Generates, then regenerates on every change of the source until `close()`. Never
 * throws after start: a failed run is reported through `onMessage` and the file on disk
 * stays as it was.
 */
export const watch = (options: WatchOptions): Watcher => watchFrom(options, openPlatform);

/** `watch()` of files, without the platform's client in the bundle. */
export const watchFiles = (options: FromFiles<WatchOptions>): Watcher => watchFrom(options);

function watchFrom(options: WatchOptions, open?: OpenPlatform): Watcher {
  const ctx = context(options);
  const debounceMs = options.debounceMs ?? 100;
  const stats = { runs: 0, readFiles: 0, parsedFiles: 0, writes: 0 };
  let closed = false;
  let active = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let pending = false;
  let idleWaiters: Array<() => void> = [];
  const dirty = new Set<string>();
  let everything = true;
  let stop: (() => void) | undefined;
  let lastError: string | undefined;
  let fatal: string | undefined;

  const platform = isPlatform(options.from) ? open!(options.from.platform) : undefined;
  const schemaFile =
    typeof options.from === "string" && isSchemaFile(path.resolve(ctx.root, options.from))
      ? path.resolve(ctx.root, options.from)
      : undefined;
  const local =
    typeof options.from === "string" && !schemaFile ? localSource(ctx, options.from) : undefined;
  const where = () => path.relative(ctx.root, ctx.out) || ctx.out;

  const settleIdle = () => {
    if (running || pending || timer) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const w of waiters) w();
  };

  /** What the latest run saw on disk before reading (local and schema-file sources). */
  let seen: Map<string, string> | undefined;
  const stampsNow = (): Map<string, string> =>
    schemaFile ? new Map([[schemaFile, stampOf(schemaFile)]]) : local!.stamps();

  /**
   * Whether this watcher may write now: not shut down, and the lock file still carries
   * its token. Checked right before every write, after any await: a platform response
   * that arrives after `close()` (and after a successor took the file over) is dropped,
   * never written over the successor's output.
   */
  const owns = (): boolean => {
    if (closed || !active) return false;
    try {
      return (JSON.parse(fs.readFileSync(lock, "utf8")) as { token?: unknown }).token === token;
    } catch {
      return false;
    }
  };

  const runOnce = async () => {
    stats.runs++;
    // Taken before reading: a save that lands during the read differs from it later.
    if (!platform) seen = stampsNow();
    try {
      let result: GenerateResult;
      if (platform) {
        const schema = await platform.schema();
        if (!owns()) return;
        result = finish(ctx, schema, [], [], owns);
      } else if (schemaFile) result = finish(ctx, readSchemaFile(schemaFile), [], [], owns);
      else {
        const todo = everything ? undefined : [...dirty];
        everything = false;
        dirty.clear();
        try {
          local!.refresh(todo);
        } catch (e) {
          // The whole batch is read again on the next run, not only the namespace that
          // failed: a namespace that changed in the same batch (and was never read, or
          // read before the failure) would otherwise keep its old keys once the broken
          // one is repaired — and the stamps this run took hide it from the catch-up.
          if (todo) for (const ns of todo) dirty.add(ns);
          else everything = true;
          throw e;
        } finally {
          stats.readFiles = local!.readFiles;
          stats.parsedFiles = local!.parsedFiles;
        }
        const { schema, warnings, fromTranslations } = local!.schema();
        result = finish(ctx, schema, warnings, fromTranslations, owns);
      }
      if (result.written) {
        stats.writes++;
        ctx.report({
          level: "info",
          text: `wrote ${where()} (${result.keys} ${result.keys === 1 ? "key" : "keys"}, ${result.namespaces} ${result.namespaces === 1 ? "namespace" : "namespaces"})`,
        });
      }
      lastError = undefined;
    } catch (e) {
      if (closed) return;
      const kept = fs.existsSync(ctx.out) ? "is kept as it was" : "is not written";
      const text = `${(e as Error).message}; ${where()} ${kept}`;
      // One message per broken state, not one per save that leaves it broken (nor a
      // second one for a refused key the stream has reported already).
      if (text !== lastError && !(fatal && text.startsWith(fatal)))
        ctx.report({ level: "error", text });
      lastError = text;
      // The failed namespaces are read again on the next change.
      if (local && e instanceof CatalogFileError) {
        const ref = local.namespaceOf(e.file);
        if (ref) dirty.add(ref.ns);
      }
      // A key the schema route refuses (while the project lookup and the stream accept
      // it) does not get better by waiting either: stop, as the stream does.
      if (platform && e instanceof PlatformError && (e.status === 401 || e.status === 403)) die(e);
    }
  };

  const kick = () => {
    if (closed) return;
    timer = undefined;
    if (running) {
      pending = true;
      return;
    }
    running = (async () => {
      do {
        pending = false;
        await runOnce();
      } while (pending && !closed);
    })().finally(() => {
      running = undefined;
      settleIdle();
    });
  };

  const schedule = () => {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(kick, debounceMs);
  };

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));

  /** Compares the source with what the latest run saw; schedules a run for a difference. */
  const catchUp = () => {
    if (closed || running || timer || !seen) return;
    const now = stampsNow();
    let changed = false;
    for (const file of new Set([...now.keys(), ...seen.keys()])) {
      if (seen.get(file) === now.get(file)) continue;
      changed = true;
      const ref = local?.namespaceOf(file);
      if (ref) dirty.add(ref.ns);
    }
    if (changed) schedule();
  };
  const catchUpTimers: Array<ReturnType<typeof setTimeout>> = [];
  const startCatchUp = () => {
    for (const ms of CATCH_UP_MS) {
      const t = setTimeout(catchUp, ms);
      t.unref?.();
      catchUpTimers.push(t);
    }
  };

  /** Starts watching the source: called once this watcher holds the lock. */
  const start = () => {
    if (local || schemaFile) {
      const dir = local ? local.dir : path.dirname(schemaFile!);
      const base = schemaFile && path.basename(schemaFile);
      let fsWatcher: fs.FSWatcher;
      try {
        // `.comvi/` before the first `comvi pull`: watch it from the start.
        if (schemaFile) fs.mkdirSync(dir, { recursive: true });
        fsWatcher = fs.watch(dir, { recursive: !!local }, (_event, filename) => {
          if (schemaFile) {
            // Editors and `comvi pull` replace the file: watch its directory, by name.
            if (filename && String(filename) !== base) return;
          } else if (!filename) everything = true;
          else {
            const name = String(filename);
            const ref = local!.namespaceOf(name);
            if (ref) dirty.add(ref.ns);
            // A directory renamed or moved is named alone, no file below it: read everything.
            else if (!name.endsWith(".json")) everything = true;
            else return;
          }
          schedule();
        });
      } catch (e) {
        // Terminal: stop for good and hand the file to a waiting watcher.
        unwatchable(dir, e as Error);
        resolveReady();
        return;
      }
      // An error after start (a watched directory removed, inotify out of watches) is as
      // terminal as one at start; unheard, it would be an uncaught exception that kills the
      // host process while the lock file still names it.
      fsWatcher.on("error", (e) => unwatchable(dir, e));
      stop = () => fsWatcher.close();
      kick();
      void running!.then(() => {
        resolveReady();
        startCatchUp();
      });
    } else {
      // The first generation does not wait for the stream: `ready` settles after it (or
      // its reported failure) even when the platform is unreachable. Every stream event,
      // the one sent on (re)connect included, fetches the schema again.
      stop = platform!.subscribe(schedule, {
        onNotice: (text) => ctx.report({ level: "info", text }),
        onFatal: die,
      });
      kick();
      void running!.then(resolveReady);
    }
  };

  // One writer per declaration file (a reloaded config, a second dev server, a
  // framework worker must not write it twice).
  const lock = lockFileOf(ctx.out);
  const token = `${process.pid}.${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}`;
  let poll: ReturnType<typeof setInterval> | undefined;
  let holder = -1;
  const onExit = () => release(lock, token);
  const tryOwn = (): boolean => {
    if (closed || active) return active;
    const got = acquire(lock, token);
    if (!got.owned) {
      holder = got.pid;
      return false;
    }
    active = true;
    clearInterval(poll);
    waiting.get(lock)?.delete(tryOwn);
    process.once("exit", onExit);
    if (poll !== undefined) ctx.report({ level: "info", text: `took over ${where()}` });
    start();
    return true;
  };
  /** A directory that cannot be watched: reported, the watcher stops, `onFatal` hears it. */
  function unwatchable(dir: string, e: Error): void {
    if (closed) return;
    const error = new Error(`Cannot watch ${dir}: ${e.message}`, { cause: e });
    ctx.report({ level: "error", text: error.message });
    shutdown();
    options.onFatal?.(error);
  }
  /** A refused API key: reported once, the watcher stops and `onFatal` hears it once. */
  function die(e: PlatformError): void {
    if (closed) return;
    // A run may have reported the same refusal already.
    fatal = e.message;
    if (!lastError?.startsWith(e.message)) ctx.report({ level: "error", text: e.message });
    // Terminal: stop for good and hand the file to a waiting watcher.
    shutdown();
    options.onFatal?.(e);
  }
  /**
   * The one way a watcher stops — `close()`, a refused API key, a directory that cannot be
   * watched: nothing pending runs, an in-flight run never writes (`owns()`), the lock is
   * released and a waiting watcher takes over.
   */
  function shutdown(): void {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    clearInterval(poll);
    for (const t of catchUpTimers) clearTimeout(t);
    timer = undefined;
    pending = false;
    stop?.();
    const set = waiting.get(lock);
    set?.delete(tryOwn);
    if (set?.size === 0) waiting.delete(lock);
    if (active) {
      active = false;
      process.removeListener("exit", onExit);
      release(lock, token);
    }
    settleIdle();
  }

  if (!tryOwn()) {
    const other = holder > 0 && holder !== process.pid ? ` (process ${holder})` : "";
    ctx.report({
      level: "info",
      text: `${where()} is already generated by another watcher${other}; this one takes over when it stops`,
    });
    let set = waiting.get(lock);
    if (!set) waiting.set(lock, (set = new Set()));
    set.add(tryOwn);
    poll = setInterval(tryOwn, LOCK_POLL_MS);
    poll.unref?.();
    resolveReady();
  }

  return {
    ready,
    stats,
    get active() {
      return active;
    },
    idle: () =>
      new Promise<void>((resolve) => {
        idleWaiters.push(resolve);
        settleIdle();
      }),
    close: shutdown,
  };
}
