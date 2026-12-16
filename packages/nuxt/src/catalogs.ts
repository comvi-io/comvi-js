/**
 * `comvi.catalogs`: the module's map of a directory of JSON catalogs, one dynamic import per
 * namespace and locale. A file is a catalog by `@comvi/typegen`'s own reading of the layout
 * (`LocalSource.namespaceOf`), the one `comvi.types`, the CLI and `@comvi/vite-plugin` use; the
 * listing is the module's own and strict: a directory it cannot read stops the build.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { LocalSource, localeKey } from "@comvi/typegen";
import type { NuxtI18nCatalogs } from "./types";

/** Every build error of the option: `[@comvi/nuxt] comvi.catalogs: <what>`. */
const fail = (what: string): never => {
  throw new Error(`[@comvi/nuxt] comvi.catalogs: ${what}`);
};

/** The checked option: the directory, absolute, and the layout reader. */
export interface CatalogDir {
  dir: string;
  source: LocalSource;
  /** `nuxt prepare` with no directory: the map is empty. */
  missing: boolean;
}

/**
 * One catalog: the spellings of its locale the instance asks the loader for (as `comvi.locales`
 * spells it, and the canonical tag, which a parent request uses), its namespace and its file.
 */
export interface CatalogEntry {
  locales: string[];
  ns: string;
  /** Absolute, with `/` separators: the specifier of its `import()`. */
  file: string;
}

/**
 * Checks `comvi.catalogs`. A directory that does not exist stops the build, but under
 * `nuxt prepare` (and the `postinstall` that runs it), where the directory may come later
 * (`comvi pull`), it is a warning and the map is empty.
 */
export function catalogDir(
  catalogs: NuxtI18nCatalogs,
  rootDir: string,
  prepare = false,
): CatalogDir {
  if (
    typeof catalogs?.dir !== "string" ||
    !catalogs.dir ||
    Object.keys(catalogs).some((key) => key !== "dir" && key !== "fileTemplate")
  )
    fail('must be { dir: "./locales", fileTemplate? }');
  const dir = path.resolve(rootDir, catalogs.dir);
  let missing = true;
  try {
    missing = !statSync(dir).isDirectory();
  } catch {
    // reported below
  }
  if (missing) {
    if (!prepare) fail(`${dir} is not a directory`);
    console.warn(`[@comvi/nuxt] comvi.catalogs: ${dir} is not a directory`);
  }
  let source!: LocalSource;
  try {
    source = new LocalSource({ dir, fileTemplate: catalogs.fileTemplate });
  } catch (error) {
    fail((error as Error).message);
  }
  return { dir, source, missing };
}

/** `/` separators: an `import()` specifier, the same on Windows. */
export const toImportPath = (file: string): string => file.replace(/\\/g, "/");

/** Every `.json` file under `dir`, relative, `/`-separated; an unreadable directory throws. */
function listJson(dir: string, base = ""): string[] {
  let entries!: import("node:fs").Dirent[];
  try {
    entries = readdirSync(path.join(dir, base), { withFileTypes: true });
  } catch (error) {
    fail((error as Error).message);
  }
  return entries.flatMap((entry) => {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listJson(dir, rel) : entry.name.endsWith(".json") ? [rel] : [];
  });
}

/** The canonical tag of `code`, the form the instance asks for a parent in (`zh-hant` → `zh-Hant`). */
const canonical = (code: string): string => {
  try {
    return Intl.getCanonicalLocales(code.replace(/_/g, "-"))[0]!;
  } catch {
    return code;
  }
};

/**
 * The catalogs in the directory now, sorted. A file's locale is matched to `locales` by the
 * platform's comparison (`localeKey`: `pt-br.json` is `pt-BR`), and its catalog is keyed by
 * every spelling the instance asks for: the configured one (a locale itself) and the canonical
 * tag (a parent of another locale: `zh-Hant` for `zh-Hant-TW`). Build errors: a path with `#` or
 * `?` (not a plain file path for the bundler), a locale or namespace with `:` (the separator of
 * the map's keys), two files for one catalog (`en.json` and `default/en.json`, `pt-br.json` and
 * `pt_BR.json`, configured or not).
 */
export function scanCatalogs(
  { dir, source, missing }: CatalogDir,
  locales: readonly string[],
): CatalogEntry[] {
  const spelled = new Map(locales.map((code) => [localeKey(code), code]));
  const found = new Map<string, CatalogEntry>();
  // By `localeKey`, configured or not: `zh-hant.json` and `zh_Hant.json` are one catalog either way.
  const seen = new Map<string, string>();
  if (!missing)
    for (const rel of listJson(dir).sort()) {
      const ref = source.namespaceOf(rel);
      if (!ref) continue;
      const file = toImportPath(path.join(dir, rel));
      if (/[#?]/.test(file) || /:/.test(ref.locale + ref.ns)) fail(`${file}: "#", "?" or ":"`);
      const key = localeKey(ref.locale);
      const id = `${key}:${ref.ns}`;
      if (seen.has(id)) fail(`${file}: the same catalog as ${seen.get(id)}`);
      seen.set(id, file);
      const locale = spelled.get(key) ?? ref.locale;
      found.set(`${locale}:${ref.ns}`, { locales: [locale], ns: ref.ns, file });
    }
  // The canonical tags second: a locale configured under that spelling keeps its own file.
  for (const entry of [...found.values()]) {
    const locale = canonical(entry.locales[0]!);
    if (!found.has(`${locale}:${entry.ns}`)) {
      entry.locales.push(locale);
      found.set(`${locale}:${entry.ns}`, entry);
    }
  }
  return [...new Set(found.values())];
}

/**
 * The source of the generated map and its loader. The keys are `"<locale>:<namespace>"` for
 * every catalog, the `default` namespace included: `cdn()`'s `fallback` reads that key first,
 * whatever its `root`. Assigned onto a prototype-free object and frozen, so no file name reaches
 * `Object.prototype` (an object literal would read a `__proto__` key as the prototype).
 */
export const catalogsSource = (entries: readonly CatalogEntry[]): string =>
  "const catalogs = Object.create(null);\n" +
  entries
    .map(
      ({ locales, ns, file }) =>
        `${locales.map((locale) => `catalogs[${JSON.stringify(`${locale}:${ns}`)}] = `).join("")}() => import(${JSON.stringify(file)}).then((m) => m.default);\n`,
    )
    .join("") +
  'Object.freeze(catalogs);\nconst loader = (l, n) => (catalogs[l + ":" + n] || (() => { throw Error("[@comvi/nuxt] comvi.catalogs: no " + l + ":" + n); }))();\n';

/** `file` is `dir` or below it, by `p`'s rules (`path.win32`: another drive is outside). */
export function isWithin(dir: string, file: string, p: typeof path = path): boolean {
  const rel = p.relative(dir, file);
  return rel !== ".." && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel);
}
