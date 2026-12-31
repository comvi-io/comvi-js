import { promises as fs } from "node:fs";
import { relative, sep } from "node:path";
import { DEFAULT_NAMESPACE } from "../defaults";
import { ErrorCodes, TypegenError } from "../utils/errors";

/** Any text, in a pattern made of code. No key has it. */
const ANY = "\0";
/** What a generated declaration carries whatever it is called (`@comvi/typegen`). */
const GENERATED = "this file is generated from your translation schema";

export interface KeyUsageOptions {
  /** The source catalog: namespace → its keys. */
  keys: Record<string, string[]>;
  /** Absolute paths. */
  files: string[];
  /** Reported paths are relative to it. */
  base: string;
  /** Key patterns (`*` is any text) that are not listed. */
  keep: string[];
}

export interface PossiblyUsedKey {
  key: string;
  file: string;
  line: number;
  /** What the code there writes of the key, `*` for what only the run knows. */
  pattern: string;
}
export interface KeyUsageReport {
  /** How many source files were read. */
  files: number;
  /** Keys no text of the code names. Not proof that nothing uses them: check them by hand. */
  notInCode: string[];
  /** Places that read a key only the run knows, `t(key)`: any key may be read there. */
  openReads: { file: string; line: number }[];
  /** Keys the code writes outside a call, or writes a part of. */
  possiblyUsed: PossiblyUsedKey[];
  /** Files that could not be read: they may use any key. */
  unread: { file: string; message: string }[];
  /** `keep` patterns that match no key. */
  unmatchedKeep: string[];
}

const posix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));

function toRegExp(pattern: string, any: string): RegExp {
  const parts = pattern.split(any).map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  return new RegExp(`^${parts.join("[^]*")}$`);
}

const QUOTES = [`"`, "'", "`"];
/** The escaped quotes of a text, as characters no code has. */
const ESCAPED = ["\uE000", "\uE001", "\uE002"];
const hideQuote = (escaped: string) => ESCAPED[QUOTES.indexOf(escaped[1])];
const showQuotes = (text: string) =>
  text.replace(/[\uE000-\uE002]/g, (hidden) => QUOTES[ESCAPED.indexOf(hidden)]);

const triplesOf = (text: string) =>
  Array.from({ length: Math.max(0, text.length - 2) }, (_, i) => text.slice(i, i + 3));

