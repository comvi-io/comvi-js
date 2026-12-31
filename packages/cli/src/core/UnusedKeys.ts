import { promises as fs } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { DEFAULT_NAMESPACE } from "../defaults";
import {
  ANY,
  collectKeyUses,
  Project,
  type FileUses,
  type KeyUse,
  type ModuleExports,
} from "./KeyUses";
import { hasOwnKey } from "../utils/dictionary";
import { isTextSource, parseSource, UnreadableSource } from "./SourceParser";

export interface UnusedKeysOptions {
  /** The source catalog: namespace → its keys. */
  keys: Record<string, string[]>;
  /** Absolute paths. */
  files: string[];
  /** Reported paths are relative to it. */
  base: string;
  /** Key patterns (`*` is any text) that count as used. */
  keep: string[];
}

export interface PossiblyUsedKey {
  key: string;
  /**
   * `dynamic`: a key built at run time may be this one. `text`: the key, or a text that may
   * become it, is written in the code outside a call of `t()`. `unread`: a file could not be read.
   */
  reason: "dynamic" | "text" | "unread";
  file: string;
  line: number;
  /** What the code there can produce, `*` for what is not known. Absent for `unread`. */
  pattern?: string;
}

export interface DynamicKeyPlace {
  file: string;
  line: number;
  /** `*` alone: any key. */
  pattern: string;
  /** `null`: any namespace. */
  namespaces: string[] | null;
}

export interface UnreadFile {
  file: string;
  line?: number;
  message: string;
}

export interface UnusedKeysReport {
  /** How many source files were read. */
  files: number;
  /** Keys no source file uses. Empty while a file is unread. */
  unused: string[];
  /** Keys whose use cannot be told, each with the most specific place. */
  possiblyUsed: PossiblyUsedKey[];
  /** Every place that builds a key at run time. */
  dynamic: DynamicKeyPlace[];
  /** Files that could not be read: they may use any key. */
  unread: UnreadFile[];
  /** `keep` patterns that match no key. */
  unmatchedKeep: string[];
}

type FilesRead = { file: string; uses: FileUses }[];

/** What a generated declaration carries whatever it is called (`@comvi/typegen`). */
const GENERATED = "this file is generated from your translation schema";
const MODULE_EXTENSION = /(?:\.svelte)?\.(?:[cm]?[jt]s|[jt]sx|vue|svelte)$/;

/** The path other modules import a file by. */
const moduleName = (path: string) => path.replace(MODULE_EXTENSION, "").replace(/[\\/]index$/, "");

const posix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));
const shown = (pattern: string) => pattern.split(ANY).join("*");

function patternTest(pattern: string, any: string): (key: string) => boolean {
  const parts = pattern.split(any);
  if (parts.length === 1) return (key) => key === pattern;
  const test = new RegExp(
    `^${parts.map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("[^]*")}$`,
  );
  return (key) => key.startsWith(parts[0]) && test.test(key);
}

/** The keys that match `pattern`, of a sorted list: only those with its known start are tested. */
function matchingKeys(sorted: string[], pattern: string): string[] {
  const start = pattern.slice(0, pattern.indexOf(ANY));
  let low = 0;
  for (let high = sorted.length; low < high;) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < start) low = middle + 1;
    else high = middle;
  }
  const test = patternTest(pattern, ANY);
  const found: string[] = [];
  for (let i = low; i < sorted.length && sorted[i].startsWith(start); i++)
    if (test(sorted[i])) found.push(sorted[i]);
  return found;
}

/**
 * Which keys of the source catalog the code never uses. A wrong "unused" costs a translation, so
 * whatever cannot be read puts the keys it may use in doubt instead.
 */
