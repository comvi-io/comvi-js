import { promises as fs } from "node:fs";
import { relative, sep } from "node:path";
import { DEFAULT_NAMESPACE } from "../defaults";
import { ErrorCodes, TypegenError } from "../utils/errors";
import { ANY, AppExports, collectKeyUses, type FileUses, type KnownKeys } from "./KeyUses";
import { isTextSource, linesOf, parseSource, UnreadableSource } from "./SourceParser";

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
   * `dynamic`: a call may ask for this key. `text`: the key, or a text that may become it, is
   * written in the code. `unread`: a file could not be read.
   */
  reason: "dynamic" | "text" | "unread";
  file: string;
  line: number;
  /** What the code there can produce, `*` for what is not known. Absent for `unread`. */
  pattern?: string;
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
  /** Files that could not be read: they may use any key. */
  unread: UnreadFile[];
  /** `keep` patterns that match no key. */
  unmatchedKeep: string[];
}

/** What a generated declaration carries whatever it is called (`@comvi/typegen`). */
const GENERATED = "this file is generated from your translation schema";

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
function* matchingKeys(sorted: string[], pattern: string): Generator<string> {
  const start = pattern.split(ANY, 1)[0];
  let low = 0;
  for (let high = sorted.length; low < high;) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < start) low = middle + 1;
    else high = middle;
  }
  const test = patternTest(pattern, ANY);
  for (let i = low; i < sorted.length && sorted[i].startsWith(start); i++)
    if (test(sorted[i])) yield sorted[i];
}

/**
 * Which keys of the source catalog the code never uses. A wrong "unused" costs a translation, so
 * a key is called unused only when no text of the code can be a part of it and every translator
 * is accounted for (see `KeyUses.ts`).
 */
export async function findUnusedKeys(options: UnusedKeysOptions): Promise<UnusedKeysReport> {
  const namespaces = Object.keys(options.keys).sort();
  const keys = new Map(namespaces.map((ns) => [ns, [...options.keys[ns]].sort()]));
  const label = (namespace: string, key: string) =>
    namespace === DEFAULT_NAMESPACE ? key : `${namespace}:${key}`;
  const ids = namespaces.flatMap((ns) => keys.get(ns)!.map((key) => label(ns, key))).sort();
  const all = new Set([...keys.values()].flat());
  const sorted = [...all].sort();

  const { files, unread, count } = await readFiles(options, {
    has: (text) => all.has(text),
    matches: (pattern) => matchingKeys(sorted, pattern).next().done !== true,
  });
  if (count === 0)
    throw new TypegenError(
      "the source files are all generated declarations: nothing to look for keys in",
      ErrorCodes.VALIDATION_FAILED,
    );

  // A translator that got lost may be called with the `ns` of an object no other call takes.
  const loose = [...files.values()].flatMap((file) => file.looseNamespaces);
  const uses = [...files].flatMap(([file, found]) =>
    found.uses.map((use) => ({
      ...use,
      file,
      namespaces:
        use.kind === "lost"
          ? [use.namespaces, ...loose].reduce((a, b) => a && b && [...a, ...b])
          : use.namespaces,
    })),
  );

  const used = new Set<string>();
  const doubts = new Map<string, PossiblyUsedKey>();
  // What says most about a key comes first: its text, then the pattern with the longest known part.
  const known = (pattern: string) =>
    pattern.includes(ANY) ? pattern.split(ANY).join("").length : Infinity;
  const weight = ({ pattern, kind }: (typeof uses)[number]) => [
    kind === "read" && !pattern.includes(ANY) ? 1 : 0,
    known(pattern),
    kind === "text" ? 0 : 1,
  ];
  const judged = new Set<string>();
  for (const use of uses.sort((a, b) => {
    const [x, y] = [weight(a), weight(b)];
    const i = x.findIndex((value, at) => value !== y[at]);
    return i < 0 ? 0 : y[i] - x[i];
  })) {
    const { pattern, kind, file, line } = use;
    const id = JSON.stringify([use.namespaces, pattern, kind]);
    if (judged.has(id)) continue;
    judged.add(id);
    for (const namespace of new Set(use.namespaces ?? namespaces))
      for (const key of matchingKeys(keys.get(namespace) ?? [], pattern)) {
        const id = label(namespace, key);
        if (kind === "read" && !pattern.includes(ANY)) used.add(id);
        else if (!used.has(id) && !doubts.has(id))
          doubts.set(id, {
            key: id,
            reason: kind === "text" ? "text" : "dynamic",
            file,
            line,
            pattern: shown(pattern),
          });
      }
  }

  const kept = options.keep.map((pattern) => ({ pattern, test: patternTest(pattern, "*") }));
  const rest = ids.filter((id) => !used.has(id) && !kept.some(({ test }) => test(id)));
  const [first] = unread;
  if (first)
    for (const id of rest)
      if (!doubts.has(id))
        doubts.set(id, { key: id, reason: "unread", file: first.file, line: first.line ?? 1 });

  return {
    files: count,
    unused: rest.filter((id) => !doubts.has(id)),
    possiblyUsed: rest.flatMap((id) => doubts.get(id) ?? []),
    unread,
    unmatchedKeep: kept.filter(({ test }) => !ids.some(test)).map(({ pattern }) => pattern),
  };
}

