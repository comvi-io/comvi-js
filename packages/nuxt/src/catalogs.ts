/**
 * `comvi.catalogs`: the module's map of a directory of JSON catalogs, one dynamic import per
 * namespace and locale. A file is a catalog by `@comvi/typegen`'s own reading of the layout
 * (`LocalSource.namespaceOf`), the one `comvi.types`, the CLI and `@comvi/vite-plugin` use.
 */
import { statSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { LocalSource } from "@comvi/typegen";
import type { NuxtI18nCatalogs } from "./types";

const PREFIX = "[@comvi/nuxt]";

/** The checked option: the directory, absolute, and the layout reader. */
export interface CatalogDir {
  dir: string;
  source: LocalSource;
}

export function catalogDir(catalogs: NuxtI18nCatalogs, rootDir: string): CatalogDir {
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
  const dir = resolvePath(rootDir, catalogs.dir);
  let isDir = false;
  try {
    isDir = statSync(dir).isDirectory();
  } catch {
    // reported below
  }
  if (!isDir)
    throw new Error(
      `${PREFIX} \`comvi.catalogs.dir\` "${catalogs.dir}" is not a directory (resolved to ${dir}).`,
    );
  let source: LocalSource;
  try {
    source = new LocalSource({ dir, fileTemplate: catalogs.fileTemplate });
  } catch (error) {
    throw new Error(`${PREFIX} \`comvi.catalogs.fileTemplate\`: ${(error as Error).message}`);
  }
  return { dir, source };
}

/**
 * The catalogs in the directory now: `"<locale>"` (namespace `default`) or `"<locale>:<ns>"`,
 * the keys of `cdn()`'s `fallback`, to the absolute file. Two files for one pair are an error.
 */
export function scanCatalogs({ dir, source }: CatalogDir): Map<string, string> {
  const found = new Map<string, string>();
  for (const rel of source.stamps().keys()) {
    const ref = source.namespaceOf(rel)!;
    const key = ref.ns === "default" ? ref.locale : `${ref.locale}:${ref.ns}`;
    const previous = found.get(key);
    if (previous !== undefined)
      throw new Error(
        `${PREFIX} \`comvi.catalogs.dir\` has two catalogs of namespace ${JSON.stringify(ref.ns)}, locale ${JSON.stringify(ref.locale)}: ${previous} and ${join(dir, rel)}. Keep one.`,
      );
    found.set(key, join(dir, rel));
  }
  return found;
}

/** The namespaces of a scan. */
export const namespacesOf = (found: Map<string, string>): string[] =>
  [...new Set([...found.keys()].map((key) => key.split(":")[1] ?? "default"))].sort();

/**
 * The source of the generated map and its loader. `__proto__: null`: a locale or namespace
 * never reaches `Object.prototype` members.
 */
export function catalogsSource(found: Map<string, string> | undefined): string {
  if (!found) return `const catalogs = {};\n`;
  return (
    `const catalogs = { __proto__: null,\n` +
    [...found]
      .map(
        ([key, file]) =>
          `  ${JSON.stringify(key)}: () => import(${JSON.stringify(file)}).then((m) => m.default),\n`,
      )
      .join("") +
    `};\n` +
    `const loader = (locale, ns) => {\n` +
    `  const load = catalogs[ns === "default" ? locale : locale + ":" + ns];\n` +
    `  if (!load) throw new Error("[@comvi/nuxt] No catalog for " + locale + "/" + ns + " in \`comvi.catalogs.dir\`.");\n` +
    `  return load();\n` +
    `};\n`
  );
}