export async function findUnusedKeys(options: UnusedKeysOptions): Promise<UnusedKeysReport> {
  const { base } = options;
  const namespaces = Object.keys(options.keys).sort();
  const keys = Object.fromEntries(namespaces.map((ns) => [ns, [...options.keys[ns]].sort()]));
  const label = (namespace: string, key: string) =>
    namespace === DEFAULT_NAMESPACE ? key : `${namespace}:${key}`;
  const all = new Set(namespaces.flatMap((namespace) => keys[namespace]));
  const sorted = [...all].sort();
  const matching = new Map<string, boolean>();
  const project: Project = new Project(
    (text) => all.has(text),
    (pattern) => {
      let known = matching.get(pattern);
      if (known === undefined) {
        known = matchingKeys(sorted, pattern).length > 0;
        matching.set(pattern, known);
      }
      return known;
    },
    (file, source) => resolveModules(project, file, source),
  );

  const unread: UnreadFile[] = [];
  const { read, count } = await readFiles(options.files, project, (file, error) =>
    unread.push({
      file: posix(relative(base, file)),
      ...(error.line === undefined ? {} : { line: error.line }),
      message: error.message,
    }),
  );

  const used = new Set<string>();
  const doubts = new Map<string, PossiblyUsedKey>();
  const uses = read.flatMap(({ file, uses: found }) =>
    found.uses.map((use) => ({ ...use, file: posix(relative(base, file)) })),
  );
  const each = (use: { namespaces: string[] | null }, act: (namespace: string) => void) =>
    (use.namespaces ?? namespaces).filter((ns) => hasOwnKey(keys, ns)).forEach(act);
  const sets = new Map(namespaces.map((namespace) => [namespace, new Set(keys[namespace])]));

  const patterns: (KeyUse & { file: string })[] = [];
  for (const use of uses) {
    if (use.pattern.includes(ANY)) patterns.push(use);
    else if (use.kind === "read")
      each(use, (namespace) => {
        if (sets.get(namespace)!.has(use.pattern)) used.add(label(namespace, use.pattern));
      });
  }
  const doubt = (id: string, place: Omit<PossiblyUsedKey, "key">) => {
    if (!used.has(id) && !doubts.has(id)) doubts.set(id, { key: id, ...place });
  };
  const inText = [
    ...uses
      .filter((use) => use.kind === "text" && !use.pattern.includes(ANY))
      .map(({ pattern, file, line }) => ({ text: pattern, file, line })),
    ...read.flatMap(({ file, uses: found }) =>
      [...found.literals].map(([text, line]) => ({
        text,
        file: posix(relative(base, file)),
        line,
      })),
    ),
  ];
  for (const { text, file, line } of inText)
    for (const namespace of namespaces)
      if (sets.get(namespace)!.has(text))
        doubt(label(namespace, text), { reason: "text", file, line, pattern: text });

  // The narrowest pattern first: it is the place that says most about a key.
  const known = (pattern: string) => pattern.split(ANY).join("").length;
  patterns.sort((a, b) => known(b.pattern) - known(a.pattern));
  const judged = new Set<string>();
  for (const { pattern, namespaces: from, file, line, kind } of patterns) {
    const id = JSON.stringify([from, pattern]);
    if (judged.has(id)) continue;
    judged.add(id);
    each({ namespaces: from }, (namespace) => {
      for (const key of matchingKeys(keys[namespace], pattern))
        doubt(label(namespace, key), {
          reason: kind === "text" ? "text" : "dynamic",
          file,
          line,
          pattern: shown(pattern),
        });
    });
  }

  const kept = options.keep.map((pattern) => ({ pattern, test: patternTest(pattern, "*") }));
  const ids = namespaces.flatMap((namespace) =>
    keys[namespace].map((key) => label(namespace, key)),
  );
  const isKept = (id: string) => kept.some(({ test }) => test(id));
  const rest = ids.filter((id) => !used.has(id) && !isKept(id)).sort();
  const [first] = unread;
  if (first)
    for (const id of rest) doubt(id, { reason: "unread", file: first.file, line: first.line ?? 1 });

  return {
    files: count,
    unused: rest.filter((id) => !doubts.has(id)),
    possiblyUsed: rest.filter((id) => doubts.has(id)).map((id) => doubts.get(id)!),
    dynamic: uses
      .filter((use) => use.kind !== "text" && use.pattern.includes(ANY))
      .map(({ file, line, pattern, namespaces: from }) => ({
        file,
        line,
        pattern: shown(pattern),
        namespaces: from,
      })),
    unread,
    unmatchedKeep: kept.filter(({ test }) => !ids.some(test)).map(({ pattern }) => pattern),
  };
}

