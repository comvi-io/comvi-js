import {
  API_URL_RULE,
  envSource,
  isApiUrl,
  KEY_DESTINATION_FIX,
  keyMayGo,
  serverOf,
  warnApiV1,
  type ApiSource,
} from "../core/apiBaseUrl";
import { Command, Option } from "commander";
import { promises as fs } from "fs";
import { ConfigLoader } from "../core/ConfigLoader";
import { ApiClient } from "../core/ApiClient";
import { timeoutsFromEnv, type Timeouts } from "../core/timeouts";
import { DEFAULT_FILE_TEMPLATE, DEFAULT_OUTPUT_PATH } from "../defaults";
import {
  EXIT_ACCESS,
  EXIT_UNAVAILABLE,
  EXIT_VALIDATION,
  ErrorCodes,
  exitCodeFor,
  exitFlushed,
  isTypegenError,
} from "../utils/errors";
import type { ComviConfig } from "../types";
import { guardConsole } from "../utils/printable";

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** The `apiBaseUrl` string of the config file `--force` replaces, if it has one. */
async function keptApiUrl(configPath: string): Promise<string | undefined> {
  try {
    const value = (JSON.parse(await fs.readFile(configPath, "utf-8")) as { apiBaseUrl?: unknown })
      ?.apiBaseUrl;
    return typeof value === "string" && value !== "" ? value : undefined;
  } catch {
    // No file, or one that is no JSON: there is nothing to keep.
    return undefined;
  }
}

