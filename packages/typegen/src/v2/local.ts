/**
 * A local directory of JSON catalogs as a wire schema v2 — the same schema the platform
 * route returns for the same catalogs (`build.ts`).
 *
 * Layout (the CDN's, `@comvi/core/cdn`): `<locale>.json` is the `default` namespace,
 * `<ns>/<locale>.json` namespace `ns` — the namespace NAMED `default`, whichever namespace
 * the platform project marks as its default (the CDN publishes the same way); with
 * `default/<locale>.json` beside `<locale>.json` the directory is refused. Another `fileTemplate` names the two parts with
 * `{languageTag}` and `{namespace}`. A catalog is read by the core's own rule
 * (`packages/core/src/flat.ts`): nested groups are flat keys (`{ "a": { "b": … } }` is the
 * key `a.b`, as `{ "a.b": … }` is); a collision's later leaf and an invalid leaf are warned
 * about and left out, as the core reports and leaves them out at runtime.
 *
 * Reading is per namespace and cached: {@link LocalSource.refresh} re-reads only the
 * namespaces it is told changed, and within them parses only a file whose text changed
 * (a file-system event without a change — an editor's touch, FSEvents replaying recent
 * history at watch start — costs a read, not a parse). {@link LocalSource.parsedFiles}
 * counts every file parsed: the watch-mode gate counts work, not milliseconds.
 */
import { unsafePathSegmentReason } from "./segment";
import fs from "node:fs";
import path from "node:path";
import { flat, type CatalogInput } from "./flat";
import { buildWireKey, type SchemaWarning, type TranslationParam } from "./build";
import { readMessage, type ReadMessage } from "./read";
import { byCodeUnit, record, WIRE_VERSION, type WireKey, type WireSchema } from "./wire";

export const DEFAULT_NAMESPACE = "default";
export const DEFAULT_FILE_TEMPLATE = "{namespace}/{languageTag}.json";

export interface LocalSourceOptions {
  /** The directory of catalogs. */
  dir: string;
  /** The locale whose messages define the types; the only locale, when there is one. */
  sourceLocale?: string;
  /** @default '{namespace}/{languageTag}.json' (and `{languageTag}.json` for `default`) */
  fileTemplate?: string;
}

/**
 * The comparison key for a locale code: the platform matches `pt_br`, `PT-BR` and `pt-BR` to
 * one locale (its normalizeLocaleCode: subtags split on - or _, empty ones dropped), so the CLI
 * and the generator do too. The CLI imports this one.
 */
export function localeKey(code: string): string {
  const trimmed = code.trim();
  const subtags = trimmed.split(/[-_]/).filter((subtag) => subtag.length > 0);
  return (subtags.length > 0 ? subtags.join("-") : trimmed).toLowerCase();
}

/** A catalog file that cannot be read: the schema keeps its last good reading. */
export class CatalogFileError extends Error {
  constructor(
    readonly file: string,
    reason: string,
    options?: ErrorOptions,
  ) {
    super(`${file}: ${reason}`, options);
    this.name = "CatalogFileError";
  }
}

interface FileRef {
  ns: string;
  locale: string;
  file: string;
}

