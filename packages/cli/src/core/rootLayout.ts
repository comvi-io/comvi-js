/**
 * A tree written by CLI 0.7 for a project whose default namespace has another name: 0.7
 * put that namespace (`common`) in `<locale>.json`; since 0.8 `<locale>.json` is always the
 * namespace NAMED `default`, as on the CDN. Read as `default`, such a file would be pushed
 * into a new `default` namespace beside `common` (the import creates namespaces), so
 * `push` and `translate` refuse it, and `pull` warns about it.
 */
import { dirname, join, relative, resolve } from "node:path";
import type { ApiClient } from "./ApiClient";
import type { TranslationSync } from "./TranslationSync";
import { DEFAULT_NAMESPACE, isDefaultFileTemplate } from "../defaults";
import { ErrorCodes, TypegenError } from "../utils/errors";
import { findLocale } from "../utils/locales";

export interface StrandedRootFiles {
  /** The root files, relative to the translations directory, by locale. */
  files: Array<{ locale: string; file: string }>;
  /** The namespace the project marks as its default, if it names one. */
  flagged: string | undefined;
  /** Where each file goes: `<flagged>/<locale>.json`. */
  moves: string[];
}

/**
 * The root `<locale>.json` files in scope when the project has no namespace named
 * `default`; `undefined` when there are none or the project has one (one namespaces
 * request, made only when such a file exists).
 */
export async function strandedRootFiles(
  sync: TranslationSync,
  api: Pick<ApiClient, "fetchNamespaces">,
  options: {
    translationsPath: string;
    fileTemplate: string;
    locales?: string[];
    namespaces?: string[];
  },
): Promise<StrandedRootFiles | undefined> {
  if (!isDefaultFileTemplate(options.fileTemplate)) return undefined;
  if (options.namespaces && !options.namespaces.includes(DEFAULT_NAMESPACE)) return undefined;
  const root = resolve(options.translationsPath);
  const files = (await sync.listCatalogFiles())
    .filter(
      ({ namespace, locale, filePath }) =>
        namespace === DEFAULT_NAMESPACE &&
        resolve(dirname(filePath)) === root &&
        (!options.locales || findLocale(locale, options.locales) !== undefined),
    )
    .map(({ locale, filePath }) => ({ locale, file: relative(root, filePath) }))
    .sort((a, b) => (a.file < b.file ? -1 : 1));
  if (files.length === 0) return undefined;

  const namespaces = await api.fetchNamespaces();
  if (namespaces.some(({ namespace }) => namespace === DEFAULT_NAMESPACE)) return undefined;
  const flagged = namespaces.find(({ isDefault }) => isDefault)?.namespace;
  return {
    files,
    flagged,
    moves: files.map(
      ({ locale, file }) => `${file} → ${join(flagged ?? "<namespace>", `${locale}.json`)}`,
    ),
  };
}

/** What happened and the exact move, for a refusal or a warning. */
export function describeStranded(found: StrandedRootFiles): string {
  const project = found.flagged
    ? `its default namespace is "${found.flagged}"`
    : "it marks no namespace as its default";
  return (
    `${found.files.map(({ file }) => file).join(", ")} ${found.files.length === 1 ? "is" : "are"} ` +
    `the namespace named "default" (since 0.8 a root <locale>.json always is), and the project ` +
    `has no such namespace: ${project}. Move ${found.moves.join(", ")}`
  );
}

/** `push` and `translate`: nothing is sent while such a file is in scope (exit 4). */
export function refuseStranded(found: StrandedRootFiles): never {
  throw new TypegenError(
    `${describeStranded(found)}, then run the command again. Nothing was sent.`,
    ErrorCodes.VALIDATION_FAILED,
  );
}