/**
 * Reads every file, and again the ones that hold a name another file turned out to export a
 * translator by.
 */
async function readFiles(
  { files: paths, base }: UnusedKeysOptions,
  keys: KnownKeys,
): Promise<{ files: Map<string, FileUses>; unread: UnreadFile[]; count: number }> {
  const app = new AppExports();
  const files = new Map<string, FileUses>();
  const unread: UnreadFile[] = [];
  let count = 0;

  /** Returns the names that other files may now read otherwise. */
  const scan = (path: string, text: string): string[] => {
    const file = posix(relative(base, path));
    try {
      const found = isTextSource(path)
        ? readText(text, keys, app)
        : collectKeyUses(parseSource(path, text), keys, app, path);
      files.set(file, found);
      return app.add(found.exports, path);
    } catch (error) {
      // Whatever went wrong, the uses in this file are not known.
      const known = error instanceof UnreadableSource;
      const { message, line } = error as UnreadableSource;
      files.delete(file);
      unread.push({
        file,
        ...(line === undefined ? {} : { line }),
        message: known ? message : `cannot be analysed: ${message}`,
      });
      return [];
    }
  };

  let queue = paths;
  let names: string[] = [];
  const done = new Set<string>();
  while (queue.length > 0) {
    const changed: string[] = [];
    for (const path of queue) {
      if (done.has(path)) continue;
      let text: string;
      try {
        text = await fs.readFile(path, "utf-8");
      } catch (error) {
        done.add(path);
        count++;
        unread.push({ file: posix(relative(base, path)), message: (error as Error).message });
        continue;
      }
      if (names.length === 0) {
        if (text.slice(0, 2000).includes(GENERATED)) {
          done.add(path);
          continue;
        }
        count++;
      } else if (!names.some((name) => text.includes(name))) continue;
      const failed = unread.length;
      changed.push(...scan(path, text));
      if (unread.length > failed) done.add(path);
    }
    names = changed;
    queue = names.length > 0 ? paths : [];
  }
  return { files, unread, count };
}

/**
 * A template no parser is at hand for (`.astro`, `.mdx`, `.html`). Any quoted text may be a key or
 * a part of one, and a call of `t` with anything but one quoted text may read any.
 */
function readText(text: string, keys: KnownKeys, app: AppExports): FileUses {
  const uses: FileUses["uses"] = [];
  const lineAt = linesOf(text);
  const add = (pattern: string, at: number) => {
    if (
      pattern.includes(ANY)
        ? /[\p{L}\p{N}]/u.test(pattern) && keys.matches(pattern)
        : keys.has(pattern)
    )
      uses.push({ pattern, namespaces: null, line: lineAt(at), kind: "text" });
  };
  for (const quote of [`"`, "'", "`"]) {
    const next = (after: number) => text.indexOf(quote, after);
    // An apostrophe opens nothing: every pair of neighbours is looked at.
    for (
      let from = next(0), to = next(from + 1);
      from >= 0 && to >= 0;
      from = to, to = next(to + 1)
    ) {
      const between = text.slice(from + 1, to);
      add(between.replace(/\$\{[^]*\}/, ANY), from);
      if (/^\s*\+/.test(text.slice(to + 1, to + 50))) add(between + ANY, from);
      if (/\+\s*$/.test(text.slice(Math.max(0, from - 50), from))) add(ANY + between, from);
    }
  }
  const names = ["\\$?t", ...app.names().map((name) => name.replace(/\$/g, "\\$"))].join("|");
  const reads = new RegExp(
    // A call, an `i18nKey`, and `t` under another name.
    `(?<![\\w$])(?:(?:${names})\\(|:?i18n-?[kK]ey=\\{?)\\s*(?!\\))|\\bt\\s*:\\s*[\\w$]+[^{}]*\\}\\s*=|\\.t\\b(?!\\s*\\()|\\.ns\\(`,
    "g",
  );
  for (const match of text.matchAll(reads)) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 500);
    const isCall = /[({=]\s*$/.test(match[0]) && !match[0].endsWith(".ns(");
    // A bound attribute holds an expression, not a key.
    const isKey =
      /^(["'])(?:(?!\1).)*\1\s*(?:[,)}/>]|[\w:@-]+=)/.test(after) && !match[0].startsWith(":");
    const template = /^`([^`]*)`\s*[,)}]/.exec(after)?.[1].replace(/\$\{[^]*\}/, "");
    // What is written of such a key was found above.
    if (isCall && (isKey || (template && /[\p{L}\p{N}]/u.test(template)))) continue;
    uses.push({ pattern: ANY, namespaces: null, line: lineAt(match.index), kind: "read" });
  }
  return { uses, exports: new Map(), looseNamespaces: [] };
}
