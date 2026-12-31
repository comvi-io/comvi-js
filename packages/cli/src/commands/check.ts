import { reservedReason } from "@comvi/typegen";
import { Command, Option } from "commander";
import { relative, resolve, sep } from "node:path";
import { ConfigLoader } from "../core/ConfigLoader";
import { TranslationSync, type LocalTranslations } from "../core/TranslationSync";
import {
  CatalogCheck,
  type CatalogCheckReport,
  type CatalogCheckSummary,
  type CatalogCheckUnclosedTagFinding,
} from "../core/CatalogCheck";
import { listSourceFiles } from "../core/SourceFiles";
import type { UnusedKeysReport } from "../core/UnusedKeys";
import {
  DEFAULT_FILE_TEMPLATE,
  DEFAULT_OUTPUT_PATH,
  DEFAULT_TRANSLATIONS_PATH,
  isValidFileTemplate,
} from "../defaults";
import type { ComviConfig } from "../types";
import {
  ErrorCodes,
  EXIT_FAILURE,
  EXIT_VALIDATION,
  exitCodeFor,
  exitFlushed,
  TypegenError,
} from "../utils/errors";
import { counted } from "../utils/count";
import { parseListFlag, resolveFilter } from "../utils/filterResolution";
import { localeKey } from "../utils/locales";
import { guardConsole } from "../utils/printable";

/** The locale `check` compares against when neither `--source-locale` nor `sourceLocale` names one. */
const FALLBACK_SOURCE = "en";

interface CheckCommandOptions {
  config?: string;
  path?: string;
  fileTemplate?: string;
  sourceLocale?: string;
  /** 0.7's `-s, --source`: refused with the new name. */
  source?: string | true;
  locale?: string;
  ns?: string;
  format?: string;
  identical?: boolean;
  fail: boolean;
  strict?: boolean;
  unused?: boolean;
  src?: string;
  exclude?: string;
  keep?: string;
}

/** Input `check` refuses to act on: exit 4, like every command's invalid input. */
const inputError = (message: string) => new TypegenError(message, ErrorCodes.VALIDATION_FAILED);

export function createCheckCommand(): Command {
  return (
    new Command("check")
      .description("Validate local translation catalogs against the source locale (offline)")
      .option("-c, --config <path>", "Path to .comvirc.json file (optional for check)")
      .option("-p, --path <path>", "Translations directory")
      .option("--file-template <template>", "File template, e.g. {languageTag}.json")
      .option("--source-locale <locale>", "Source locale (default: sourceLocale, else en)")
      // 0.7's spelling: refused with the new name, not an alias. Its value is optional, so a bare
      // `--source` gets the same hint, not commander's error.
      .addOption(new Option("-s, --source [locale]").hideHelp())
      .option("-l, --locale <locales>", "Check only these locales (comma-separated)")
      .option("-n, --ns <namespaces>", "Check only these namespaces (comma-separated)")
      .option("--format <format>", "Output format: text or json", "text")
      .option("--identical", "Warn when a translation equals its source")
      .option("--unused", "Warn about keys the source code does not use")
      .option("--src <paths>", "Source folders, files or globs for --unused (default: the project)")
      .option("--exclude <patterns>", "Files --unused leaves out, as in .gitignore")
      .option("--keep <patterns>", "Keys used elsewhere, e.g. errors.*,shop:* (for --unused)")
      .option("--no-fail", "Exit 0 even when there are findings")
      .option("--strict", "Fail on warnings too")
      .action(async (options: CheckCommandOptions) => {
        guardConsole(console);
        if (options.source !== undefined) {
          console.error(
            "✗ --source was renamed --source-locale: comvi check --source-locale <locale>",
          );
          await exitFlushed(EXIT_VALIDATION);
        }
        await exitFlushed(await runCheck(options));
      })
  );
}