/** The modules that may answer an import: by path, or by the end of it for `@/x` and the like. */
function resolveModules(project: Project, file: string, source: string): ModuleExports[] {
  const path = source.replace(/\?.*$/, "");
  if (path.startsWith(".")) {
    const found = project.modules.get(moduleName(resolve(dirname(file), path)));
    return found ? [found] : [];
  }
  const alias = /^(?:@|~|~~|#|\$lib|src)\/(.+)$/.exec(path);
  if (!alias) return [];
  const end = sep + moduleName(alias[1]).split("/").join(sep);
  return [...project.modules].filter(([name]) => name.endsWith(end)).map(([, module]) => module);
}

/**
 * Reads every file, and again each one that what the others told concerns: a constant it
 * imports, a function that receives its `t`, another name `t` goes by.
 */
async function readFiles(
  files: string[],
  project: Project,
  onUnread: (file: string, error: UnreadableSource) => void,
): Promise<{ read: FilesRead; count: number }> {
  const results = new Map<string, FileUses>();
  const functions = new Map<string, Set<string>>();
  const unread = new Set<string>();
  const generated = new Set<string>();

  const scan = async (file: string) => {
    const text = await fs.readFile(file, "utf-8");
    if (text.slice(0, 2000).includes(GENERATED)) {
      generated.add(file);
      return;
    }
    let found: FileUses;
    try {
      found = isTextSource(file)
        ? readText(text, project)
        : collectKeyUses(file, parseSource(file, text), project);
    } catch (error) {
      if (!(error instanceof UnreadableSource)) throw error;
      unread.add(file);
      onUnread(file, error);
      return;
    }
    results.set(file, found);
    if (found.exports) project.modules.set(moduleName(file), found.exports);
    for (const name of found.functions) {
      const places = functions.get(name) ?? new Set();
      places.add(file);
      functions.set(name, places);
    }
  };

  const facts = [project.names, project.returns, project.getters];
  let queue = files;
  const retried = new Set<string>();
  while (queue.length > 0) {
    const before = facts.map((fact) => new Set(fact));
    for (const file of queue) await scan(file);

    const again = new Set<string>();
    const added = facts.flatMap((fact, i) => [...fact].filter((name) => !before[i].has(name)));
    for (const [file, { passes }] of results)
      for (const { fn, param } of passes)
        if (!project.params.has(param)) {
          project.params.add(param);
          for (const declaring of functions.get(fn) ?? []) again.add(declaring);
          // The caller too: a function may receive `t` and pass it on under the same name.
          if (functions.has(fn)) again.add(file);
        }
    if (added.length > 0)
      for (const file of results.keys()) {
        const text = await fs.readFile(file, "utf-8");
        if (added.some((name) => text.includes(name))) again.add(file);
      }
    for (const [file, { unresolved }] of results) {
      if (retried.has(file)) continue;
      if ([...unresolved].some((source) => resolveModules(project, file, source).length > 0)) {
        retried.add(file);
        again.add(file);
      }
    }
    queue = [...again].filter((file) => !unread.has(file)).sort();
  }

  const read = [...results].map(([file, uses]) => ({ file, uses }));
  for (const { uses } of read)
    for (const { fn, namespaces, line } of uses.passes)
      if (!functions.has(fn)) uses.uses.push({ pattern: ANY, namespaces, line, kind: "escape" });
  return { read, count: files.length - generated.size };
}

/**
 * A template no parser is at hand for (`.astro`, `.mdx`, `.html`): any quoted text may be a key,
 * and a call of `t` with anything but a quoted text may read any.
 */
function readText(text: string, project: Project): FileUses {
  const literals = new Map<string, number>();
  const uses: KeyUse[] = [];
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  for (const quote of [`"`, "'", "`"]) {
    let from = text.indexOf(quote);
    while (from >= 0) {
      // An apostrophe opens nothing: every pair of neighbours is looked at.
      const to = text.indexOf(quote, from + 1);
      if (to < 0) break;
      const between = text.slice(from + 1, to);
      if (project.isKey(between) && !literals.has(between)) literals.set(between, lineAt(from));
      from = to;
    }
  }
  const names = ["\\$?t", ...[...project.names].map((name) => name.replace(/\$/g, "\\$"))];
  const reads = new RegExp(
    `(?<![\\w$])(?:(?:${names.join("|")})\\(|i18n-?[kK]ey=\\{?|:i18n-key=")\\s*(?!\\))`,
    "g",
  );
  for (const match of text.matchAll(reads)) {
    const start = match.index + match[0].length;
    const rest = text.slice(start, start + 500);
    if (/^(["'])(?:(?!\1).)*\1\s*[,)}\s/>]/.test(rest) || /^`[^`$]*`\s*[,)}]/.test(rest)) continue;
    const head = /^`([^`$]+)\$\{/.exec(rest)?.[1] ?? "";
    uses.push({ pattern: head + ANY, namespaces: null, line: lineAt(match.index), kind: "read" });
  }
  return { uses, literals, passes: [], functions: new Set(), unresolved: new Set() };
}
