import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import type { TranslationSync } from "./TranslationSync";
import type { TranslationData } from "../types";
import { atomicWriteFile } from "../utils/atomicWrite";
import { emptyDictionary, hasOwnKey } from "../utils/dictionary";
import {
  detectJsonStyle,
  isCompleteJsonStyle,
  resolveJsonStyle,
  type JsonStyle,
} from "../utils/jsonStyle";
import {
  isGroup,
  isNested,
  parseTree,
  placesFor,
  setNested,
  setValue,
  stringifyTree,
  type Entry,
  type Group,
} from "./CatalogTree";

/**
 * The merge writer of `comvi translate`. Unlike a pull, which makes
 * each file hold the platform's catalog, it only fills gaps:
 *
 * - Only keys of the local source catalog are written, and only where the
 *   local target is missing: absent, `null` or `""`. A whitespace-only value
 *   is a value, as on the platform.
 * - A non-empty local value is never overwritten; one that differs from the
 *   platform's is reported.
 * - Everything else in the file stays: local-only keys, and the shape. A
 *   nested file stays nested, a flat one flat; a new file takes the shape of
 *   the source file.
 * - A file keeps its indentation, line endings and final newline; a new
 *   file takes the source file's.
 * - A key that cannot nest (`a.b` under a leaf `a`, or a leaf `a` over an
 *   object `a`) is reported and not written.
 * - Every destination is planned and judged before the first write, with the
 *   checks a pull applies: a name that is not a plain path segment, a path
 *   that leaves the translations directory (symlinks included), two catalogs
 *   in one file, or a file one catalog needs as a directory throws, and
 *   nothing is written.
 * - Each file is read right before it is written, and written atomically.
 *   An edit made between that read and the rename is lost: nobody else is
 *   expected to write the same files during a run.
 */

export interface MergeOptions {
  sync: TranslationSync;
  defaultNamespace?: string;
  /** The source locale in its local spelling: its files give new files their shape. */
  sourceLocale: string;
  /** The local source catalog, flattened: namespace → key → value. */
  source: Record<string, Record<string, string>>;
  /** The platform's values: target locale (local spelling) → namespace → key → value. */
  targets: Record<string, Record<string, Record<string, string>>>;
  /** Called after each file is written, so a caller knows what is on disk if the merge throws. */
  onFileWritten?: (file: MergeFileReport) => void;
}

export interface MergeFileReport {
  locale: string;
  namespace: string;
  filePath: string;
  /** The file did not exist and was written. */
  created: boolean;
  /** Keys written from the platform. */
  filled: string[];
  /** Keys with a local value that differs from the platform's; kept as they are. */
  differ: string[];
  /** Keys that could not be written into the file's structure. */
  collisions: string[];
  /** Source keys with a non-empty source whose target is still missing. */
  missing: string[];
}

export interface MergeReport {
  files: MergeFileReport[];
  /** Files that could not be read, judged or written; left as they were. */
  errors: Array<{ locale: string; namespace: string; filePath?: string; message: string }>;
}

/**
 * Judge every catalog path the merge may write, together with the source's,
 * as a pull judges its plan. Throws a VALIDATION_FAILED TypegenError.
 */
export async function assertMergePaths(
  sync: TranslationSync,
  defaultNamespace: string | undefined,
  sourceLocale: string,
  namespaces: string[],
  targets: string[],
): Promise<void> {
  const locales = [sourceLocale, ...targets];
  const translations: TranslationData = emptyDictionary();
  for (const locale of locales) {
    translations[locale] = emptyDictionary();
    for (const namespace of namespaces) translations[locale][namespace] = emptyDictionary();
  }
  await sync.assertWritable({ locales, namespaces, translations }, { defaultNamespace });
}

/**
 * `report` is filled as the merge goes: a caller that passes its own still
 * knows every file judged and written so far if the merge throws.
 */
