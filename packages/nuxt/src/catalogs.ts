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

const PREFIX = "[@comvi/nuxt]";

/** The checked option: the directory, absolute, and the layout reader. */
export interface CatalogDir {
  /** The option as written, for messages. */
  given: string;
  dir: string;
  source: LocalSource;
  /** `nuxt prepare` with no directory: the map is empty. */
  missing: boolean;
}

/** One catalog: its locale as `comvi.locales` spells it, its namespace and its file. */
export interface CatalogEntry {
  locale: string;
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
  if (typeof catalogs !== "object" || catalogs === null || Array.isArray(catalogs))
    throw new TypeError(
      `${PREFIX} \`comvi.catalogs\` must be an object, e.g. { dir: "./i18n/locales" }`,
    );
  for (const key of Object.keys(catalogs))
    if (key !== "dir" && key !== "fileTemplate")
      throw new Error(`${PREFIX} \`comvi.catalogs.${key}\` is not an option.`);
  if (typeof catalogs.dir !== "string" || catalogs.dir === "")
    throw new TypeError(
      `${PREFIX} \`comvi.catalogs.dir\` must name the catalogs directory, e.g. "./i18n/locales"`,
    );
  const dir = path.resolve(rootDir, catalogs.dir);
  let isDir = false;
  try {
    isDir = statSync(dir).isDirectory();
  } catch {
    // reported below
  }
  const message = `${PREFIX} \`comvi.catalogs.dir\` "${catalogs.dir}" is not a directory (resolved to ${dir}).`;
  if (!isDir && !prepare) throw new Error(message);
  if (!isDir) console.warn(`${message} The catalog map is empty until it exists.`);
  let source: LocalSource;
  try {
    source = new LocalSource({ dir, fileTemplate: catalogs.fileTemplate });
  } catch (error) {
    throw new Error(`${PREFIX} \`comvi.catalogs.fileTemplate\`: ${(error as Error).message}`);
  }
  return { given: catalogs.dir, dir, source, missing: !isDir };
}

/** Every `.json` file under `dir`, relative, `/`-separated; an unreadable directory throws. */
function listJson(dir: string, base = ""): string[] {
  const out: string[] = [];
  let entries;
  try {
    entries = readdirSync(path.join(dir, base), { withFileTypes: true });
  } catch (error) {
    throw new Error(
      `${PREFIX} \`comvi.catalogs.dir\`: cannot read ${path.join(dir, base)}: ${(error as Error).message}`,
    );
  }
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listJson(dir, rel));
    else if (entry.name.endsWith(".json")) out.push(rel);
  }
  return out;
}

/** `/` separators: an `import()` specifier, the same on Windows. */
export const toImportPath = (file: string): string => file.replace(/\\/g, "/");

/**
 * The catalogs in the directory now, sorted. A file's locale is matched to `locales` by the
 * platform's comparison (`localeKey`: `pt-br.json` is `pt-BR`) and keeps the configured
 * spelling; a locale no entry of `locales` names keeps the file's. Build errors: two files for
 * one catalog (`en.json` and `default/en.json`, `pt-br.json` and `pt-BR.json`), a locale or
 * namespace with `:` (the separator of the map's keys), a path with `#` or `?` (not a plain
 * file path for the bundler).
 */
export function scanCatalogs(
  { dir, source, missing }: CatalogDir,
  locales: readonly string[],
): CatalogEntry[] {
  if (missing) return [];
  const configured = new Map<string, string>();
  for (const code of locales) {
    const key = localeKey(code);
    const other = configured.get(key);
    if (other !== undefined && other !== code)
      throw new Error(
        `${PREFIX} \`comvi.locales\` has "${other}" and "${code}", one locale for the catalogs: keep one spelling.`,
      );
    configured.set(key, code);
  }
  const found = new Map<string, CatalogEntry & { rel: string }>();
  for (const rel of listJson(dir).sort()) {
    const ref = source.namespaceOf(rel);
    if (!ref) continue;
    const file = path.join(dir, rel);
    for (const [what, value] of [
      ["locale", ref.locale],
      ["namespace", ref.ns],
    ] as const)
      if (value.includes(":"))
        throw new Error(
          `${PREFIX} \`comvi.catalogs.dir\`: ${file} names the ${what} ${JSON.stringify(value)}, and a ${what} name cannot contain ":".`,
        );
    if (/[#?]/.test(file))
      throw new Error(
        `${PREFIX} \`comvi.catalogs.dir\`: the path ${file} contains "#" or "?", which a bundler reads as a query or a hash. Rename the file or directory.`,
      );
    const locale = configured.get(localeKey(ref.locale)) ?? ref.locale;
    const id = `${locale}:${ref.ns}`;
    const previous = found.get(id);
    if (previous)
      throw new Error(
        `${PREFIX} \`comvi.catalogs.dir\` has two catalogs of namespace ${JSON.stringify(ref.ns)}, locale ${JSON.stringify(locale)}: ${path.join(dir, previous.rel)} and ${file}. Keep one.`,
      );
    found.set(id, { locale, ns: ref.ns, file: toImportPath(file), rel });
  }
  return [...found.values()].map(({ locale, ns, file }) => ({ locale, ns, file }));
}

/** The namespaces of a scan, sorted. */
export const namespacesOf = (entries: readonly CatalogEntry[]): string[] =>
  [...new Set(entries.map((entry) => entry.ns))].sort();

/** What the generated map holds: its keys and files, to tell whether a new scan changed it. */
export const signatureOf = (entries: readonly CatalogEntry[]): string =>
  JSON.stringify(entries.map(({ locale, ns, file }) => [locale, ns, file]));

/**
 * The source of the generated map and its loader. The keys are `"<locale>:<namespace>"` for
 * every catalog, the `default` namespace included: `cdn()`'s `fallback` reads that key first,
 * whatever its `root`. Assigned onto a prototype-free object and frozen, so no file name reaches
 * `Object.prototype` (an object literal would read a `__proto__` key as the prototype).
 */
export function catalogsSource(entries: readonly CatalogEntry[]): string {
  return (
    `const catalogs = Object.create(null);\n` +
    entries
      .map(
        ({ locale, ns, file }) =>
          `catalogs[${JSON.stringify(`${locale}:${ns}`)}] = () => import(${JSON.stringify(file)}).then((m) => m.default);\n`,
      )
      .join("") +
    `Object.freeze(catalogs);\n` +
    `const loader = (locale, ns) => {\n` +
    `  const load = catalogs[locale + ":" + ns];\n` +
    `  if (!load) throw new Error("[@comvi/nuxt] No catalog for " + locale + "/" + ns + " in \`comvi.catalogs.dir\`.");\n` +
    `  return load();\n` +
    `};\n`
  );
}

/** `file` is `dir` or below it, by `p`'s rules (`path.win32`: another drive is outside). */
export function isWithin(dir: string, file: string, p: typeof path = path): boolean {
  const rel = p.relative(dir, file);
  return rel !== ".." && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel);
}