async function runCheck(options: CheckCommandOptions): Promise<number> {
  let config: ComviConfig;
  try {
    config = await ConfigLoader.load(options.config, { requireApiKey: false, optional: true });
  } catch (error) {
    return fail(error, readFailureCode(error));
  }

  let settings: ReturnType<typeof resolveSettings>;
  try {
    settings = resolveSettings(options, config);
  } catch (error) {
    return fail(error, exitCodeFor(error));
  }

  const { translationsPath, fileTemplate, format, targets, namespaces } = settings;
  const sync = new TranslationSync({ translationsPath, fileTemplate, format: "json" });
  const sourceName = settings.source ?? FALLBACK_SOURCE;

  process.stderr.write(`Reading ${translationsPath}…\n`);
  let local: LocalTranslations;
  try {
    local = await sync.readTranslations({
      locales: targets ? [sourceName, ...targets] : undefined,
      namespaces,
    });
  } catch (error) {
    return fail(error, readFailureCode(error));
  }

  // Requested names are matched to the catalogs' own: `-l pt-BR` checks
  // `pt-br.json` and reports it as `pt-br`.
  const catalogsFor = (name: string) =>
    local.locales.filter((locale) => localeKey(locale) === localeKey(name));
  let source: string;
  try {
    // A directory that is not there explains every catalog that is missing.
    if (local.locales.length === 0 && !(await sync.directoryExists())) {
      throw inputError(
        `${translationsPath} does not exist: point translationsPath (or --path) at the directory that holds your translation files.`,
      );
    }
    // A filter typo first: it also hides the source catalog. Only the requested catalogs were
    // read, so what the directory has is listed from its file names.
    const unknownNamespaces = (namespaces ?? []).filter((ns) => !local.namespaces.includes(ns));
    const unknownLocales = (targets ?? []).filter((name) => catalogsFor(name).length === 0);
    for (const [kind, unknown] of [
      ["namespaces", unknownNamespaces],
      ["locales", unknownLocales],
    ] as const) {
      if (unknown.length === 0) continue;
      const files = await sync.listCatalogFiles();
      const found = [
        ...new Set(files.map((file) => (kind === "locales" ? file.locale : file.namespace))),
      ].sort();
      throw inputError(
        `Unknown ${kind}: ${unknown.join(", ")}: no catalog for them in ${translationsPath}` +
          `${found.length > 0 ? ` (found ${found.join(", ")})` : ""}.`,
      );
    }
    const sources = catalogsFor(sourceName);
    if (sources.length === 0) {
      throw inputError(
        settings.source === undefined
          ? `no catalog for "${FALLBACK_SOURCE}" in ${translationsPath}: name the source locale with --source-locale or "sourceLocale" in .comvirc.json`
          : `no catalog for the source locale "${sourceName}" in ${translationsPath}`,
      );
    }
    if (sources.length > 1) {
      throw inputError(
        `the source locale "${sourceName}" matches more than one catalog: ${sources.join(", ")}`,
      );
    }
    source = sources[0];
  } catch (error) {
    return fail(error, exitCodeFor(error));
  }

  let report: CatalogCheckReport;
  try {
    report = CatalogCheck.run({
      translations: local.translations,
      source,
      targets: targets ? targets.flatMap(catalogsFor) : local.locales,
      namespaces: local.namespaces,
      identical: options.identical ?? config.check?.identical ?? false,
      strict: settings.strict,
    });
  } catch (error) {
    // A bug, not the user's input: the scheme's local failure (1).
    return fail(error, exitCodeFor(error));
  }

  let unused: UnusedKeysReport | undefined;
  if (settings.unused) {
    const { src, exclude, keep, base } = settings.unused;
    try {
      const files = await listSourceFiles({
        src,
        exclude,
        base,
        skip: [config.outputPath ?? DEFAULT_OUTPUT_PATH],
      });
      // Loaded here only: the parser is 0.5 MB, and no other run needs it.
      const { findUnusedKeys } = await import("../core/UnusedKeys");
      unused = await findUnusedKeys({
        keys: Object.fromEntries(
          local.namespaces.map((ns) => [ns, Object.keys(local.translations[source][ns] ?? {})]),
        ),
        files,
        base,
        keep,
        catalogs: new Map(
          (await sync.listCatalogFiles()).map((file) => [resolve(file.filePath), file.namespace]),
        ),
      });
    } catch (error) {
      // Never 1, which says "ran and found something".
      return fail(error, EXIT_VALIDATION);
    }
    for (const pattern of unused.unmatchedKeep)
      process.stderr.write(`ℹ  keep pattern "${pattern}" matches no key\n`);
    const found = unused.unused.length + unused.unread.length;
    report.warnings += found;
    if (found > 0 && settings.strict) report.ok = false;
  }

  // Findings are the scheme's "ran and found a problem" (1), as for
  // `typegen --check`. check never talks to the platform: never 2 or 3.
  const code = report.ok || !options.fail ? 0 : EXIT_FAILURE;
  console.log(
    format === "json"
      ? JSON.stringify(
          {
            // 2: 0.8 reads messages with core's own scanner; `unbalancedTags` (a warning)
            // became `syntax` (an error: core renders the key of a message it refuses).
            // `unclosedTag` (a warning: a tag opened and never closed) was added to version 2: core renders a
            // never-closed opening tag as text; and `source.reserved` (an error):
            // a param or tag name t() or <T> keeps for itself; `reserved` and `tagParam` (a
            // name both a param and a tag) in the source and every locale report too.
            version: 2,
            source: report.source,
            // As the config writes it (or the flag gives it): the same from any directory.
            translationsPath: options.path ?? ConfigLoader.writtenPath(config, "translationsPath"),
            fileTemplate,
            keys: report.keys,
            locales: report.locales,
            // With --unused only, as `usage` below.
            summary: unused
              ? { ...report.summary, unused: unused.unused.length, unread: unused.unread.length }
              : report.summary,
            errors: report.errors,
            warnings: report.warnings,
            ok: report.ok,
            ...(unused && settings.unused
              ? {
                  usage: {
                    src: settings.unused.src,
                    files: unused.files,
                    unused: unused.unused,
                    unnamed: unused.unnamed,
                    possiblyUsed: unused.possiblyUsed,
                    unread: unused.unread,
                  },
                }
              : {}),
          },
          null,
          2,
        )
      : formatText(report, translationsPath, code, options.fail, unused, settings.unused?.src),
  );
  return code;
}

