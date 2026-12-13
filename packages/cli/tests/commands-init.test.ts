import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as nodeFs } from "fs";
import { join } from "path";
import { createInitCommand } from "../src/commands/init";
import {
  assertNoUnexpectedRequests,
  captureConsole,
  makeTempDir,
  removeTempDirs,
  stubFetch,
  stubProcessExit,
  type ConsoleCapture,
  type FetchCapture,
  type Routes,
} from "./helpers";

/**
 * `init` runs for real: ConfigLoader writes an actual `.comvirc.json` into a
 * temp directory (the command has no output flag, so `process.cwd` is the seam)
 * and only `fetch` is mocked.
 */

const PROJECT_PATH = "/v1/project";

const VALID_KEY_ROUTES: Routes = { [PROJECT_PATH]: { body: { id: 1, name: "Acme Web" } } };
const REJECTED_KEY_ROUTES: Routes = {
  [PROJECT_PATH]: { status: 401, statusText: "Unauthorized" },
};

/** The `  N. …` lines of the "Next steps" list, in the order they were printed. */
function numberedSteps(stdout: string): string[] {
  return stdout
    .split("\n")
    .map((line) => /^ {2}(\d+\. .+)$/.exec(line)?.[1])
    .filter((step): step is string => step !== undefined);
}