export function createInitCommand(): Command {
  return (
    new Command("init")
      .description("Initialize a new .comvirc.json configuration file")
      .option("-k, --api-key <key>", "API key for TMS (prefer COMVI_API_KEY env var)")
      .option(
        "-u, --api-url <url>",
        "API base URL (default: $COMVI_API_BASE_URL, else the replaced file's with --force, else https://api.comvi.io)",
      )
      .option("-o, --out <file>", "Declaration file comvi typegen writes", DEFAULT_OUTPUT_PATH)
      // 0.7's spelling: refused with the new name (one flag for the declaration file).
      // Its value is optional, so `--output` alone gets the same hint, not commander's error.
      .addOption(new Option("--output [path]").hideHelp())
      .option("--translations-path <path>", "Local translations folder", "./src/locales")
      .option("--file-template <template>", "File template pattern", DEFAULT_FILE_TEMPLATE)
      .option("--force", "Overwrite an existing .comvirc.json")
      .action(async (options) => {
        guardConsole(console);
        if (options.output !== undefined) {
          console.error("✗ --output was renamed --out (-o): comvi init --out <file>");
          await exitFlushed(EXIT_VALIDATION);
        }
        // ApiClient rejects a malformed URL from inside the key-validation block,
        // where it read as "API key validation failed" — and the bad value was
        // written to the config anyway.
        // The environment the other commands read: without this, a staging key
        // was validated against production and the config pointed there.
        // `--force` keeps the replaced file's apiBaseUrl: a self-hosted or staging config
        // is not pointed at the public API by a re-run without -u.
        const configPath = ConfigLoader.defaultConfigPath();
        let kept = options.force ? await keptApiUrl(configPath) : undefined;
        // `--force` is how a broken file is replaced: an unusable address is not kept (and not
        // printed: it may carry a password).
        // Dropped with nothing in its place: the key was meant for that server, not the default.
        let dropped = false;
        if (kept !== undefined && !isApiUrl(kept)) {
          kept = undefined;
          dropped = !options.apiUrl && !process.env.COMVI_API_BASE_URL;
          if (dropped)
            console.error(
              `⚠  The apiBaseUrl of ${configPath} is not ${API_URL_RULE}: not kept. Pass --api-url to set another.`,
            );
        }
        const urlSource: ApiSource = options.apiUrl
          ? "flag"
          : process.env.COMVI_API_BASE_URL
            ? envSource("COMVI_API_BASE_URL")
            : kept
              ? "file"
              : "shell";
        const apiUrl: string =
          options.apiUrl || process.env.COMVI_API_BASE_URL || kept || "https://api.comvi.io";
        if (!isApiUrl(apiUrl)) {
          const from =
            urlSource === "flag"
              ? "--api-url"
              : urlSource === "file"
                ? `apiBaseUrl in ${configPath}`
                : "from COMVI_API_BASE_URL";
          console.error(`✗ Invalid API base URL (${from}): it must be ${API_URL_RULE}`);
          await exitFlushed(EXIT_VALIDATION);
        }
        // Written as given; a /v1 the CLI would add again is only pointed out.
        warnApiV1(apiUrl);

        // The template the next pull or push would refuse is refused here, before it is written.
        try {
          ConfigLoader.validateFileTemplate(options.fileTemplate, false);
        } catch (error) {
          if (!isTypegenError(error)) throw error;
          const hint = options.fileTemplate.includes("{namespace}")
            ? ""
            : " The default template reads a root <locale>.json as the namespace `default`.";
          console.error(`✗ ${error.message}.${hint}`);
          await exitFlushed(EXIT_VALIDATION);
        }

        let timeouts: Timeouts;
        try {
          timeouts = timeoutsFromEnv();
        } catch (error) {
          if (!isTypegenError(error)) throw error;
          console.error(`✗ ${error.message}`);
          return exitFlushed(EXIT_VALIDATION);
        }

        // `create()` replaces the file wholesale, so re-running init without this
        // guard silently dropped a configured project's namespaces, locales and
        // push/pull settings.
        if (!options.force && (await fileExists(configPath))) {
          console.error(`✗ Configuration already exists: ${configPath}`);
          console.error(
            "   Re-run 'comvi init --force' to overwrite it. The existing file was left untouched.",
          );
          await exitFlushed(EXIT_VALIDATION);
        }

        try {
          if (options.apiKey) {
            console.error(
              "⚠  --api-key is visible to other local users (ps) and shell history. " +
                "Prefer the COMVI_API_KEY environment variable.",
            );
          }

          const apiKey = options.apiKey || process.env.COMVI_API_KEY;
          // The same rule as every other command: an origin from a `.env` in the checkout
          // confirms only a key from that `.env`.
          const keySource: ApiSource = options.apiKey ? "flag" : envSource("COMVI_API_KEY");
          // The file's own origin, as every other command treats it: the key is not sent
          // there; the file is written and the key left unvalidated.
          const unchecked =
            Boolean(apiKey) && urlSource === "file" && !keyMayGo(keySource, urlSource, apiUrl);
          if (apiKey && dropped) {
            console.error(
              "⚠  API key not validated: the replaced file named another server, so the key is not sent to the default. Pass --api-url to validate it there.",
            );
          } else if (unchecked) {
            console.error(
              `⚠  API key not validated: apiBaseUrl for ${serverOf(apiUrl)} comes from the replaced ${configPath}. ` +
                `${KEY_DESTINATION_FIX}, or pass --api-url.`,
            );
          } else if (apiKey && !keyMayGo(keySource, urlSource, apiUrl)) {
            console.error(
              `✗ COMVI_API_BASE_URL from a .env would receive the API key from ${options.apiKey ? "--api-key" : "COMVI_API_KEY"}. ` +
                `${KEY_DESTINATION_FIX}, pass --api-url, or remove COMVI_API_BASE_URL from that .env.`,
            );
            await exitFlushed(EXIT_VALIDATION);
          }

          const config: Partial<ComviConfig> = {
            // Never the API key: .comvirc.json is committed. The commands read COMVI_API_KEY.
            apiBaseUrl: apiUrl,
            outputPath: options.out,
            translationsPath: options.translationsPath,
            fileTemplate: options.fileTemplate,
          };

          let rejected: unknown;
          if (apiKey && !unchecked && !dropped) {
            console.log("🔄 Validating API key...");
            try {
              const apiClient = new ApiClient({
                apiKey: apiKey,
                apiBaseUrl: config.apiBaseUrl || "https://api.comvi.io",
                ...timeouts,
              });
              const projectInfo = await apiClient.validateApiKey();
              console.log(`✓ API key valid for project: ${projectInfo.name}`);
            } catch (error) {
              rejected = error;
              if (error instanceof Error) {
                console.error(
                  `⚠  API key validation failed (${failureReason(error)}): ${error.message}`,
                );
                console.log("   You can still create the config and fix the API key later.");
              }
            }
          }

          const filePath = await ConfigLoader.create(config);

          console.log(`✓ Created configuration file: ${filePath}`);

          const fromEnv = !!process.env.COMVI_API_KEY;
          if (fromEnv && !options.apiKey) {
            console.log("\n✓ Using API key from COMVI_API_KEY environment variable");
          } else {
            console.log(
              options.apiKey
                ? "\n⚠  The API key is not written to .comvirc.json (it is committed). Set COMVI_API_KEY:"
                : "\n⚠  API key not found. Set COMVI_API_KEY environment variable:",
            );
            console.log("   export COMVI_API_KEY=your_api_key_here");
            console.log("\n   Or add to .env file (keep it out of git):");
            console.log("   COMVI_API_KEY=your_api_key_here");
          }

          console.log("\nNext steps:");

          const steps: Array<{ text: string; hint?: string }> = [
            ...(fromEnv ? [] : [{ text: "Set COMVI_API_KEY environment variable" }]),
            {
              text: "Run 'comvi typegen' to generate types",
              hint: "or 'comvi typegen --watch' for real-time updates",
            },
            { text: "Run 'comvi pull' to download translations" },
            { text: "Run 'comvi push' to upload translations" },
          ];

          steps.forEach((step, index) => {
            console.log(`  ${index + 1}. ${step.text}`);
            if (step.hint) {
              console.log(`     (${step.hint})`);
            }
          });
          // The config is still written and init exits 0 (documented); the warning is repeated last.
          if (rejected !== undefined) {
            console.error(
              `\n⚠  .comvirc.json is written, but the API key was not validated: ${failureReason(rejected)}. ` +
                "Fix it, then run 'comvi pull'.",
            );
          }
        } catch (error) {
          if (error instanceof Error) {
            console.error(`✗ Failed to initialize: ${error.message}`);
          }
          await exitFlushed(exitCodeFor(error));
        }
      })
  );
}

/** Why the key check failed, in the words of its exit code. */
function failureReason(error: unknown): string {
  switch (exitCodeFor(error)) {
    case EXIT_ACCESS:
      return "the key was rejected";
    case EXIT_UNAVAILABLE:
      if (isTypegenError(error) && error.code === ErrorCodes.API_CONNECTION_FAILED)
        return "the server could not be reached";
      if (isTypegenError(error) && error.code === ErrorCodes.API_TIMEOUT)
        return "the server did not answer in time";
      return "the server answered, but not with a usable reply";
    case EXIT_VALIDATION:
      if (isTypegenError(error, ErrorCodes.API_UNSUPPORTED)) return "the API URL looks wrong";
      if (isTypegenError(error, ErrorCodes.API_FETCH_FAILED)) {
        const { status, code, message } = error.details ?? {};
        // Only a route the server lacks (a 404 with no platform code) blames the URL.
        if (status === 404 && code === undefined) return "the API URL looks wrong";
        return `the server rejected the request: ${typeof message === "string" && message ? message : `HTTP ${String(status)}`}`;
      }
      // A blank key fails before any request.
      return "the API key is empty";
    default:
      return "the check failed";
  }
}
