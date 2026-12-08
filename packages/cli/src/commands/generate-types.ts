import { existsSync } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import {
  generate,
  PlatformError,
  watch,
  type GenerateMessage,
  type GenerateOptions,
} from "@comvi/typegen";
import { ConfigLoader } from "../core/ConfigLoader";
import { platformSource, toCliError } from "../core/typegen";
import { DEFAULT_OUTPUT_PATH } from "../defaults";
import type { ComviConfig } from "../types";
import { counted } from "../utils/count";
import { EXIT_FAILURE, EXIT_VALIDATION, exitCodeFor, exitFlushed } from "../utils/errors";
import { guardConsole, printable } from "../utils/printable";

const CHECK_DESCRIPTION =
  "CI mode: verify the generated types are up to date, writing nothing " +
  "(exit 1 = outdated, 2 = platform unavailable, 3 = key rejected, " +
  "4 = invalid config, catalogs or a schema that cannot be emitted)";

interface TypegenFlags {
  config?: string;
  from?: string;
  out?: string;
  sourceLocale?: string;
  watch?: boolean;
  check?: boolean;
}

/**
 * `comvi typegen`: a thin wrapper over the typegen Node API, so it writes the same bytes as
 * `generate()`, `@comvi/vite-plugin`, Next and Nuxt for the same catalogs.
 *
 * Without `--from` the schema comes from the platform (`GET /schema/v2`; `--watch` follows
 * the v1 schema stream as its change signal). `--from` names a directory of JSON catalogs
 * or a wire schema file (`.comvi/schema.json`, written by `comvi pull`) and needs no key.
 */
export function createTypegenCommand(): Command {
  return new Command("typegen")
    .description("Generate the TypeScript declaration of your translation catalogs")
    .option("-c, --config <path>", "Path to .comvirc.json file")
    .option(
      "--from <path>",
      "Offline source instead of the platform: a folder of catalogs (JSON files) or a schema file (.comvi/schema.json)",
    )
    .option(
      "-o, --out <file>",
      `Declaration file to write (default: outputPath, ${DEFAULT_OUTPUT_PATH})`,
    )
    .option(
      "--source-locale <locale>",
      "With --from: the locale the types come from (default: sourceLocale)",
    )
    .option("-w, --watch", "Regenerate on every change of the catalogs")
    .option("--check", CHECK_DESCRIPTION)
    .action(async (flags: TypegenFlags, command: Command) => {
      guardConsole(console);
      try {
        if (flags.watch && flags.check) {
          console.error("✗ --watch and --check cannot be combined");
          process.exit(EXIT_VALIDATION);
        }
        const local = flags.from !== undefined;
        const config = await ConfigLoader.load(flags.config, {
          requireApiKey: !local,
          optional: local,
        });
        const options = generateOptions(config, flags);

        if (flags.watch) runWatch(options);
        else await runOnce(options, flags, command.parent ?? undefined);
      } catch (error) {
        const cliError = toCliError(error);
        if (cliError instanceof Error) console.error(`✗ Error: ${forCli(cliError.message)}`);
        await exitFlushed(exitCodeFor(cliError));
      }
    });
}

function generateOptions(config: ComviConfig, flags: TypegenFlags): GenerateOptions {
  return {
    // Flags and the config's paths (ConfigLoader) are relative to the working directory,
    // so both arrive absolute; the root only names the app whose package.json says which
    // module to augment (or `augment` in the config does).
    from: flags.from === undefined ? platformSource(config) : path.resolve(flags.from),
    out: path.resolve(flags.out ?? config.outputPath ?? DEFAULT_OUTPUT_PATH),
    root: appRoot(),
    sourceLocale: flags.sourceLocale ?? config.sourceLocale,
    fileTemplate: config.fileTemplate,
    augment: config.augment,
    onMessage: print,
  };
}

/**
 * The app the command runs in: the nearest directory with a package.json, walking up from
 * the working directory (a subdirectory of the app, or the app beside a workspace's shared
 * config), else the working directory. Not the config's directory: `-c config/ci.json` or a
 * workspace root's config does not move the app.
 */
function appRoot(): string {
  const start = path.resolve(process.cwd());
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, "package.json"))) return dir;
    if (path.dirname(dir) === dir) return start;
  }
}

function print({ level, text }: GenerateMessage): void {
  if (level === "info") console.log(`  ${text}`);
  else console.error(`${level === "warn" ? "⚠ " : "✗"} ${forCli(text)}`);
}

/** The generator names the option; on the command line the fix is the flag. */
const forCli = (text: string) =>
  text.replace(
    /^Set sourceLocale:/,
    "Several locales: pass --source-locale <locale> (or set sourceLocale in .comvirc.json):",
  );

const shown = (file: string) => path.relative(process.cwd(), path.resolve(file)) || file;