function resolveSettings(options: CheckCommandOptions, config: ComviConfig) {
  if (options.format !== "text" && options.format !== "json") {
    throw inputError(`--format must be "text" or "json", received "${options.format}"`);
  }

  const fileTemplate = options.fileTemplate ?? config.fileTemplate ?? DEFAULT_FILE_TEMPLATE;
  if (!isValidFileTemplate(fileTemplate, true)) {
    throw inputError(
      `--file-template must contain one {languageTag}, at most one {namespace} and end in ".json", received "${fileTemplate}"`,
    );
  }

  // The shared flag rule: an empty value is a usage error, not "everything".
  parseListFlag(options.sourceLocale, "--source-locale");

  return {
    translationsPath: options.path ?? config.translationsPath ?? DEFAULT_TRANSLATIONS_PATH,
    fileTemplate,
    format: options.format,
    // Matched with the shared locale key, which also trims: `--source-locale " de "` is de.
    source: options.sourceLocale ?? config.sourceLocale,
    // The source may be listed too; it is read, and never reported on.
    targets: resolveFilter(parseListFlag(options.locale, "--locale"), config.locales).value,
    namespaces: resolveFilter(parseListFlag(options.ns, "--ns"), config.namespaces).value,
    strict: options.strict ?? config.check?.strict ?? false,
    unused: resolveUnused(options, config),
  };
}

/** A comma, but not one inside a glob's braces: `src/*.{ts,tsx}` is one item. */
const BETWEEN_GLOBS = /,(?![^{}]*\})/;

/** What `--unused` reads; `undefined` when it is off. */
function resolveUnused(options: CheckCommandOptions, config: ComviConfig) {
  const flags = {
    src: parseListFlag(options.src, "--src", BETWEEN_GLOBS),
    exclude: parseListFlag(options.exclude, "--exclude", BETWEEN_GLOBS),
    keep: parseListFlag(options.keep, "--keep"),
  };
  if (!(options.unused ?? config.check?.unused)) {
    const alone = (["src", "exclude", "keep"] as const).find((flag) => flags[flag] !== undefined);
    if (alone) throw inputError(`--${alone} is an option of --unused: add --unused`);
    return undefined;
  }
  // A path in the config is relative to it, a path in a flag to the shell's directory.
  const base = ConfigLoader.dirOf(config);
  const fromShell = (paths: string[] | undefined) =>
    paths?.map((path) => {
      const from = relative(base, resolve(process.cwd(), path)).split(sep).join("/");
      return from || ".";
    });
  return {
    base,
    src: fromShell(flags.src) ?? config.check?.src ?? ["."],
    exclude: flags.exclude ?? config.check?.exclude ?? [],
    keep: flags.keep ?? config.check?.keep ?? [],
  };
}

/**
 * Reading the config or the catalogs failed. A raw file-system error — a
 * `--config` or `--path` naming the wrong kind of entry (EISDIR, ENOTDIR), one
 * that may not be read (EACCES, EPERM), EIO — is an unreadable local file:
 * invalid input (4), like the reader's own FS_READ_FAILED. Anything else goes
 * through the shared mapping.
 */
