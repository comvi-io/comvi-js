import { promises as fs } from "node:fs";
import { relative, sep } from "node:path";
import { DEFAULT_NAMESPACE } from "../defaults";
import { ErrorCodes, TypegenError } from "../utils/errors";
import {
  allOf,
  ANY,
  AppExports,
  collectKeyUses,
  saysSomething,
  type FileUses,
  type KnownKeys,
} from "./KeyUses";
import { camelize, isTextSource, linesOf, parseSource, UnreadableSource } from "./SourceParser";

export interface UnusedKeysOptions {
  /** The source catalog: namespace → its keys. */
  keys: Record<string, string[]>;
  /** Absolute paths. */
  files: string[];
  /** Reported paths are relative to it. */
  base: string;
  /** Key patterns (`*` is any text) that count as used. */
  keep: string[];
  /** The namespace of each translation file, by its absolute path. */
  catalogs: ReadonlyMap<string, string>;
}

export interface PossiblyUsedKey {
  key: string;
  file: string;
  line: number;
  /** What the code there writes of the key, `*` for what only the run knows. */
  pattern: string;
}

/** Keys no text of the code names, while some place in it reads keys only the run knows. */
export interface UnnamedKeys {
  keys: string[];
  /** Those places: `t(key)`, a `t` given to a function. Any of them may read any of the keys. */
  places: { file: string; line: number }[];
}

export interface UnreadFile {
  file: string;
  line?: number;
  message: string;
}

export interface UnusedKeysReport {
  /** How many source files were read. */
  files: number;
  /** Keys no source file uses. Empty while a file is unread: its keys are `unnamed`. */
  unused: string[];
  unnamed: UnnamedKeys;
  /** Keys whose text, or a part of it, is in the code, each with the place that says most. */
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
    matches: (pattern) =>
      pattern.includes(ANY) ? !matchingKeys(sorted, pattern).next().done : all.has(pattern),
  });
  if (count === 0)
    throw new TypegenError(
      "the source files are all generated declarations: nothing to look for keys in",
      ErrorCodes.VALIDATION_FAILED,
    );

  // A translator that got lost may be called with the `ns` of an object no other call takes.
  const loose = allOf([...files.values()].flatMap((file) => file.looseNamespaces));
  const uses = [...files].flatMap(([file, found]) =>
    found.uses.map((use) => ({
      ...use,
      file,
      namespaces: use.kind === "lost" ? allOf([use.namespaces, loose]) : use.namespaces,
    })),
  );

  const kept = options.keep.map((pattern) => ({ pattern, test: patternTest(pattern, "*") }));
  const used = new Set(ids.filter((id) => kept.some(({ test }) => test(id))));
  const possible = new Map<string, PossiblyUsedKey>();
  const unnamed = new Set<string>();
  const places = new Map<string, { file: string; line: number }>();
  const matches = new Map<string, string[]>();
  /** The keys a use may be of: many uses are the same. */
  const keysOf = ({ namespaces: names, pattern }: (typeof uses)[number]) => {
    const id = JSON.stringify([names, pattern]);
    const found =
      matches.get(id) ??
      [...new Set(names ?? namespaces)].flatMap((namespace) =>
        [...matchingKeys(keys.get(namespace) ?? [], pattern)].map((key) => label(namespace, key)),
      );
    matches.set(id, found);
    return found;
  };

  const isExact = ({ kind, pattern }: (typeof uses)[number]) =>
    kind === "read" && !pattern.includes(ANY);
  for (const use of uses.filter(isExact)) for (const id of keysOf(use)) used.add(id);

  // A key is shown with the place that writes most of it: its text before a part.
  const known = (pattern: string) =>
    pattern.includes(ANY) ? pattern.split(ANY).join("").length : Infinity;
  const said = uses.filter((use) => !isExact(use) && saysSomething(use.pattern));
  for (const use of said.sort((a, b) => {
    const [x, y] = [known(a.pattern), known(b.pattern)];
    return x === y ? 0 : y - x;
  }))
    for (const key of keysOf(use))
      if (!used.has(key) && !possible.has(key))
        possible.set(key, { key, file: use.file, line: use.line, pattern: shown(use.pattern) });

  const isOpen = (id: string) => !used.has(id) && !possible.has(id);
  /** Whether one of these keys, all that a use may be of, is still open. */
  const areOpen = new Map<string[], boolean>();
  for (const use of uses.filter(({ pattern }) => !saysSomething(pattern))) {
    const all = keysOf(use);
    if (!areOpen.has(all)) {
      const found = all.filter(isOpen);
      areOpen.set(all, found.length > 0);
      for (const id of found) unnamed.add(id);
    }
    if (areOpen.get(all)) places.set(`${use.file}:${use.line}`, { file: use.file, line: use.line });
  }

  const rest = ids.filter(isOpen);
  const paths = new Map([...files.keys()].map((file, i) => [file, i]));
  const isUnnamed = (id: string) => unread.length > 0 || unnamed.has(id);
  return {
    files: count,
    unused: rest.filter((id) => !isUnnamed(id)),
    unnamed: {
      keys: rest.filter(isUnnamed),
      places: [...places.values()].sort(
        (a, b) => paths.get(a.file)! - paths.get(b.file)! || a.line - b.line,
      ),
    },
    possiblyUsed: ids.flatMap((id) => possible.get(id) ?? []),
    unread,
    unmatchedKeep: kept.filter(({ test }) => !ids.some(test)).map(({ pattern }) => pattern),
  };
}

/**
 * Reads every file, and again the ones that hold a name another file turned out to export a
 * translator by.
 */