describe("comvi init", () => {
  let cwd: string;
  let output: ConsoleCapture;
  let http: FetchCapture;

  const readConfig = async () =>
    JSON.parse(await nodeFs.readFile(join(cwd, ".comvirc.json"), "utf-8"));

  beforeEach(async () => {
    cwd = await makeTempDir("comvi-init");
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    vi.stubEnv("COMVI_API_KEY", undefined);

    output = captureConsole();
    stubProcessExit();
    http = stubFetch(VALID_KEY_ROUTES);
  });

  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  // Release security review M2: .comvirc.json is committed; the key never goes into it.
  it("keeps a --api-key out of .comvirc.json and says how to set COMVI_API_KEY", async () => {
    await createInitCommand().parseAsync(["--api-key", "flag-key"], { from: "user" });

    expect(await readConfig()).not.toHaveProperty("apiKey");
    expect(JSON.stringify(await readConfig())).not.toContain("flag-key");
    expect(output.log).toContain("   COMVI_API_KEY=your_api_key_here");
    expect(output.stdout).not.toContain("flag-key");
  });

  it("warns that --api-key is exposed to other local users", async () => {
    await createInitCommand().parseAsync(["--api-key", "flag-key"], { from: "user" });

    expect(output.stderr).toContain("--api-key is visible to other local users");
    expect(output.stderr).toContain("Prefer the COMVI_API_KEY environment variable");
    expect(output.stdout).toContain("The API key is not written to .comvirc.json");
    expect(output.stdout).not.toContain("Using API key from COMVI_API_KEY");
  });

  it("keeps the key out of .comvirc.json when it comes from COMVI_API_KEY", async () => {
    vi.stubEnv("COMVI_API_KEY", "env-key");

    await createInitCommand().parseAsync([], { from: "user" });

    expect(await readConfig()).not.toHaveProperty("apiKey");
  });

  it("reports that the key was taken from COMVI_API_KEY", async () => {
    vi.stubEnv("COMVI_API_KEY", "env-key");

    await createInitCommand().parseAsync([], { from: "user" });

    expect(output.stdout).toContain("✓ Using API key from COMVI_API_KEY environment variable");
    expect(output.stderr).not.toContain("--api-key is visible");
  });

  it("prints how to supply a key when none is configured", async () => {
    await createInitCommand().parseAsync([], { from: "user" });

    expect(output.stdout).toContain("⚠  API key not found. Set COMVI_API_KEY environment variable");
    expect(output.stdout).toContain("✓ Created configuration file:");
    expect(output.log).toContain("   export COMVI_API_KEY=your_api_key_here");
    expect(output.log).toContain("\n   Or add to .env file (keep it out of git):");
    expect(output.log).toContain("   COMVI_API_KEY=your_api_key_here");
  });

  it("numbers the next steps without a gap when a key is configured", async () => {
    vi.stubEnv("COMVI_API_KEY", "env-key");

    await createInitCommand().parseAsync([], { from: "user" });

    expect(numberedSteps(output.stdout)).toEqual([
      "1. Run 'comvi typegen' to generate types",
      "2. Run 'comvi pull' to download translations",
      "3. Run 'comvi push' to upload translations",
    ]);
    expect(output.stdout).toContain("Next steps:");
    expect(output.stdout).toContain("(or 'comvi typegen --watch' for real-time updates)");
    expect(output.stdout).not.toContain("(undefined)");
  });

  it("numbers the next steps without a gap when no key is configured", async () => {
    await createInitCommand().parseAsync([], { from: "user" });

    expect(numberedSteps(output.stdout)).toEqual([
      "1. Set COMVI_API_KEY environment variable",
      "2. Run 'comvi typegen' to generate types",
      "3. Run 'comvi pull' to download translations",
      "4. Run 'comvi push' to upload translations",
    ]);
  });

  it("does not contact the API when no key is configured", async () => {
    await createInitCommand().parseAsync([], { from: "user" });

    expect(http.paths()).toEqual([]);
    expect(output.stdout).not.toContain("Validating API key");
    expect(output.error).toEqual([]);
  });

  it("names the project the key belongs to once validation succeeds", async () => {
    await createInitCommand().parseAsync(["--api-key", "flag-key"], { from: "user" });

    expect(output.stdout).toContain("✓ API key valid for project: Acme Web");
    expect(output.stdout).toContain("🔄 Validating API key...");
  });

  it.each([
    ["rejected", REJECTED_KEY_ROUTES, [], "the key was rejected"],
    [
      "unreachable",
      { [PROJECT_PATH]: { networkError: "connect ECONNREFUSED 127.0.0.1:3000" } },
      ["--api-url", "http://localhost:3000"],
      "the server could not be reached",
    ],
    [
      "a wrong URL",
      {
        "/api/v1/project": {
          status: 404,
          statusText: "Not Found",
          body: { message: "Route GET:/v1/project not found" },
        },
      },
      ["--api-url", "https://tms.example.com/api"],
      "the API URL looks wrong",
    ],
    // CodeRabbit: a 400 or 422 from a reachable server is not a wrong URL.
    [
      "a 400",
      {
        [PROJECT_PATH]: {
          status: 400,
          statusText: "Bad Request",
          body: { code: "BAD_REQUEST", message: "X-Gateway header is required" },
        },
      },
      [],
      "the server rejected the request: X-Gateway header is required",
    ],
    [
      "a 422 without a message",
      { [PROJECT_PATH]: { status: 422, statusText: "Unprocessable Entity", body: {} } },
      [],
      "the server rejected the request: HTTP 422",
    ],
    [
      "a 404 with a platform code",
      {
        [PROJECT_PATH]: {
          status: 404,
          statusText: "Not Found",
          body: { code: "KEY_NOT_FOUND", message: "Key not found" },
        },
      },
      [],
      "the server rejected the request: Key not found",
    ],
    // Codex review 2 (L1): a server that answered was reached.
    [
      "a 200 that is no project",
      { [PROJECT_PATH]: { body: { nope: true } } },
      [],
      "the server answered, but not with a usable reply",
    ],
    [
      "a 429",
      { [PROJECT_PATH]: { status: 429, statusText: "Too Many Requests", body: {} } },
      [],
      "the server answered, but not with a usable reply",
    ],
  ] as const)(
    "still writes the config and exits 0 when the key check fails (%s), warning why, last",
    async (_label, routes, args, reason) => {
      http = stubFetch(routes as Routes);

      await createInitCommand().parseAsync(["--api-key", "k", ...args], { from: "user" });

      expect(await readConfig()).not.toHaveProperty("apiKey");
      expect(output.stderr).toContain(`⚠  API key validation failed (${reason}): `);
      expect(output.stderr.trimEnd().split("\n").at(-1)).toBe(
        `⚠  .comvirc.json is written, but the API key was not validated: ${reason}. Fix it, then run 'comvi pull'.`,
      );
    },
  );

  // 0.8.0 differential: a rejected key prints the same stdout as 0.8.0 (the reason goes to stderr).
  it("0.8.0: a 401 prints the same stdout, the hint line included", async () => {
    http = stubFetch(REJECTED_KEY_ROUTES);

    await createInitCommand().parseAsync(["--api-key", "k"], { from: "user" });

    expect(output.stdout.split(cwd).join("<cwd>").split("\n")).toEqual([
      "🔄 Validating API key...",
      "   You can still create the config and fix the API key later.",
      "✓ Created configuration file: <cwd>/.comvirc.json",
      "",
      "⚠  The API key is not written to .comvirc.json (it is committed). Set COMVI_API_KEY:",
      "   export COMVI_API_KEY=your_api_key_here",
      "",
      "   Or add to .env file (keep it out of git):",
      "   COMVI_API_KEY=your_api_key_here",
      "",
      "Next steps:",
      "  1. Set COMVI_API_KEY environment variable",
      "  2. Run 'comvi typegen' to generate types",
      "     (or 'comvi typegen --watch' for real-time updates)",
      "  3. Run 'comvi pull' to download translations",
      "  4. Run 'comvi push' to upload translations",
    ]);
  });

  // CodeRabbit: a blank key fails before any request; the URL is not to blame.
  it("says a blank --api-key is empty, not that the URL looks wrong", async () => {
    http = stubFetch({});

    await createInitCommand().parseAsync(["--api-key", "   "], { from: "user" });

    expect(http.paths()).toEqual([]);
    expect(output.stderr.trimEnd().split("\n").at(-1)).toBe(
      "⚠  .comvirc.json is written, but the API key was not validated: the API key is empty. Fix it, then run 'comvi pull'.",
    );
    expect(output.stderr).not.toContain("the API URL looks wrong");
  });

  // QA: a base URL ending in /v1 sends requests to /v1/v1/…. 0.8.0 kept the URL; so does 0.8.1,
  // and says so.
  it("writes an --api-url ending in /v1 as given and warns that requests go to /v1/v1/…", async () => {
    http = stubFetch({
      "/v1/v1/project": {
        status: 404,
        statusText: "Not Found",
        body: { message: "Route GET:/v1/v1/project not found" },
      },
    });

    await createInitCommand().parseAsync(
      ["--api-key", "flag-key", "--api-url", "https://api.comvi.io/v1/"],
      { from: "user" },
    );

    expect(http.paths()).toEqual(["/v1/v1/project"]);
    expect((await readConfig()).apiBaseUrl).toBe("https://api.comvi.io/v1/");
    expect(output.stderr).toContain(
      "⚠  apiBaseUrl for https://api.comvi.io ends with /v1, and the CLI adds /v1 itself: requests go to …/v1/v1/….",
    );
  });

  it("exits 4 blaming the URL, not the key, when --api-url is not a URL", async () => {
    await expect(
      createInitCommand().parseAsync(["--api-key", "flag-key", "--api-url", "nonsense"], {
        from: "user",
      }),
    ).rejects.toMatchObject({ exitCode: 4 });

    expect(output.stderr).toContain(
      "✗ Invalid API base URL (--api-url): it must be an https URL (http only for localhost), without user:password",
    );
    expect(output.stderr).not.toContain("nonsense");
    expect(output.stderr).not.toContain("API key validation failed");
  });

  it("never prints a URL that does not parse: it may carry a password", async () => {
    await expect(
      createInitCommand().parseAsync(["--api-url", "https://u:secret@api.test:99999"], {
        from: "user",
      }),
    ).rejects.toMatchObject({ exitCode: 4 });
    expect(output.stderr).toContain("✗ Invalid API base URL (--api-url): it must be");
    expect(output.stderr).not.toContain("secret");
  });

  it("exits 4 when --api-url is a URL that is not http(s)", async () => {
    await expect(
      createInitCommand().parseAsync(["--api-url", "ftp://api.comvi.io"], { from: "user" }),
    ).rejects.toMatchObject({ exitCode: 4 });

    expect(output.stderr).toContain("✗ Invalid API base URL (--api-url): it must be");
    expect(output.stderr).not.toContain("ftp://api.comvi.io");
  });

  it("writes no config file when --api-url is not a URL", async () => {
    await expect(
      createInitCommand().parseAsync(["--api-url", "nonsense"], { from: "user" }),
    ).rejects.toMatchObject({ exitCode: 4 });

    await expect(nodeFs.access(join(cwd, ".comvirc.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("writes the settings given as flags", async () => {
    await createInitCommand().parseAsync(
      [
        "--api-url",
        "https://tms.example.com",
        "--out",
        "types/keys.d.ts",
        "--translations-path",
        "./locales",
        "--file-template",
        "{languageTag}/{namespace}.json",
      ],
      { from: "user" },
    );

    expect(await readConfig()).toMatchObject({
      apiBaseUrl: "https://tms.example.com",
      outputPath: "types/keys.d.ts",
      translationsPath: "./locales",
      fileTemplate: "{languageTag}/{namespace}.json",
    });
  });

  it("writes the documented defaults when no flags are given", async () => {
    await createInitCommand().parseAsync([], { from: "user" });

    expect(await readConfig()).toMatchObject({
      apiBaseUrl: "https://api.comvi.io",
      outputPath: "src/types/i18n.d.ts",
      translationsPath: "./src/locales",
      fileTemplate: "{namespace}/{languageTag}.json",
    });
  });

  it("writes no strictParams: generated params are always required", async () => {
    await createInitCommand().parseAsync([], { from: "user" });

    expect(await readConfig()).not.toHaveProperty("strictParams");
  });

  describe("when .comvirc.json already exists", () => {
    const existing = '{"apiBaseUrl":"https://existing.example.com","locales":["en"]}';

    beforeEach(async () => {
      await nodeFs.writeFile(join(cwd, ".comvirc.json"), existing);
    });

    it("exits 4 and leaves the existing file byte for byte intact", async () => {
      await expect(createInitCommand().parseAsync([], { from: "user" })).rejects.toMatchObject({
        exitCode: 4,
      });

      expect(await nodeFs.readFile(join(cwd, ".comvirc.json"), "utf-8")).toBe(existing);
      expect(output.stderr).toContain(
        `✗ Configuration already exists: ${join(cwd, ".comvirc.json")}`,
      );
      expect(output.stderr).toContain("--force");
      expect(output.stderr).toContain("left untouched");
    });

    it("refuses before it contacts the API", async () => {
      vi.stubEnv("COMVI_API_KEY", "env-key");

      await expect(createInitCommand().parseAsync([], { from: "user" })).rejects.toMatchObject({
        exitCode: 4,
      });

      expect(http.paths()).toEqual([]);
    });

    it("replaces the file when --force is given, keeping its apiBaseUrl", async () => {
      await createInitCommand().parseAsync(["--force"], { from: "user" });

      const written = await readConfig();
      expect(written).toMatchObject({ apiBaseUrl: "https://existing.example.com" });
      expect(written).not.toHaveProperty("locales");
    });

    it("--force: -u, then COMVI_API_BASE_URL, replace the file's apiBaseUrl", async () => {
      vi.stubEnv("COMVI_API_BASE_URL", "https://env.example.com");
      await createInitCommand().parseAsync(["--force"], { from: "user" });
      expect(await readConfig()).toMatchObject({ apiBaseUrl: "https://env.example.com" });

      await createInitCommand().parseAsync(["--force", "-u", "https://flag.example.com"], {
        from: "user",
      });
      expect(await readConfig()).toMatchObject({ apiBaseUrl: "https://flag.example.com" });
    });

    it("--force without a key says nothing about validating one", async () => {
      await createInitCommand().parseAsync(["--force"], { from: "user" });

      expect(output.stderr).not.toContain("not validated");
      expect(output.stdout).toContain("API key not found");
    });

    it("--force with a key: never sends it to the file's apiBaseUrl, nor to the default", async () => {
      vi.stubEnv("COMVI_API_KEY", "env-key");

      await createInitCommand().parseAsync(["--force"], { from: "user" });

      expect(http.paths()).toEqual([]);
      expect(output.stderr).toContain("apiBaseUrl");
      expect(output.stderr).toContain("COMVI_API_BASE_URL");
      expect(await readConfig()).toMatchObject({ apiBaseUrl: "https://existing.example.com" });
    });
  });

  it.each(["{languageTag}.yaml", "{namespace}.json", "{languageTag}.json"])(
    "exits 4 on --file-template %j and writes no config",
    async (template) => {
      await expect(
        createInitCommand().parseAsync(["--file-template", template], { from: "user" }),
      ).rejects.toMatchObject({ exitCode: 4 });

      expect(output.stderr).toContain('"fileTemplate" must contain');
      await expect(nodeFs.access(join(cwd, ".comvirc.json"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    },
  );

  it("--force replaces a file whose apiBaseUrl is invalid, with the default and a warning", async () => {
    await nodeFs.writeFile(join(cwd, ".comvirc.json"), '{"apiBaseUrl":"ftp://broken"}');

    await createInitCommand().parseAsync(["--force"], { from: "user" });

    expect(await readConfig()).toMatchObject({ apiBaseUrl: "https://api.comvi.io" });
    expect(output.stderr).toContain("not kept");
    expect(output.stderr).toContain("--api-url");
    expect(output.stderr).not.toContain("ftp://broken");
  });

  it("a --file-template without {namespace} names how the default template reads root files", async () => {
    await expect(
      createInitCommand().parseAsync(["--file-template", "{languageTag}.json"], { from: "user" }),
    ).rejects.toMatchObject({ exitCode: 4 });

    expect(output.stderr).toContain(
      "The default template reads a root <locale>.json as the namespace `default`.",
    );
  });

  it("--force with a key over an unusable apiBaseUrl: the key goes nowhere, and init says why", async () => {
    await nodeFs.writeFile(join(cwd, ".comvirc.json"), '{"apiBaseUrl":"ftp://staging"}');
    vi.stubEnv("COMVI_API_KEY", "env-key");

    await createInitCommand().parseAsync(["--force"], { from: "user" });

    expect(http.paths()).toEqual([]);
    expect(output.stderr).toContain("API key not validated");
    expect(await readConfig()).toMatchObject({ apiBaseUrl: "https://api.comvi.io" });
  });

  // Codex review 2 (H2): the kept address is named without its query.
  it("--force keeping another server's apiBaseUrl names only its origin", async () => {
    await nodeFs.writeFile(
      join(cwd, ".comvirc.json"),
      '{"apiBaseUrl":"https://tms.example.com/gw/p4th-s3cret?token=q-s3cret#f-s3cret"}',
    );
    vi.stubEnv("COMVI_API_KEY", "env-key");

    await createInitCommand().parseAsync(["--force"], { from: "user" });

    expect(http.paths()).toEqual([]);
    expect(output.stderr).toContain(
      "apiBaseUrl for https://tms.example.com comes from the replaced",
    );
    expect(output.stderr).not.toContain("s3cret");
  });

  it.each([
    [["-u", "https://flag.example.com"], {}],
    [[], { COMVI_API_BASE_URL: "https://env.example.com" }],
  ])("--force over an unusable apiBaseUrl with %j %j: no 'not kept' warning", async (args, env) => {
    await nodeFs.writeFile(join(cwd, ".comvirc.json"), '{"apiBaseUrl":"ftp://broken"}');
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);

    await createInitCommand().parseAsync(["--force", ...args], { from: "user" });

    expect(output.stderr).not.toContain("not kept");
  });

  it("exits 1 when the config file cannot be written", async () => {
    vi.spyOn(process, "cwd").mockReturnValue(join(cwd, "does-not-exist"));

    await expect(createInitCommand().parseAsync([], { from: "user" })).rejects.toMatchObject({
      exitCode: 1,
    });
    expect(output.stderr).toContain("✗ Failed to initialize: Failed to create config file");
  });
  it("refuses the 0.7 flag --output, naming --out, and writes nothing", async () => {
    await expect(
      createInitCommand().parseAsync(["--output", "types/keys.d.ts"], { from: "user" }),
    ).rejects.toMatchObject({ exitCode: 4 });

    expect(output.stderr).toContain("--output was renamed --out");
    await expect(nodeFs.access(join(cwd, ".comvirc.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("refuses --output without a value the same way, naming --out (D16)", async () => {
    await expect(
      createInitCommand().parseAsync(["--output"], { from: "user" }),
    ).rejects.toMatchObject({
      exitCode: 4,
    });

    expect(output.stderr).toContain("--output was renamed --out");
  });

  it("ships one binary, comvi", async () => {
    const manifest = JSON.parse(
      await nodeFs.readFile(join(__dirname, "..", "package.json"), "utf-8"),
    ) as { bin: Record<string, string> };

    expect(manifest.bin).toEqual({ comvi: "./bin/comvi.js" });
  });

  it("documents every option and default in its --help output", () => {
    const command = createInitCommand();

    const help = command.helpInformation().replace(/\n\s+/g, " ");

    expect(command.name()).toBe("init");
    for (const fragment of [
      "Initialize a new .comvirc.json configuration file",
      "-k, --api-key <key>",
      "API key for TMS (prefer COMVI_API_KEY env var)",
      "-u, --api-url <url>",
      "API base URL (default: $COMVI_API_BASE_URL, else the replaced file's with --force, else https://api.comvi.io)",
      "-o, --out <file>",
      "Declaration file comvi typegen writes",
      '(default: "src/types/i18n.d.ts")',
      "--translations-path <path>",
      "Local translations folder",
      '(default: "./src/locales")',
      "--file-template <template>",
      "File template pattern",
      "--force",
      "Overwrite an existing .comvirc.json",
    ]) {
      expect(help).toContain(fragment);
    }
  });

  it("validates the key against the --api-url host", async () => {
    await createInitCommand().parseAsync(
      ["--api-key", "flag-key", "--api-url", "https://tms.example.com"],
      { from: "user" },
    );

    expect(http.urlFor(PROJECT_PATH)).toBe("https://tms.example.com/v1/project");
  });
});