function readFailureCode(error: unknown): number {
  const errno = (error as NodeJS.ErrnoException | undefined)?.code;
  if (!(error instanceof TypegenError) && typeof errno === "string") return EXIT_VALIDATION;
  return exitCodeFor(error);
}

function fail(error: unknown, code: number): number {
  console.error(`✗ Check failed: ${error instanceof Error ? error.message : String(error)}`);
  return code;
}

type Rule = keyof CatalogCheckSummary;

const RULE_LABELS: Record<Rule, string> = {
  missing: "missing",
  stale: "stale",
  emptySource: "empty source",
  params: "params",
  plural: "plural",
  select: "select",
  tags: "tags",
  syntax: "syntax",
  unclosedTag: "unclosed tag",
  unsupportedIcu: "unsupported ICU",
  reserved: "reserved name",
  tagParam: "tag and param",
  identical: "identical",
};

/** `{x, number|date|time}` is formatted in code, not in the message: the line says where. */
const FORMAT_HINT =
  "format it in code with useFormat() (or formatNumber() and formatDate() from @comvi/core/format) and pass the value as a plain parameter";

function unsupportedLine(locale: string, f: { key: string; argumentType: string }): string {
  const hint = /^(number|date|time)$/.test(f.argumentType) ? `  ${FORMAT_HINT}` : "";
  return `unsupported ICU  ${locale}:${f.key}  ${f.argumentType}${hint}`;
}

function counts(countOf: (rule: Rule) => number): string {
  return (Object.keys(RULE_LABELS) as Rule[])
    .filter((rule) => countOf(rule) > 0)
    .map((rule) => `${countOf(rule)} ${RULE_LABELS[rule]}`)
    .join(", ");
}

const list = (values: string[]) => `{${values.join(", ")}}`;

const unclosedLine = (locale: string, f: CatalogCheckUnclosedTagFinding) =>
  `unclosed tag  ${locale}:${f.key}  ${f.tags.map((t) => `<${t}>`).join(", ")} never closed: rendered as text`;

/** The `reserved` and `tagParam` lines of one locale. */
function nameLines(
  locale: string,
  report: Pick<CatalogCheckReport["source"], "reserved" | "tagParam">,
): string[] {
  return [
    ...report.reserved.map(
      (f) =>
        `reserved name  ${locale}:${f.key}  ${f.names.map((name) => `${name}: ${reservedReason(name)}`).join("; ")} — rename it`,
    ),
    ...report.tagParam.map(
      (f) =>
        `tag and param  ${locale}:${f.key}  ${f.names.join(", ")}: a {param} and a <tag> of one name — rename one`,
    ),
  ];
}