/**
 * The arguments that update the file: this run's root options that change what is read
 * (`--dotenv` names the file the key and project come from) and its typegen flags.
 */
function updateArgs(flags: TypegenFlags, root?: Command): string[] {
  const args: string[] = [];
  // Values as given; one that starts with `-` stays attached (`--out=-x`), or the parser
  // would read it as flags.
  const option = (name: string, value: string | undefined, short = name) => {
    if (value === undefined) return;
    args.push(...(value.startsWith("-") ? [`${name}=${value}`] : [short, value]));
  };
  if (root?.getOptionValueSource("dotenv") === "cli") {
    const dotenv = root.opts<{ dotenv?: string | false }>().dotenv;
    if (typeof dotenv === "string") option("--dotenv", dotenv);
    else args.push("--no-dotenv");
  }
  args.push("typegen");
  option("--from", flags.from);
  option("--source-locale", flags.sourceLocale);
  option("--out", flags.out);
  option("--config", flags.config, "-c");
  return args;
}

/**
 * The hint line for `args`, correct to paste in the shell of `platform`. POSIX shells get
 * single quotes. On Windows the same line can reach cmd.exe or PowerShell, whose quoting
 * rules conflict (and `comvi.cmd` re-parses its arguments), so the command line is printed
 * only when every value reads the same in both; otherwise the arguments are listed.
 */
export function updateHint(args: string[], platform: NodeJS.Platform = process.platform): string {
  const list = `To update, run comvi with these arguments: ${JSON.stringify(args)}`;
  // The binary's console escapes a control or bidirectional character as `\uXXXX`: on a
  // command line that names another path, in a JSON string it reads back the same.
  if (args.some((value) => printable(value) !== value)) return list;
  if (platform !== "win32") {
    // A leading `=` is quoted too: zsh reads `=name` as the path of the command `name`.
    const quote = (value: string) =>
      /^[A-Za-z0-9_./:@%+,-][A-Za-z0-9_./:@%+=,-]*$/.test(value)
        ? value
        : `'${value.replace(/'/g, "'\\''")}'`;
    return `To update, run: comvi ${args.map(quote).join(" ")}`;
  }
  return args.every((value) => /^[A-Za-z0-9_./:\\-]+$/.test(value))
    ? `To update, run: comvi ${args.join(" ")}`
    : list;
}

async function runOnce(
  options: GenerateOptions,
  flags: TypegenFlags,
  root?: Command,
): Promise<void> {
  const check = Boolean(flags.check);
  const source = typeof options.from === "string" ? shown(options.from) : "the platform";
  console.log(`🔄 Reading the schema from ${source}...`);
  const result = await generate({ ...options, check });
  const counts = `${counted(result.keys, "key")}, ${counted(result.namespaces, "namespace")}`;
  if (check) {
    if (!result.stale) {
      console.log(`✓ Types are up to date (${counts}) → ${shown(options.out)}`);
      await exitFlushed(0);
    }
    console.error(
      `✗ Types are outdated: ${shown(options.out)} differs from the schema (${counts})`,
    );
    console.error(`  ${updateHint(updateArgs(flags, root))}`);
    await exitFlushed(EXIT_FAILURE);
  }
  console.log(
    result.written
      ? `✓ Generated ${counts} → ${shown(options.out)}`
      : `✓ Up to date (${counts}), ${shown(options.out)} left as it was`,
  );
  await exitFlushed(0);
}

function runWatch(options: GenerateOptions): void {
  // Keep the process alive: a second watcher of the same file holds nothing but an
  // unref'd timer while it waits to take over.
  const keepAlive = setInterval(() => undefined, 2 ** 30);
  // `watch()` may call `onFatal` before it returns (a directory it cannot open): the watcher is
  // closed only once it exists; the rest is the command's own.
  const held: { watcher?: ReturnType<typeof watch> } = {};
  const close = () => {
    clearInterval(keepAlive);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    held.watcher?.close();
  };
  // SIGTERM too: Docker, systemd and CI runners stop processes with it.
  const stop = () => {
    close();
    console.log("\n✓ Stopped watching");
    process.exit(0);
  };
  const watcher = (held.watcher = watch({
    ...options,
    // A refused key or an unwatchable directory cannot recover: stop instead of watching nothing.
    onFatal: (error) => {
      close();
      console.error(`✗ Watch stopped: ${error.message}`);
      // A refused key is the platform's answer; a directory that cannot be watched is the
      // configuration's (4).
      process.exit(
        error instanceof PlatformError ? exitCodeFor(toCliError(error)) : EXIT_VALIDATION,
      );
    },
  }));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  void watcher.ready.then(() => {
    if (watcher.active) console.log("✓ Watching for changes...");
    console.log("Press Ctrl+C to stop\n");
  });
}
