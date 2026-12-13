import { Command } from "commander";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { syntaxErrors } from "../core/CatalogCheck";
import { ConfigLoader } from "../core/ConfigLoader";
import { timeoutsFromEnv } from "../core/timeouts";
import { ApiClient } from "../core/ApiClient";
import { refuseStranded, strandedRootFiles } from "../core/rootLayout";
import { TranslationSync } from "../core/TranslationSync";
import { DEFAULT_FILE_TEMPLATE, DEFAULT_NAMESPACE, DEFAULT_TRANSLATIONS_PATH } from "../defaults";
import type {
  ComviConfig,
  ForceMode,
  PushResult,
  TranslationData,
  TranslationDiff,
} from "../types";
import { ErrorCodes, EXIT_FAILURE, exitCodeFor, exitFlushed, TypegenError } from "../utils/errors";
import { counted } from "../utils/count";
import { findLocale, resolveLocales } from "../utils/locales";
import { parseListFlag, resolveFilter } from "../utils/filterResolution";
import { guardConsole } from "../utils/printable";

type ApiPushForceMode = Exclude<ForceMode, "ask">;

export function createPushCommand(): Command {
  return new Command("push")
    .description("Upload local translations to TMS")
    .option("-c, --config <path>", "Path to .comvirc.json file")
    .option("-l, --locale <locales>", "Filter by locales (comma-separated)")
    .option("-n, --ns <namespaces>", "Filter by namespaces (comma-separated)")
    .option("-p, --path <path>", "Override translations source path")
    .option("--dry-run", "Preview changes without applying")
    .option("--force-mode <mode>", "Conflict resolution: override, keep, ask, abort (default: ask)")
    .option(
      "--skip-unknown-locales",
      "Push the other locales when local files hold locales the project does not have",
    )
    .option("--allow-empty", "Succeed when there are no translation files to push")
    .action(async (options: PushOptions) => {
      guardConsole(console);
      try {
        const result = await runPush(options);
        await exitFlushed(result.status === "preview" && result.wouldAbort ? EXIT_FAILURE : 0);
      } catch (error) {
        if (isInvalidForceMode(error)) {
          console.error(`✗ ${error.message}`);
        } else if (error instanceof Error) {
          console.error(`✗ Push failed: ${error.message}`);
        }
        await exitFlushed(exitCodeFor(error));
      }
    });
}

export interface PushOptions {
  config?: string;
  locale?: string;
  ns?: string;
  path?: string;
  dryRun?: boolean;
  forceMode?: string;
  skipUnknownLocales?: boolean;
  allowEmpty?: boolean;
  /** Passed to the commit's options; left out, the commit is as `comvi push` sends it. */
  scheduleAutoMt?: boolean;
}

export interface PushDependencies {
  /** Where progress lines go; `console.log` by default. Warnings stay on stderr. */
  log?: (line: string) => void;
  /** A configuration already loaded; skips loading it again. */
  config?: ComviConfig;
  /** A client already built from `config`. */
  apiClient?: ApiClient;
  /** The caller has refused a 0.7 root file already (`translate`): no second request. */
  layoutChecked?: boolean;
}

export type PushRunResult =
  /** Nothing to push under `allowEmpty`; no commit was sent. */
  | { status: "empty" }
  /** `dryRun`: what the push would send, against the platform's catalog now. */
  | {
      status: "preview";
      diff: TranslationDiff;
      /** The local catalog, locales in the project's spelling. */
      local: TranslationData;
      remote: TranslationData;
      /** `undefined` when the platform did not list them. */
      projectLocales: string[] | undefined;
      /** `--force-mode abort` would stop the real push on a conflict (exit 1). */
      wouldAbort: boolean;
    }
  | { status: "pushed"; result: PushResult };

const INVALID_FORCE_MODE = "INVALID_FORCE_MODE";

function isInvalidForceMode(error: unknown): error is TypegenError {
  return error instanceof TypegenError && error.details?.reason === INVALID_FORCE_MODE;
}

/**
 * `comvi push` without the process: it returns what happened and throws what
 * failed, and never exits.
 */