function usageCounts({ unused, unread }: UnusedKeysReport): string {
  return [
    unused.length > 0 && `${unused.length} unused`,
    unread.length > 0 && `${counted(unread.length, "unread file")}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** How many keys of one place, and how many places, are named: `--format json` has them all. */
const NAMED = 20;
const more = (count: number) =>
  count > NAMED ? `, and ${count - NAMED} more (--format json lists them)` : "";

/** The lines of `--unused`: a doubt is printed once per place, not once per key. */
function usageLines({ unused, unnamed, possiblyUsed, unread }: UnusedKeysReport): string[] {
  const lines = unused.map((key) => `unused  ${key}`);
  if (unused.length > 0)
    lines.push(
      "the unused keys are candidates for deletion, not a guarantee: look before you delete",
    );
  for (const key of unnamed.keys) lines.push(`unnamed  ${key}`);
  const [place] = unnamed.places;
  if (place) {
    const places = unnamed.places.slice(0, NAMED).map(({ file, line }) => `${file}:${line}`);
    lines.push(
      `check the unnamed keys by hand: no text in the code names them, but ` +
        `${counted(unnamed.places.length, "place")} may read any of them: ${places.join(", ")}${more(unnamed.places.length)}`,
      `A place in a file that is not yours? Leave it out: --exclude "${place.file}"`,
    );
  }
  const places = new Map<string, string[]>();
  for (const { key, file, line, pattern } of possiblyUsed) {
    const place = `${file}:${line}  ${pattern}`;
    const keys = places.get(place);
    if (keys) keys.push(key);
    else places.set(place, [key]);
  }
  for (const [place, keys] of places)
    lines.push(`possibly used  ${place}  ${keys.slice(0, NAMED).join(", ")}${more(keys.length)}`);
  for (const { file, line, message } of unread)
    lines.push(`unread  ${file}${line === undefined ? "" : `:${line}`}  ${message}`);
  if (unread.length > 0)
    lines.push(
      "incomplete: an unread file may use any key, so none is called unused. Fix it, or leave it out with --exclude",
    );
  return lines;
}

function formatText(
  report: CatalogCheckReport,
  translationsPath: string,
  code: number,
  failOnFindings: boolean,
  unused?: UnusedKeysReport,
  src: string[] = [],
): string {
  const { source } = report;
  const targets = Object.keys(report.locales);
  const width = Math.max(source.locale.length, ...targets.map((locale) => locale.length)) + 2;
  const sourceCounts = counts((rule) =>
    rule === "emptySource" ||
    rule === "plural" ||
    rule === "syntax" ||
    rule === "unclosedTag" ||
    rule === "unsupportedIcu" ||
    rule === "reserved" ||
    rule === "tagParam"
      ? source[rule].length
      : 0,
  );
  const sourceUnknown = source.localeUnknown ? " (no Intl plural rules: only `other` checked)" : "";
  const lines = [
    `comvi check  ${translationsPath}  source=${source.locale}  ${counted(targets.length + 1, "locale")}  ${counted(report.keys, "key")}`,
    `${source.locale.padEnd(width)}source: ${sourceCounts || "ok"}${sourceUnknown}`,
  ];
  const details: string[] = [];

  for (const key of source.emptySource) details.push(`empty source  ${source.locale}:${key}`);
  for (const f of source.plural) {
    details.push(
      `plural  ${source.locale}:${f.key}  {${f.argument}} ${f.problem} ${f.categories.join(", ")}`,
    );
  }
  for (const f of source.syntax) {
    details.push(`syntax  ${source.locale}:${f.key}  ${f.message}`);
  }
  for (const f of source.unclosedTag) details.push(unclosedLine(source.locale, f));
  for (const f of source.unsupportedIcu) {
    details.push(unsupportedLine(source.locale, f));
  }
  details.push(...nameLines(source.locale, source));

  for (const locale of targets) {
    const entry = report.locales[locale];
    const line = counts((rule) => (rule === "emptySource" ? 0 : entry[rule].length));
    const unknown = entry.localeUnknown ? " (no Intl plural rules: only `other` checked)" : "";
    lines.push(`${locale.padEnd(width)}${line || "ok"}${unknown}`);

    for (const key of entry.missing) details.push(`missing  ${locale}:${key}`);
    for (const key of entry.stale) details.push(`stale  ${locale}:${key}`);
    for (const f of entry.params) {
      details.push(
        `params  ${locale}:${f.key}  source ${list(f.source)}  target ${list(f.target)}`,
      );
    }
    for (const f of entry.plural) {
      details.push(
        `plural  ${locale}:${f.key}  {${f.argument}} ${f.problem} ${f.categories.join(", ")}`,
      );
    }
    for (const f of entry.select) {
      details.push(
        `select  ${locale}:${f.key}  {${f.argument}}  source ${list(f.source)}  target ${list(f.target)}`,
      );
    }
    for (const f of entry.tags) {
      details.push(`tags  ${locale}:${f.key}  source ${list(f.source)}  target ${list(f.target)}`);
    }
    for (const f of entry.syntax) {
      details.push(`syntax  ${locale}:${f.key}  ${f.message}`);
    }
    for (const f of entry.unclosedTag) details.push(unclosedLine(locale, f));
    for (const f of entry.unsupportedIcu) {
      details.push(unsupportedLine(locale, f));
    }
    details.push(...nameLines(locale, entry));
    for (const key of entry.identical) details.push(`identical  ${locale}:${key}`);
  }

  if (unused) {
    const found = usageCounts(unused);
    const doubts = [
      unused.unnamed.keys.length > 0 && `${unused.unnamed.keys.length} unnamed`,
      unused.possiblyUsed.length > 0 && `${unused.possiblyUsed.length} possibly used`,
    ];
    lines.push(
      `code  ${[found, ...doubts].filter(Boolean).join(", ") || "every key is used"}` +
        `  (${counted(unused.files, "file")} in ${src.join(", ")})`,
    );
    for (const line of usageLines(unused)) details.push(line);
  }

  const total =
    [counts((rule) => report.summary[rule]), unused && usageCounts(unused)]
      .filter(Boolean)
      .join(", ") || "no findings";
  const suffix = !report.ok && !failOnFindings ? " (--no-fail)" : "";
  return [...lines, ...details, `${report.ok ? "✓" : "✗"} ${total} — exit ${code}${suffix}`].join(
    "\n",
  );
}