/** The index of the first of the sorted `names` that is not before `start`. */
function firstFrom(names: string[], start: string): number {
  let low = 0;
  for (let high = names.length; low < high;) {
    const middle = (low + high) >> 1;
    if (names[middle] < start) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The text right before a quoted key that a call or `<T>` reads: that key is in use. */
const READS = /(?:(?<![\w$])\$?t\(\s*|\bi18n-?[kK]ey\s*[=:]\s*\{?\s*)$/;
/** `t(key)`, `i18nKey={key}`: a key only the run knows. */
const OPEN_READ =
  /(?<![\w$])\$?t\(\s*(?!["'`)\s])|\bi18nKey=\{\s*(?!["'`\s])|:i18n-?[kK]ey="(?!['`])/g;

/** Every quoted text, and what is written of a template or of a sum. */
function* textsOf(text: string): Generator<{ pattern: string; at: number; read: boolean }> {
  for (const quote of QUOTES) {
    // An apostrophe opens nothing, so every pair of neighbours is looked at.
    let from = text.indexOf(quote);
    for (let to; from >= 0 && (to = text.indexOf(quote, from + 1)) >= 0; from = to) {
      let pattern = showQuotes(text.slice(from + 1, to));
      if (quote === "`")
        pattern = pattern
          .replace(/^(?:(?!\$\{)[^])*?\}/, ANY)
          .replace(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*(?:\}|$)/g, ANY);
      const before = text.slice(Math.max(0, from - 40), from);
      yield { pattern, at: from, read: READS.test(before) };
      if (/^\s*\+/.test(text.slice(to + 1, to + 40)))
        yield { pattern: pattern + ANY, at: from, read: false };
      if (/\+\s*$/.test(before)) yield { pattern: ANY + pattern, at: from, read: false };
    }
  }
}

/**
 * Looks for the keys in the text of the code, without parsing it. A key in quotes right after
 * `t(` or `i18nKey=` is in use. One in quotes elsewhere, or one that a template or a sum writes a
 * part of, is possibly used. The code names none of the rest.
 */
export async function findKeyUsage(options: KeyUsageOptions): Promise<KeyUsageReport> {
  /** By its text in the code: `title` and `shop:title` are both names of `shop:title`. */
  const named = new Map<string, Set<string>>();
  const ids: string[] = [];
  for (const [ns, keys] of Object.entries(options.keys))
    for (const key of keys) {
      const id = ns === DEFAULT_NAMESPACE ? key : `${ns}:${key}`;
      ids.push(id);
      for (const name of [key, `${ns}:${key}`])
        named.set(name, (named.get(name) ?? new Set()).add(id));
    }
  ids.sort();
  const names = [...named.keys()].sort();
  /** Every three characters in a row of the names: most text of the code has others. */
  const triples = new Set(names.flatMap((name) => triplesOf(name)));
  const kept = options.keep.map((pattern) => ({ pattern, test: toRegExp(pattern, "*") }));
  const used = new Set(ids.filter((id) => kept.some(({ test }) => test.test(id))));
  const possible = new Map<string, PossiblyUsedKey & { known: number }>();
  const openReads: KeyUsageReport["openReads"] = [];
  const unread: KeyUsageReport["unread"] = [];
  const matches = new Map<string, string[]>();
  let files = 0;

  for (const path of options.files) {
    const file = posix(relative(options.base, path));
    let text: string;
    try {
      // `it\'s` is the text `it's`, and its quote ends nothing.
      text = (await fs.readFile(path, "utf-8")).replace(/\\["'`]/g, hideQuote);
    } catch (error) {
      unread.push({ file, message: (error as Error).message });
      continue;
    }
    if (text.slice(0, 2000).includes(GENERATED)) continue;
    files++;
    const lineAt = (at: number) => text.slice(0, at).split("\n").length;
    for (const { pattern, at, read } of textsOf(text)) {
      if (pattern.length > 300 || !/[\p{L}\p{N}]/u.test(pattern)) continue;
      const open = pattern.includes(ANY);
      if (
        open &&
        !pattern
          .split(ANY)
          .flatMap(triplesOf)
          .every((triple) => triples.has(triple))
      )
        continue;
      let found: Iterable<string> | undefined = named.get(pattern);
      if (open) {
        if (!matches.has(pattern)) {
          const test = toRegExp(pattern, ANY);
          const start = pattern.slice(0, pattern.indexOf(ANY));
          const hits: string[] = [];
          for (let i = firstFrom(names, start); names[i]?.startsWith(start); i++)
            if (test.test(names[i])) hits.push(...named.get(names[i])!);
          matches.set(pattern, hits);
        }
        found = matches.get(pattern);
      }
      for (const key of found ?? []) {
        if (read && !open) used.add(key);
        const known = open ? pattern.split(ANY).join("").length : Infinity;
        if (known > (possible.get(key)?.known ?? 0))
          possible.set(key, {
            key,
            file,
            line: lineAt(at),
            pattern: pattern.split(ANY).join("*"),
            known,
          });
      }
    }
    for (const { index } of text.matchAll(OPEN_READ)) openReads.push({ file, line: lineAt(index) });
  }
  if (files + unread.length === 0)
    throw new TypegenError(
      "the source files are all generated declarations: nothing to look for keys in",
      ErrorCodes.VALIDATION_FAILED,
    );
  return {
    files: files + unread.length,
    notInCode: ids.filter((id) => !used.has(id) && !possible.has(id)),
    openReads,
    possiblyUsed: ids.flatMap((id) => {
      const found = !used.has(id) && possible.get(id);
      return found ? [{ key: id, file: found.file, line: found.line, pattern: found.pattern }] : [];
    }),
    unread,
    unmatchedKeep: kept
      .filter(({ test }) => !ids.some((id) => test.test(id)))
      .map(({ pattern }) => pattern),
  };
}