export async function mergeMissing(
  options: MergeOptions,
  report: MergeReport = { files: [], errors: [] },
): Promise<MergeReport> {
  await assertMergePaths(
    options.sync,
    options.defaultNamespace,
    options.sourceLocale,
    Object.keys(options.source),
    Object.keys(options.targets),
  );

  for (const [locale, remoteNamespaces] of Object.entries(options.targets)) {
    for (const [namespace, sourceCatalog] of Object.entries(options.source)) {
      let filePath: string | undefined;
      let file: MergeFileReport;
      try {
        filePath = await options.sync.catalogPath(locale, namespace, options.defaultNamespace);
        file = await mergeFile(
          options,
          locale,
          namespace,
          filePath,
          sourceCatalog,
          remoteNamespaces[namespace],
        );
      } catch (error) {
        report.errors.push({
          locale,
          namespace,
          filePath,
          message: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      report.files.push(file);
      if (file.filled.length > 0) options.onFileWritten?.(file);
    }
  }

  return report;
}

async function mergeFile(
  options: MergeOptions,
  locale: string,
  namespace: string,
  filePath: string,
  sourceCatalog: Record<string, string>,
  remote: Record<string, string> | undefined,
): Promise<MergeFileReport> {
  const result: MergeFileReport = {
    locale,
    namespace,
    filePath,
    created: false,
    filled: [],
    differ: [],
    collisions: [],
    missing: [],
  };

  const text = await readIfExists(filePath);
  const root = text === null ? (new Map() as Group) : parseCatalog(text, filePath);
  const leaves = indexLeaves(root, filePath);
  // A new or empty file takes the shape of the source file.
  const nested = root.size === 0 ? await sourceIsNested(options, namespace) : isNested(root);

  for (const key of Object.keys(sourceCatalog)) {
    const value = remote && hasOwnKey(remote, key) ? remote[key] : undefined;
    if (!value) continue;

    const leaf = leaves.get(key);
    if (leaf) {
      if (isMissing(leaf.value)) {
        setValue(leaf, value);
        result.filled.push(key);
      } else if (leaf.value !== value) {
        result.differ.push(key);
      }
    } else if (!nested) {
      root.set(key, { name: JSON.stringify(key), value, text: JSON.stringify(value) });
      result.filled.push(key);
    } else if (placeNested(root, key, value, leaves)) {
      result.filled.push(key);
    } else {
      result.collisions.push(key);
    }
  }

  const filled = new Set(result.filled);
  for (const [key, sourceValue] of Object.entries(sourceCatalog)) {
    if (sourceValue === "" || filled.has(key)) continue;
    const leaf = leaves.get(key);
    if (!leaf || isMissing(leaf.value)) result.missing.push(key);
  }

  if (result.filled.length > 0) {
    await fs.mkdir(dirname(filePath), { recursive: true });
    const own = detectJsonStyle(text);
    const style = resolveJsonStyle(
      own,
      isCompleteJsonStyle(own) ? {} : await sourceStyle(options, namespace),
    );
    await atomicWriteFile(filePath, stringifyTree(root, style));
    result.created = text === null;
  }

  return result;
}

/** The same "missing" as the platform's: absent, `null` or `""`. */
function isMissing(value: Entry["value"]): boolean {
  return value === null || value === "";
}

async function readIfExists(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function parseCatalog(text: string, filePath: string): Group {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON in ${filePath}: ${(error as Error).message}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid translation file ${filePath}: expected a JSON object`);
  }
  return parseTree(text);
}

/** Each dotted key of the file and the entry that holds its value. */
function indexLeaves(root: Group, filePath: string): Map<string, Entry> {
  const leaves = new Map<string, Entry>();
  const visit = (group: Group, prefix: string) => {
    for (const [prop, entry] of group) {
      const key = prefix + prop;
      if (isGroup(entry.value)) {
        visit(entry.value, `${key}.`);
      } else if (entry.value === undefined) {
        throw new Error(
          `Invalid translation value in ${filePath}: key "${key}" is not a string or a nested object`,
        );
      } else if (leaves.has(key)) {
        throw new Error(
          `Duplicate translation key in ${filePath}: "${key}" is defined both as a flat key and through nesting`,
        );
      } else {
        leaves.set(key, entry);
      }
    }
  };
  visit(root, "");
  return leaves;
}

/**
 * Nest `key` along its dots, in the deepest group with room that is a prefix of it. An empty
 * leaf on the way gives way to an object; a non-empty leaf on the way, or an object where the
 * value goes, leaves no room. When no group has room it is a collision and nothing is changed.
 */
function placeNested(root: Group, key: string, value: string, leaves: Map<string, Entry>): boolean {
  for (const { group, rest } of placesFor(root, key)) {
    const segment = rest.split(".", 1)[0]!;
    const blocker = group.get(segment);
    if (blocker && !isMissing(blocker.value)) continue;
    // The empty leaf is no longer a key of the file.
    if (blocker) leaves.delete(key.slice(0, key.length - rest.length) + segment);
    setNested(group, rest, value);
    return true;
  }
  return false;
}

async function sourcePath(options: MergeOptions, namespace: string): Promise<string> {
  return options.sync.catalogPath(options.sourceLocale, namespace, options.defaultNamespace);
}

/** Only a layout to borrow: a source that cannot be read does not stop the write. */
async function sourceStyle(options: MergeOptions, namespace: string): Promise<JsonStyle> {
  try {
    return detectJsonStyle(await readIfExists(await sourcePath(options, namespace)));
  } catch {
    return {};
  }
}

async function sourceIsNested(options: MergeOptions, namespace: string): Promise<boolean> {
  const path = await sourcePath(options, namespace);
  const text = await readIfExists(path);
  return text !== null && isNested(parseCatalog(text, path));
}