async function readFiles(
  { files: paths, base, catalogs }: UnusedKeysOptions,
  keys: KnownKeys,
): Promise<{ files: Map<string, FileUses>; unread: UnreadFile[]; count: number }> {
  const app = new AppExports(catalogs);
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
      const { message, line } = error as UnreadableSource;
      const why =
        error instanceof RangeError
          ? "nested too deeply to read: leave it out with --exclude"
          : error instanceof UnreadableSource
            ? message
            : `cannot be analysed: ${message}`;
      files.delete(file);
      unread.push({
        file,
        ...(line === undefined ? {} : { line }),
        message: why,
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
      } else if (!names.some((name) => AppExports.isRead(name, text))) continue;
      const failed = unread.length;
      changed.push(...scan(path, text));
      if (unread.length > failed) done.add(path);
    }
    names = changed;
    queue = names.length > 0 ? paths : [];
  }
  return { files, unread, count };
}

/** Code that names `t` without using it: an import or a destructuring that renames nothing. */
const PLAIN_NAMES =
  /\b(?:import\s*(?:[\w$]+\s*,\s*)?|(?:const|let|var)\s*)\{(?:(?!\bas\b)[^{}:=])*\}|\b(?:const|let|var)\s+\$?t\s*=(?!=)/g;
/** `t` as a word of its own, not the end of "don’t". */
const TRANSLATE = /(?<![\p{L}\p{N}_$\\-])(?<!\p{L}['’])\$?t(?![\p{L}\p{N}_$'’-])/gu;
/** What follows a call of `t`, or an `i18nKey`, that says all: one plain text. */
const TEXT_ARGUMENT = /^(?:\?\.)?\(\s*(?:(?:(["'])(?:(?!\1)[^\\&])*\1|`[^`\\&$]*`)\s*[,)]|\))/;
const TEMPLATE_ARGUMENT = /^(?:\?\.)?\(\s*`([^`]*)`\s*[,)]/;
const TEXT_VALUE = /^\s*[=:]\s*\{?\s*(["'])(?:(?!\1)[^\\&])*\1/;
/** Other ways to a key that is not at hand. */
const ANY_KEY = [
  /(?:(?<![\w$.])|i18n\??\.)has(?:\?\.)?\((?!\s*(["'])(?:(?!\1)[^\\&])*\1\s*[,)])/,
  /\.ns\b|(?<![\w$])ns\(/,
  /\[\s*["'`](?:\$?t|has|ns)["'`]\s*\]/,
  /<T\b[^>]*\{\s*\.\.\.|\bT\s+as\b/,
  // The instance under another name.
  /(?<!i18n=\{)(?<=[(=:{,[]\s*)\$?i18n(?=\s*[)},\];\n])/,
];

/**
 * A template no parser is at hand for (`.astro`, `.mdx`, `.html`). Any quoted text may be a key or
 * a part of one. Whatever is done with a translator but a call with one plain text may read any.
 */
function readText(text: string, keys: KnownKeys, app: AppExports): FileUses {
  const uses: FileUses["uses"] = [];
  const lineAt = linesOf(text);
  const add = (written: string, at: number) => {
    // `\u0061` and `&amp;` are other texts than the ones written.
    const pattern = written.replace(/\\(?:u\{\w*\}|u\w{4}|x\w\w|[^])|&#?\w+;/g, ANY);
    if (saysSomething(pattern) && keys.matches(pattern))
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
      const between = text.slice(from + 1, to).replace(/\$\{[^]*\}/, ANY);
      add(between, from);
      if (/^\s*\+/.test(text.slice(to + 1, to + 50))) add(between + ANY, from);
      if (/\+\s*$/.test(text.slice(Math.max(0, from - 50), from))) add(ANY + between, from);
    }
  }

  const code = text.replace(PLAIN_NAMES, (names) => " ".repeat(names.length));
  const isPlain = ({ index, 0: name }: RegExpMatchArray): boolean => {
    const after = code.slice(index! + name.length, index! + name.length + 1000);
    // `"t"`: a text, or the name of a member, which `ANY_KEY` finds.
    if (/["'`]/.test(code[index! - 1] ?? "") && /^["'`]/.test(after)) return true;
    const template = TEMPLATE_ARGUMENT.exec(after)?.[1].replace(/\$\{[^]*\}/, "");
    // What is written of such a key was found above.
    return TEXT_ARGUMENT.test(after) || (template !== undefined && /[\p{L}\p{N}]/u.test(template));
  };
  const isPlainKey = ({ index, 0: name }: RegExpMatchArray) =>
    !name.startsWith(":") &&
    TEXT_VALUE.test(code.slice(index! + name.length, index! + name.length + 1000));
  const names = app.names().map((name) => name.replace(/\$/g, "\\$"));
  const named = names.length > 0 && new RegExp(`(?<![\\w$])(?:${names.join("|")})(?![\\w$])`);
  // The import may rename it, and a default export has the name of its file: `./use-shop`.
  const camelized = camelize(text);
  const lines = [
    [...code.matchAll(TRANSLATE)].find((match) => !isPlain(match)),
    [...code.matchAll(/:?\bi18n-?[kK]ey\b/g)].find((match) => !isPlainKey(match)),
    ...ANY_KEY.map((way) => way.exec(code)),
  ].flatMap((match) => (match ? [lineAt(match.index)] : []));
  const exported = named && named.exec(camelized);
  if (exported) lines.push(linesOf(camelized)(exported.index));
  if (lines.length > 0)
    uses.push({ pattern: ANY, namespaces: null, line: Math.min(...lines), kind: "read" });
  return { uses, exports: new Map(), looseNamespaces: [] };
}
