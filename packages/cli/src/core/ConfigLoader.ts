import { promises as fs } from "fs";
import { dirname, resolve } from "path";
import {
  DEFAULT_FILE_TEMPLATE,
  DEFAULT_OUTPUT_PATH,
  DEFAULT_TRANSLATIONS_PATH,
  isValidFileTemplate,
} from "../defaults";
import type { ComviConfig } from "../types";
import { TypegenError, ErrorCodes } from "../utils/errors";
import { atomicWriteFile } from "../utils/atomicWrite";
import {
  API_URL_RULE,
  warnApiV1,
  envSource,
  isApiUrl,
  KEY_DESTINATION_FIX,
  keyMayGo,
  type ApiSource,
} from "./apiBaseUrl";
import { dotenvSourceOf } from "./EnvLoader";
import { isModuleSpecifier } from "@comvi/typegen";

async function fileExists(path: string): Promise<boolean> {
  try {
    await fs.access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * The JSON type a config value actually has, for an error the reader can act
 * on: `null` and an array are both `typeof "object"`, and saying so would not
 * explain what is wrong with the line they wrote.
 */
function typeNameOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * The type and the value, for a reader looking at the line they wrote — except
 * for `null`, whose type name already *is* its value, so naming both read
 * "received null null".
 */
function describe(value: unknown): string {
  return value === null ? "null" : `${typeNameOf(value)} ${JSON.stringify(value)}`;
}

/** Every top-level field `ComviConfig` declares. */
const KNOWN_CONFIG_FIELDS: ReadonlySet<string> = new Set<keyof ComviConfig>([
  "apiKey",
  "apiBaseUrl",
  "outputPath",
  "augment",
  "translationsPath",
  "fileTemplate",
  "format",
  "namespaces",
  "locales",
  "sourceLocale",
  "push",
  "pull",
  "check",
]);

/** Every field the `push`, `pull` and `check` sections declare. */
const KNOWN_SECTION_FIELDS: Readonly<Record<"push" | "pull" | "check", ReadonlySet<string>>> = {
  push: new Set(["forceMode"]),
  pull: new Set(["emptyDir"]),
  check: new Set(["identical", "strict", "unused", "src", "exclude", "keep"]),
};

const FORCE_MODES: readonly string[] = ["override", "keep", "ask", "abort"];

/** What to write instead, for the fields people are likely to carry over. */
const UNKNOWN_FIELD_HINTS: Record<string, string> = {
  languages: 'use "locales"',
  defaultNsName: '`<locale>.json` holds the namespace named "default", so delete it',
  strictParams: "generated params are always required: pass them to t()",
  defaultParams: "removed in 0.8, every generated param is required: pass params to t()",
};

export class ConfigLoader {
  private static readonly CONFIG_FILENAME = ".comvirc.json";

  /** The directory of the file each loaded config came from (the working directory without one). */
  private static readonly dirs = new WeakMap<ComviConfig, string>();

  /** The paths as the file writes them, before {@link resolvePaths}. */
  private static readonly written = new WeakMap<ComviConfig, Partial<ComviConfig>>();

  /**
   * `key` as the config file writes it (its default when it does not), relative to the
   * config's directory: the same text from any working directory, for a report to print.
   */
  static writtenPath(config: ComviConfig, key: "translationsPath" | "outputPath"): string {
    const value = (this.written.get(config) ?? config)[key];
    return value ?? (key === "translationsPath" ? DEFAULT_TRANSLATIONS_PATH : DEFAULT_OUTPUT_PATH);
  }

  /**
   * The project directory of a loaded config: the directory of its `.comvirc.json`, or the
   * working directory when the command runs on defaults. The schema file and the app's
   * `package.json` are found there.
   */
  static dirOf(config: ComviConfig): string {
    return this.dirs.get(config) ?? resolve(process.cwd());
  }

  /**
   * The config's paths are the project's, so they resolve from the directory of the file
   * (it is found by walking up: a command may start in a subdirectory, and `-c` may name a
   * file elsewhere). Every command resolves a path from the working directory, so from
   * anywhere else they are made absolute; a flag's path is the shell's and stays as typed.
   * From the config's own directory nothing changes.
   */
  private static resolvePaths(config: ComviConfig, dir: string): void {
    this.written.set(config, {
      translationsPath: config.translationsPath,
      outputPath: config.outputPath,
    });
    if (dir === resolve(process.cwd())) return;
    config.translationsPath = resolve(dir, config.translationsPath ?? DEFAULT_TRANSLATIONS_PATH);
    config.outputPath = resolve(dir, config.outputPath ?? DEFAULT_OUTPUT_PATH);
  }

  /**
   * Find the nearest `.comvirc.json` by walking up from `startDir`.
   *
   * Stops at:
   * - the directory that contains the file (success);
   * - the directory that contains `package.json` (project root — bound the walk);
   * - the filesystem root (no config in this project tree).
   *
   * The project-root bound is the rule `EnvLoader` already applies to `.env`:
   * do NOT cross into the parent of the project (CI shared dirs, $HOME), where
   * an unrelated `.comvirc.json` would be adopted along with its `apiKey`.
   */
  private static async findConfigFile(startDir: string = process.cwd()): Promise<string | null> {
    let dir = resolve(startDir);

    for (;;) {
      const configPath = resolve(dir, this.CONFIG_FILENAME);
      if (await fileExists(configPath)) return configPath;

      // `package.json` is the same project-root marker `EnvLoader` bounds its
      // `.env` walk with. Inline, not a module constant: a module-level
      // initializer is evaluated once, before a mutation run can switch it, so
      // `pnpm mutation` cannot see the claim this line makes.
      if (await fileExists(resolve(dir, "package.json"))) return null;

      const parent = dirname(dir);
      if (parent === dir) return null; // filesystem root
      dir = parent;
    }
  }

  /**
   * `requireApiKey: false` is for a command that never talks to the TMS: the
   * `apiKey` guard is skipped and `COMVI_API_KEY` / `COMVI_API_BASE_URL` are
   * not read. `optional: true` lets it run with no discovered `.comvirc.json`,
   * on the defaults `init` writes; an explicit `configPath` that does not
   * exist is still `CONFIG_NOT_FOUND`.
   */
  static async load(
    configPath?: string,
    options: { requireApiKey?: boolean; optional?: boolean } = {},
  ): Promise<ComviConfig> {
    const { requireApiKey = true, optional = false } = options;
    let filePath: string | null;

    if (configPath) {
      filePath = resolve(configPath);
      try {
        await fs.access(filePath);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        // Only a path that names nothing is a missing file. Anything else (a directory on the
        // path without search permission, a symlink loop) hides a file that may exist: that is
        // a file that cannot be read.
        if (code === "ENOENT" || code === "ENOTDIR") {
          throw new TypegenError(`Config file not found: ${filePath}`, ErrorCodes.CONFIG_NOT_FOUND);
        }
        throw new TypegenError(
          `Invalid configuration in ${filePath}: it cannot be read (${(error as Error).message})`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
    } else {
      filePath = await this.findConfigFile();
      if (!filePath && optional) {
        const defaults: ComviConfig = {
          translationsPath: DEFAULT_TRANSLATIONS_PATH,
          fileTemplate: DEFAULT_FILE_TEMPLATE,
          format: "json",
        };
        if (requireApiKey) {
          this.applyEnvironmentOverrides(defaults);
        }
        this.validateConfig(defaults, requireApiKey);
        if (requireApiKey && defaults.apiBaseUrl !== undefined) warnApiV1(defaults.apiBaseUrl);
        if (requireApiKey) this.checkKeyDestination(defaults, "");
        return defaults;
      }
      if (!filePath) {
        throw new TypegenError(
          `No ${this.CONFIG_FILENAME} found. Run 'comvi init' to create one.`,
          ErrorCodes.CONFIG_NOT_FOUND,
        );
      }
    }

    try {
      const content = await fs.readFile(filePath, "utf-8").catch((error: unknown) => {
        // A file that cannot be read (a directory, no permission) is an invalid configuration.
        throw new TypegenError(
          `Invalid configuration in ${filePath}: it cannot be read (${error instanceof Error ? error.message : String(error)})`,
          ErrorCodes.CONFIG_INVALID,
        );
      });
      const parsed: unknown = JSON.parse(content);

      // Valid JSON is not yet a config: `null` or `[]` would reach
      // `Object.keys` and the env overrides as a raw TypeError (exit 1).
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new TypegenError(
          `Invalid configuration in ${filePath}: expected a JSON object, received ${typeNameOf(parsed)}`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
      const config = parsed as ComviConfig;

      this.rejectUnknownFields(config);

      // An empty string means "not set", as it did when the commands fell back
      // to the default with `||`.
      if (config.apiBaseUrl === "") {
        delete config.apiBaseUrl;
      }

      // A command that never talks to the TMS does not read the API
      // variables, so a stale or malformed one cannot fail it.
      if (requireApiKey) {
        this.applyEnvironmentOverrides(config);
      }

      this.validateConfig(config, requireApiKey);
      // Only for a command that sends requests: `comvi check` or `typegen --from` sends none.
      if (requireApiKey && config.apiBaseUrl !== undefined) warnApiV1(config.apiBaseUrl);
      if (requireApiKey) this.checkKeyDestination(config, filePath);

      const dir = dirname(filePath);
      this.resolvePaths(config, dir);
      this.dirs.set(config, dir);
      return config;
    } catch (error) {
      if (error instanceof TypegenError) {
        throw error;
      }
      if (error instanceof SyntaxError) {
        throw new TypegenError(
          `Invalid JSON in ${filePath}: ${error.message}`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
      throw error;
    }
  }

  /**
   * The key goes to `apiBaseUrl` only when `keyMayGo` says its source may send it there. The
   * config file's own values are what is left when the environment set neither variable.
   */
  private static checkKeyDestination(config: ComviConfig, filePath: string): void {
    const url = config.apiBaseUrl;
    if (url === undefined) return;
    const key: ApiSource = process.env.COMVI_API_KEY ? envSource("COMVI_API_KEY") : "file";
    const origin: ApiSource = process.env.COMVI_API_BASE_URL
      ? envSource("COMVI_API_BASE_URL")
      : "file";
    if (origin === "shell") return;
    const named = (name: string, field: string, source: ApiSource) =>
      source === "shell"
        ? name
        : source === "dotenv"
          ? `${name} in ${dotenvSourceOf(name)}`
          : `"${field}" in ${filePath}`;
    const originNamed = named("COMVI_API_BASE_URL", "apiBaseUrl", origin);
    if (!keyMayGo(key, origin, url))
      throw new TypegenError(
        `Invalid configuration: ${originNamed} would receive the API key from ${named("COMVI_API_KEY", "apiKey", key)}. ` +
          `${KEY_DESTINATION_FIX}, or remove ${origin === "dotenv" ? "COMVI_API_BASE_URL from that .env" : "apiBaseUrl from the file"}.`,
        ErrorCodes.CONFIG_INVALID,
      );
    noticeApiOrigin(url, origin === "dotenv" ? originNamed : "apiBaseUrl in .comvirc.json");
  }

  /** Lets sensitive values such as the API key stay out of version control. */
  private static applyEnvironmentOverrides(config: ComviConfig): void {
    if (process.env.COMVI_API_KEY) {
      config.apiKey = process.env.COMVI_API_KEY;
    }

    if (process.env.COMVI_API_BASE_URL) {
      config.apiBaseUrl = process.env.COMVI_API_BASE_URL;
    }
  }

  private static validateConfig(config: ComviConfig, requireApiKey: boolean): void {
    const errors: string[] = [];

    // apiKey is required, but can come from env var (already applied in applyEnvironmentOverrides)
    if (
      requireApiKey &&
      (!config.apiKey || typeof config.apiKey !== "string" || config.apiKey.trim() === "")
    ) {
      // Never advise the config file: it is committed.
      errors.push(
        "apiKey is required: set the COMVI_API_KEY environment variable (or COMVI_API_KEY=... in a .env " +
          "file kept out of git). Create a key in the project's settings → API keys.",
      );
    }

    if (errors.length > 0) {
      throw new TypegenError(
        `Invalid configuration:\n${errors.map((e) => `  - ${e}`).join("\n")}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    this.validateScalarFields(config, requireApiKey);

    this.validateSwitches(config);

    // Filter fields: namespaces / locales.
    // Validation throws CONFIG_INVALID so the CLI maps it to exit code 4.
    config.namespaces = this.normalizeFilterField(config.namespaces, "namespaces");
    config.locales = this.normalizeFilterField(config.locales, "locales");

    // `augment` is interpolated into the generated `declare module`: a
    // non-string, or one holding a quote or line break, would produce a file
    // TypeScript cannot parse or one with injected declarations.
    if (config.augment !== undefined) {
      this.assertOptionalNonEmptyString(config.augment, "augment");
      config.augment = config.augment.trim();
      if (!isModuleSpecifier(config.augment)) {
        throw new TypegenError(
          `Invalid configuration: "augment" must be a module specifier (letters, digits and @ # . / : ~ + - _), received ${JSON.stringify(config.augment)}`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
    }
  }

  /**
   * The value of every known scalar field, checked before any command sends a
   * request or touches the filesystem. TypeScript's types do not protect a
   * hand-edited JSON file: `format: "yaml"` made `pull` write `en.yaml` beside
   * `admin/en.json`, which the next read — filtering for `.yaml` — saw only
   * half of, and `translationsPath: 42` failed later as a raw `TypeError`.
   */
  private static validateScalarFields(config: ComviConfig, envApplied: boolean): void {
    for (const key of ["outputPath", "translationsPath", "fileTemplate", "sourceLocale"] as const) {
      this.assertOptionalNonEmptyString(config[key], key);
    }

    if (config.format !== undefined && config.format !== "json") {
      throw new TypegenError(
        `Invalid configuration: "format" must be "json", the only supported format, received ${describe(config.format)}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    this.assertOptionalNonEmptyString(config.apiBaseUrl, "apiBaseUrl");
    if (config.apiBaseUrl !== undefined && !isApiUrl(config.apiBaseUrl)) {
      // The value is never printed: a refused URL may carry a password.
      throw new TypegenError(
        `Invalid configuration: "apiBaseUrl"${envApplied && process.env.COMVI_API_BASE_URL ? " (from COMVI_API_BASE_URL)" : ""} must be ${API_URL_RULE}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    // Offline (check) reads but never writes, so a template without
    // `{namespace}` — one catalog per locale — is enough for it.
    this.validateFileTemplate(config.fileTemplate, !envApplied);
  }

  /**
   * The template decides where every namespace and locale lives and which files
   * the reader picks back up. One that lacks a placeholder maps several
   * catalogs onto one file; one that does not end in `.json` is written but
   * never read, so a later push sees an empty catalog.
   */
  static validateFileTemplate(template: string | undefined, namespaceOptional: boolean): void {
    if (template === undefined || isValidFileTemplate(template, namespaceOptional)) return;

    const namespaceRule = namespaceOptional ? "at most one {namespace}" : "one {namespace}";
    const languageRule = namespaceOptional
      ? "exactly one {languageTag},"
      : "exactly one {languageTag} and";
    throw new TypegenError(
      `Invalid configuration: "fileTemplate" must contain ${languageRule} ${namespaceRule} and end in ".json" (or ".{extension}"), received ${describe(template)}`,
      ErrorCodes.CONFIG_INVALID,
    );
  }

  private static assertOptionalNonEmptyString(value: unknown, key: string): void {
    if (value === undefined || (typeof value === "string" && value.trim() !== "")) {
      return;
    }

    // A URL-carrying field is named by its type only: the value may hold a token or a password.
    const received = key === "apiBaseUrl" ? typeNameOf(value) : describe(value);
    throw new TypegenError(
      `Invalid configuration: "${key}" must be a non-empty string, received ${received}`,
      ErrorCodes.CONFIG_INVALID,
    );
  }

  /**
   * Every boolean switch in the config, and the two sections that hold them.
   *
   * A JSON string is truthy, so `"emptyDir": "false"` used to read as "yes,
   * clear the directory" — the option that deletes the local catalog, set to
   * the exact opposite of what the file says. It is refused during `load`,
   * which runs before any command opens a socket or touches the translations
   * directory.
   *
   * `push.forceMode` is the other destructive switch, checked here against
   * the four modes so a typo fails before any command runs.
   */
  private static validateSwitches(config: ComviConfig): void {
    const pull = this.assertOptionalSection(config.pull, "pull");
    this.assertOptionalBoolean(pull?.emptyDir, "pull.emptyDir");

    const push = this.assertOptionalSection(config.push, "push");
    const forceMode = push?.forceMode;
    if (forceMode !== undefined && !FORCE_MODES.includes(forceMode as string)) {
      throw new TypegenError(
        `Invalid configuration: "push.forceMode" must be one of ${FORCE_MODES.map((mode) => `"${mode}"`).join(", ")}, received ${describe(forceMode)}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    const check = this.assertOptionalSection(config.check, "check");
    this.assertOptionalBoolean(check?.identical, "check.identical");
    this.assertOptionalBoolean(check?.strict, "check.strict");
    this.assertOptionalBoolean(check?.unused, "check.unused");
    for (const key of ["src", "exclude", "keep"] as const)
      if (config.check?.[key] !== undefined)
        config.check[key] = this.normalizeFilterField(config.check[key], `check.${key}`);
  }

  private static assertOptionalBoolean(value: unknown, key: string): void {
    if (value === undefined || typeof value === "boolean") {
      return;
    }

    throw new TypegenError(
      `Invalid configuration: "${key}" must be a boolean (true or false), received ${describe(value)}`,
      ErrorCodes.CONFIG_INVALID,
    );
  }

  private static assertOptionalSection(
    value: unknown,
    key: string,
  ): Record<string, unknown> | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new TypegenError(
        `Invalid configuration: "${key}" must be an object, received ${typeNameOf(value)}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    return value as Record<string, unknown>;
  }

  /**
   * Normalize and validate an optional string-array filter from config.
   *
   * - undefined → undefined (field omitted, "all" semantics)
   * - non-array, non-string items, blank items → CONFIG_INVALID
   * - empty array → CONFIG_INVALID with "remove the field" hint
   * - duplicates after trimming → CONFIG_INVALID
   * - otherwise: returns trimmed array
   */
  private static normalizeFilterField(value: unknown, fieldName: string): string[] | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (!Array.isArray(value)) {
      throw new TypegenError(
        `Invalid configuration: "${fieldName}" must be an array of strings`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    if (value.length === 0) {
      throw new TypegenError(
        `Invalid configuration: "${fieldName}" is an empty list — remove the field${fieldName.startsWith("check.") ? "" : ` to operate on all ${fieldName}`}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    const trimmed: string[] = [];
    for (const item of value) {
      if (typeof item !== "string") {
        throw new TypegenError(
          `Invalid configuration: "${fieldName}" must contain only strings`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
      const t = item.trim();
      if (t === "") {
        throw new TypegenError(
          `Invalid configuration: "${fieldName}" contains an empty string`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
      trimmed.push(t);
    }

    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const item of trimmed) {
      if (seen.has(item)) {
        duplicates.push(item);
      }
      seen.add(item);
    }
    if (duplicates.length > 0) {
      throw new TypegenError(
        `Invalid configuration: "${fieldName}" contains duplicate values: ${[...new Set(duplicates)].join(", ")}`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    return trimmed;
  }

  /**
   * A `.comvirc.json` is hand-edited JSON the type checker never sees, so a
   * field the config does not have fails here, by name, instead of being
   * ignored. Where a field has a current equivalent, the message names it.
   */
  private static rejectUnknownFields(config: ComviConfig): void {
    for (const key of Object.keys(config)) {
      if (KNOWN_CONFIG_FIELDS.has(key)) continue;
      const instead = UNKNOWN_FIELD_HINTS[key];
      throw new TypegenError(
        `".comvirc.json" field "${key}" is not an option${instead ? `: ${instead}` : ""}.`,
        ErrorCodes.CONFIG_INVALID,
      );
    }

    // A section that is not an object is reported by `validateSwitches`.
    for (const section of ["push", "pull", "check"] as const) {
      const value: unknown = config[section];
      if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
      for (const key of Object.keys(value)) {
        if (KNOWN_SECTION_FIELDS[section].has(key)) continue;
        throw new TypegenError(
          `".comvirc.json" field "${section}.${key}" is not an option.`,
          ErrorCodes.CONFIG_INVALID,
        );
      }
    }
  }

  /** Where `create()` writes when the caller gives no explicit output path. */
  static defaultConfigPath(): string {
    return resolve(process.cwd(), this.CONFIG_FILENAME);
  }

  /** `apiKey` belongs in COMVI_API_KEY, not in the written config file. */
  static async create(config: Partial<ComviConfig>, outputPath?: string): Promise<string> {
    const filePath = outputPath || this.defaultConfigPath();

    // Never the API key (the file is committed; COMVI_API_KEY is read at runtime).
    // namespaces/locales are persisted only when set so init doesn't bake an
    // empty filter into a fresh config (treat undefined as "all").
    const configToWrite: Record<string, unknown> = {
      apiBaseUrl: config.apiBaseUrl || "https://api.comvi.io",
      outputPath: config.outputPath || DEFAULT_OUTPUT_PATH,
      translationsPath: config.translationsPath || DEFAULT_TRANSLATIONS_PATH,
      fileTemplate: config.fileTemplate || DEFAULT_FILE_TEMPLATE,
      format: config.format || "json",
      ...(config.namespaces !== undefined ? { namespaces: config.namespaces } : {}),
      ...(config.locales !== undefined ? { locales: config.locales } : {}),
      push: {
        forceMode: config.push?.forceMode || "ask",
      },
      pull: {
        emptyDir: config.pull?.emptyDir || false,
      },
    };

    const content = JSON.stringify(configToWrite, null, 2);

    try {
      // Always temp + rename: `init --force` replaces an existing config, and
      // a plain write truncates it first, so a failure halfway would destroy
      // the old file. With a secret, the new file is also 0600 from its first
      // byte, so an existing permissive config never briefly exposes the key.
      await atomicWriteFile(filePath, content, config.apiKey ? { mode: 0o600 } : {});
      return filePath;
    } catch (error) {
      if (error instanceof Error) {
        throw new TypegenError(
          `Failed to create config file: ${error.message}`,
          ErrorCodes.CONFIG_WRITE_FAILED,
          error,
        );
      }
      throw error;
    }
  }
}

let noticed = false;

/**
 * The API key goes to `apiBaseUrl`. When a checkout file (`.comvirc.json` or a `.env`: anyone who
 * can change the repository can change it) points it at another origin than the default, say
 * where, on stderr, once per run. COMVI_API_BASE_URL from the shell is the developer's own and
 * prints nothing.
 */
function noticeApiOrigin(apiBaseUrl: string, where: string): void {
  const origin = new URL(apiBaseUrl).origin;
  if (noticed || origin === "https://api.comvi.io") return;
  noticed = true;
  console.error(`ℹ  The API key is sent to ${origin} (${where})`);
}

/** Tests: a new run. */
export function resetApiOriginNotice(): void {
  noticed = false;
}