export async function runPush(
  options: PushOptions,
  deps: PushDependencies = {},
): Promise<PushRunResult> {
  const log = deps.log ?? ((line: string) => console.log(line));
  let config = deps.config;
  if (!config) {
    log("🔄 Loading configuration...");
    config = await ConfigLoader.load(options.config);
  }

  // apiKey is validated by ConfigLoader.load(), so it's guaranteed to be set
  if (!config.apiKey) {
    throw new Error("API key is required. Set COMVI_API_KEY environment variable.");
  }

  const apiClient =
    deps.apiClient ??
    new ApiClient({
      apiKey: config.apiKey,
      apiBaseUrl: config.apiBaseUrl || "https://api.comvi.io",
      ...timeoutsFromEnv(),
    });

  const fileTemplate = config.fileTemplate || DEFAULT_FILE_TEMPLATE;
  const translationsPath = options.path || config.translationsPath || DEFAULT_TRANSLATIONS_PATH;
  const sync = new TranslationSync({
    translationsPath,
    fileTemplate,
    format: config.format || "json",
  });

  // Resolve filters: CLI flag > config > all (no merge).
  const locs = resolveFilter(parseListFlag(options.locale, "--locale"), config.locales);
  const nss = resolveFilter(parseListFlag(options.ns, "--ns"), config.namespaces);
  const locales = locs.value;
  const namespaces = nss.value;

  if (locs.source === "config") {
    log(`📄 Using locales from .comvirc.json: ${locs.value!.join(", ")}`);
  }
  if (nss.source === "config") {
    log(`📄 Using namespaces from .comvirc.json: ${nss.value!.join(", ")}`);
  }

  // Resolution: CLI flag > config > "ask". `--force-mode` deliberately declares no
  // commander default; a default is always set, so it would shadow config.push.forceMode.
  const forceMode = (options.forceMode || config.push?.forceMode || "ask") as ForceMode;

  if (!["override", "keep", "ask", "abort"].includes(forceMode)) {
    throw new TypegenError(
      `Invalid force-mode: ${forceMode}. Use: override, keep, ask, or abort`,
      ErrorCodes.VALIDATION_FAILED,
      undefined,
      { reason: INVALID_FORCE_MODE },
    );
  }

  // `<locale>.json` holds the namespace NAMED `default`, as on the CDN and in typegen,
  // whichever namespace the project marks as its default.
  const defaultNamespace = DEFAULT_NAMESPACE;

  log("🔄 Reading local translation files...");
  const localTranslations = await sync.readTranslations({
    locales,
    namespaces,
    defaultNamespace,
  });

  // A message core renders as its key (a syntax error, a plural without `other`) is refused
  // before anything is sent. A never-closed tag renders as text and passes. It runs before any
  // request, so offline it is still exit 4; with --skip-unknown-locales it waits for the
  // project's locales, because a broken message in a skipped locale does not block the push
  // (offline, that run exits 2 with the network failure).
  const refuseBroken = async (): Promise<void> => {
    const broken = syntaxErrors(localTranslations.translations);
    if (broken.length === 0) return;
    const lines = await Promise.all(
      broken.map(
        async ({ locale, namespace, key, message }) =>
          `\n  ${await sync.catalogPath(locale, namespace, defaultNamespace)}  ${key}: ${message}`,
      ),
    );
    throw new TypegenError(
      `Messages @comvi/core renders as their key (comvi check reports them as errors); nothing was pushed:${lines.join("")}`,
      ErrorCodes.VALIDATION_FAILED,
    );
  };
  if (!options.skipUnknownLocales) await refuseBroken();

  // A root file 0.7 wrote for a renamed default namespace: never pushed into a new
  // `default` namespace.
  if (!deps.layoutChecked) {
    const stranded = await strandedRootFiles(sync, apiClient, {
      translationsPath,
      fileTemplate,
      locales,
      namespaces,
    });
    if (stranded) refuseStranded(stranded);
  }

  // Judge the local locales before anything is written: a locale the
  // project does not have would otherwise be dropped by the platform
  // while the push reports success.
  const translations = localTranslations.translations;
  const projectLocales =
    Object.keys(translations).length > 0 ? await apiClient.fetchProjectLocales() : [];
  const resolution = resolveLocales(Object.keys(translations), projectLocales ?? []);
  if (resolution.duplicates.length > 0) {
    const clashes = resolution.duplicates
      .map(({ locale, spellings }) => `${spellings.join(" and ")} (both ${locale})`)
      .join("; ");
    throw new TypegenError(
      `Two local files hold the same locale: ${clashes}. Keep one spelling.`,
      ErrorCodes.VALIDATION_FAILED,
    );
  }
  if (projectLocales === undefined) {
    console.error(
      "⚠  The platform did not list its locales; local locales were not checked before the push.",
    );
  } else {
    if (resolution.unknown.length > 0) {
      const list = resolution.unknown.join(", ");
      if (!options.skipUnknownLocales) {
        throw new TypegenError(
          `Local locales the project does not have, or this API key may not write: ${list}. ` +
            "Add them to the project, or pass --skip-unknown-locales to push the rest.",
          ErrorCodes.VALIDATION_FAILED,
        );
      }
      console.error(`⚠  Skipping locales the project does not have: ${list}`);
      for (const locale of resolution.unknown) {
        delete translations[locale];
      }
    }
  }

  if (options.skipUnknownLocales) await refuseBroken();

  if (projectLocales !== undefined) {
    for (const [local, project] of resolution.spelling) {
      if (local !== project) {
        translations[project] = translations[local];
        delete translations[local];
      }
    }
  }

  // Counted after the locale check: skipped locales and empty files do
  // not make a push.
  const values = Object.values(translations).reduce(
    (sum, namespaces) =>
      sum + Object.values(namespaces).reduce((n, keys) => n + Object.keys(keys).length, 0),
    0,
  );
  if (values === 0) {
    const shown = options.path || config.translationsPath || DEFAULT_TRANSLATIONS_PATH;
    if (!options.allowEmpty && !(await sync.directoryExists())) {
      throw new TypegenError(
        `${shown} does not exist (${sync.directory}): point translationsPath (or --path) at the ` +
          "directory that holds your translation files.",
        ErrorCodes.VALIDATION_FAILED,
      );
    }
    if (!options.allowEmpty) {
      throw new TypegenError(
        `No translation values to push under ${shown} ` +
          `matching "${fileTemplate}". Check translationsPath and the filters, ` +
          "or pass --allow-empty when an empty push is expected.",
        ErrorCodes.VALIDATION_FAILED,
      );
    }
    log("⚠  No translation values to push (--allow-empty)");
    return { status: "empty" };
  }

  // The platform's spelling of a --locale filter (pt_br → pt-BR); a locale with no local file
  // stays in it, as in 0.8.0.
  const remoteLocales =
    locales && projectLocales !== undefined
      ? [...new Set(locales.map((locale) => findLocale(locale, projectLocales) ?? locale))]
      : locales;

  if (options.dryRun) {
    log("\n📦 Push preview (dry run):");

    const remoteTranslations = await apiClient.fetchTranslations({
      locales: remoteLocales,
      namespaces,
    });

    const diff = sync.compareTranslations(
      localTranslations.translations,
      remoteTranslations.translations,
    );

    log(`  ✅ New values: ${diff.created}`);
    log(`  ⚠️  Changed values: ${diff.conflicts} (they conflict with the platform)`);

    // Only the flag fails the preview: a config `abort` exiting 1 would break CI previews in a patch.
    const aborts = forceMode === "abort" && diff.conflicts > 0;
    const wouldAbort = aborts && options.forceMode === "abort";
    if (wouldAbort) {
      log(`\n  --force-mode abort would stop this push: exit 1.`);
    } else if (aborts) {
      console.error(
        '\n⚠  push.forceMode "abort" in .comvirc.json would stop this push on these conflicts.',
      );
    }
    if (diff.conflicts > 0) {
      log(`\n  Run with --force-mode override to overwrite remote values.`);
      log(`  Run with --force-mode keep to upload only non-conflicting values.`);
    }

    return {
      status: "preview",
      diff,
      local: localTranslations.translations,
      remote: remoteTranslations.translations,
      projectLocales,
      wouldAbort,
    };
  }

  let apiForceMode: ApiPushForceMode =
    forceMode === "ask" ? "override" : (forceMode as ApiPushForceMode);
  let preloadedRemote;
  if (forceMode === "ask") {
    const remoteTranslations = await apiClient.fetchTranslations({
      locales: remoteLocales,
      namespaces,
    });
    preloadedRemote = remoteTranslations;
    const diff = sync.compareTranslations(
      localTranslations.translations,
      remoteTranslations.translations,
    );

    apiForceMode = await promptConflictResolution(diff.conflicts);
  }

  log("🔄 Pushing translations to TMS...");

  const result = await apiClient.pushTranslations({
    translations: localTranslations.translations,
    forceMode: apiForceMode,
    preloadedRemote,
    scheduleAutoMt: options.scheduleAutoMt,
  });

  log(`\n✓ Push complete!`);
  log(`  Keys created: ${result.created}`);
  if (result.detailed) {
    log(
      `  Values: ${result.valuesCreated ?? 0} new, ${result.updated} changed, ` +
        `${result.skipped} kept on the platform`,
    );
  }
  const skippedLocales = result.skippedLocales ?? [];
  if (skippedLocales.length > 0) {
    console.error(
      `⚠  Not imported: ${skippedLocales.join(", ")} — ` +
        "not a project locale, or this API key may not write it.",
    );
  }

  return { status: "pushed", result };
}

async function promptConflictResolution(conflictCount: number): Promise<ApiPushForceMode> {
  // No conflict to resolve, so none may be overwritten: committed with `fail`,
  // a value saved on the platform since the preview stops the push.
  if (conflictCount === 0) {
    return "abort";
  }

  if (!process.stdin.isTTY) {
    throw new TypegenError(
      "--force-mode ask requires an interactive terminal. Use --force-mode override, keep, or abort.",
      ErrorCodes.VALIDATION_FAILED,
    );
  }

  const rl = createInterface({ input, output });

  try {
    while (true) {
      const answer = (
        await rl.question(
          `Found ${counted(conflictCount, "conflicting translation")}. Choose: [o]verride, [k]eep, [a]bort: `,
        )
      )
        .trim()
        .toLowerCase();

      if (answer === "o" || answer === "override") {
        return "override";
      }
      if (answer === "k" || answer === "keep") {
        return "keep";
      }
      if (answer === "a" || answer === "abort") {
        return "abort";
      }

      console.log("Please enter override, keep, or abort.");
    }
  } finally {
    rl.close();
  }
}