function templateRegex(template: string): RegExp {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^${escaped
      .replace("\\{languageTag\\}", "(?<locale>[^/]+)")
      .replace("\\{namespace\\}", "(?<ns>[^/]+)")}$`,
  );
}

function listFiles(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(dir, rel));
    else if (entry.name.endsWith(".json")) out.push(rel);
  }
  return out;
}

/** A file's size, mtime and inode as one string; `""` when it cannot be stat'ed. */
export function stampOf(file: string): string {
  try {
    const st = fs.statSync(file);
    return `${st.size}:${st.mtimeMs}:${st.ino}`;
  } catch {
    return "";
  }
}

export class LocalSource {
  readonly dir: string;
  /** Files read since this source was created (only the namespaces refresh() was told). */
  readFiles = 0;
  /** Files parsed since this source was created (only those whose text changed). */
  parsedFiles = 0;
  private readonly template: RegExp;
  private readonly rootTemplate: RegExp | undefined;
  private readonly configuredSource: string | undefined;
  /** ns → locale → key → message read; the cache refresh() keeps. */
  private readonly read = new Map<string, Map<string, Record<string, ReadMessage>>>();
  /** ns → locale → file. */
  private files = new Map<string, Map<string, string>>();
  /** file → its last text and what was parsed from it. */
  private readonly parsed = new Map<
    string,
    { text: string; messages: Record<string, ReadMessage>; issues: SchemaWarning[] }
  >();
  /** Issues found while reading, per namespace (replaced when it is re-read). */
  private readonly issues = new Map<string, SchemaWarning[]>();

  constructor(options: LocalSourceOptions) {
    this.dir = path.resolve(options.dir);
    // One spelling, as the CLI's: `/` separators, and `.{extension}` is `.json`.
    const template = (options.fileTemplate ?? DEFAULT_FILE_TEMPLATE)
      .replace(/\\/g, "/")
      .replace("{extension}", "json");
    if (template.split("{languageTag}").length !== 2)
      throw new Error(`fileTemplate must contain {languageTag} once, received "${template}"`);
    this.template = templateRegex(template);
    // The default layout keeps the CDN's root files: `<locale>.json` is `default`.
    this.rootTemplate =
      template === DEFAULT_FILE_TEMPLATE ? templateRegex("{languageTag}.json") : undefined;
    this.configuredSource = options.sourceLocale;
  }

  /** The namespace `file` (absolute or relative to the dir) belongs to, or `undefined`. */
  namespaceOf(file: string): FileRef | undefined {
    const rel = path.relative(this.dir, path.resolve(this.dir, file)).split(path.sep).join("/");
    if (rel.startsWith("../")) return undefined;
    const m = rel.match(this.template) ?? (this.rootTemplate && rel.match(this.rootTemplate));
    if (!m?.groups) return undefined;
    // The CLI's rule (`segment.ts`): `.backup/en.json` is no catalog of a `.backup` namespace.
    const ns = m.groups.ns ?? DEFAULT_NAMESPACE;
    if (unsafePathSegmentReason(ns) || unsafePathSegmentReason(m.groups.locale)) return undefined;
    return { ns, locale: m.groups.locale, file: rel };
  }

  private scan(): void {
    const files = new Map<string, Map<string, string>>();
    let entries: string[];
    try {
      entries = listFiles(this.dir);
    } catch (e) {
      // The cause keeps the file system's code: a directory not there yet (`ENOENT`) is not a
      // broken one, and `@comvi/nuxt`'s `nuxt prepare` tells them apart by it.
      throw new Error(`Cannot read the catalogs directory ${this.dir}: ${(e as Error).message}`, {
        cause: e,
      });
    }
    for (const rel of entries.sort(byCodeUnit)) {
      const ref = this.namespaceOf(rel);
      if (!ref) continue;
      let byLocale = files.get(ref.ns);
      if (!byLocale) files.set(ref.ns, (byLocale = new Map()));
      // `<locale>.json` and `default/<locale>.json` are both the `default` namespace: reading
      // one of them would drop the other silently (`comvi pull` and `push` refuse it too).
      const previous = byLocale.get(ref.locale);
      if (previous !== undefined)
        throw new CatalogFileError(
          path.join(this.dir, rel),
          `Two catalogs of namespace ${JSON.stringify(ref.ns)}, locale ${JSON.stringify(ref.locale)}: ${previous} and ${rel} — keep one`,
        );
      byLocale.set(ref.locale, rel);
    }
    this.files = files;
  }

  private readNamespace(ns: string): void {
    const byLocale = new Map<string, Record<string, ReadMessage>>();
    const issues: SchemaWarning[] = [];
    for (const [locale, rel] of this.files.get(ns) ?? []) {
      const full = path.join(this.dir, rel);
      let text: string;
      try {
        text = fs.readFileSync(full, "utf8");
        this.readFiles++;
      } catch (e) {
        throw new CatalogFileError(full, (e as Error).message);
      }
      let file = this.parsed.get(full);
      if (file?.text !== text) {
        this.parsedFiles++;
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch (e) {
          throw new CatalogFileError(full, `invalid JSON (${(e as Error).message})`);
        }
        if (typeof json !== "object" || json === null || Array.isArray(json))
          throw new CatalogFileError(full, "a catalog is a JSON object of keys to messages");
        const messages = record<ReadMessage>();
        const fileIssues: SchemaWarning[] = [];
        // The core's own rule (flat.ts): nested groups are flat keys; what the runtime leaves
        // out (a collision's later leaf, an invalid leaf) is warned about and left out here
        // too, so the types name exactly the keys the runtime reads.
        const catalog = flat(json as CatalogInput, (key, kind) =>
          fileIssues.push({
            namespace: ns,
            key,
            locale,
            message:
              kind === 1
                ? "defined both as a flat key and through nesting — the first one is kept"
                : "the value is not a string or a group of strings — left out",
          }),
        );
        for (const key of Object.keys(catalog)) messages[key] = readMessage(catalog[key]);
        file = { text, messages, issues: fileIssues };
        this.parsed.set(full, file);
      }
      byLocale.set(locale, file.messages);
      issues.push(...file.issues);
    }
    this.read.set(ns, byLocale);
    this.issues.set(ns, issues);
  }

  /**
   * (Re-)reads the namespaces named, or every namespace when `namespaces` is undefined.
   * The directory listing is refreshed every time (a new file is a new namespace or
   * locale); file contents only for those namespaces.
   */
  refresh(namespaces?: Iterable<string>): void {
    this.scan();
    for (const ns of [...this.read.keys()]) if (!this.files.has(ns)) this.read.delete(ns);
    const todo = namespaces === undefined ? [...this.files.keys()] : [...namespaces];
    for (const ns of this.files.keys()) if (!this.read.has(ns) && !todo.includes(ns)) todo.push(ns);
    for (const ns of todo) {
      if (this.files.has(ns)) this.readNamespace(ns);
      else {
        this.read.delete(ns);
        this.issues.delete(ns);
      }
    }
  }

  /**
   * What each catalog file looks like on disk (size, mtime, inode), by file: a stat per
   * file, no read. `watch()` compares two of these to catch a change whose file-system
   * event never arrived (macOS FSEvents starts delivering asynchronously).
   */
  stamps(): Map<string, string> {
    const out = new Map<string, string>();
    let entries: string[];
    try {
      entries = listFiles(this.dir);
    } catch {
      return out;
    }
    // Sorted, as `scan()` is: readdir order differs by file system, and a watcher reads
    // the namespaces a catch-up finds in this order.
    for (const rel of entries.sort(byCodeUnit)) {
      if (!this.namespaceOf(rel)) continue;
      out.set(rel, stampOf(path.join(this.dir, rel)));
    }
    return out;
  }

  /** The messages of a namespace as last read, by locale; `undefined` for one with no catalog. */
  messages(ns: string): ReadonlyMap<string, Readonly<Record<string, ReadMessage>>> | undefined {
    return this.read.get(ns);
  }

  /** Every locale seen, sorted. */
  locales(): string[] {
    const all = new Set<string>();
    for (const byLocale of this.files.values()) for (const l of byLocale.keys()) all.add(l);
    return [...all].sort(byCodeUnit);
  }

  sourceLocale(): string {
    const locales = this.locales();
    // No catalog at all (moved, emptied): an error, not a declaration of zero keys.
    if (locales.length === 0)
      throw new Error(
        `No catalogs found in ${this.dir} (expected <locale>.json or <namespace>/<locale>.json)`,
      );
    if (this.configuredSource) {
      // Matched as the CLI matches locales (`pt-BR` is `pt-br.json`), read in the file's
      // spelling. `en` against `en-US.json` would type every key from the other locales.
      const key = localeKey(this.configuredSource);
      const matches = locales.filter((locale) => localeKey(locale) === key);
      if (matches.length === 1) return matches[0];
      throw new Error(
        matches.length
          ? `sourceLocale "${this.configuredSource}" matches more than one catalog in ${this.dir}: ${matches.join(", ")}`
          : `sourceLocale "${this.configuredSource}" has no catalog in ${this.dir} (found ${locales.join(", ")})`,
      );
    }
    if (locales.length === 1) return locales[0];
    throw new Error(
      `Set sourceLocale: ${this.dir} has ${locales.join(", ")}, and the types come from one of them`,
    );
  }

  /** The schema of what was last read, every warning about it and the params translations add. */
  schema(): {
    schema: WireSchema;
    warnings: SchemaWarning[];
    fromTranslations: TranslationParam[];
  } {
    const sourceLocale = this.sourceLocale();
    const namespaces = record<Record<string, WireKey>>();
    const warnings: SchemaWarning[] = [];
    const fromTranslations: TranslationParam[] = [];
    for (const ns of [...this.read.keys()].sort(byCodeUnit)) {
      const byLocale = this.read.get(ns)!;
      const keys = new Set<string>();
      for (const messages of byLocale.values()) for (const k of Object.keys(messages)) keys.add(k);
      const out = record<WireKey>();
      for (const key of [...keys].sort(byCodeUnit)) {
        const messages = record<ReadMessage>();
        for (const [locale, m] of byLocale) if (Object.hasOwn(m, key)) messages[locale] = m[key];
        const built = buildWireKey(messages, sourceLocale, { namespace: ns, key });
        out[key] = built.entry;
        warnings.push(...built.warnings);
        fromTranslations.push(...built.fromTranslations);
      }
      namespaces[ns] = out;
      warnings.push(...(this.issues.get(ns) ?? []));
    }
    return { schema: { v: WIRE_VERSION, sourceLocale, namespaces }, warnings, fromTranslations };
  }
}
