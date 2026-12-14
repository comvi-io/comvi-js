import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { createPushCommand } from "../src/commands/push";
import {
  assertNoUnexpectedRequests,
  captureConsole,
  ExitSignal,
  makeTempDir,
  removeTempDirs,
  stubFetch,
  stubProcessExit,
  type ConsoleCapture,
  type FetchCapture,
  type ProcessExitCapture,
  type RouteResponse,
  type Routes,
} from "./helpers";

vi.mock("node:readline/promises", () => ({ createInterface: vi.fn() }));

/**
 * The command runs for real — ConfigLoader, ApiClient and TranslationSync all
 * execute against a temp directory; only `fetch` and the conflict prompt are
 * stubbed.
 */

const API_BASE_URL = "https://api.test.com";
const PROJECT_ID = 123;

const PATHS = {
  project: "/v1/project",
  translations: "/v1/translations",
  importCommit: `/v1/projects/${PROJECT_ID}/import/commit`,
} as const;

/** Answers the project lookup. */
const DEFAULT_NAMESPACE_ROUTES: Routes = {
  [PATHS.project]: { body: { id: PROJECT_ID } },
  // A root <locale>.json is the namespace named "default": the CLI checks the project has it.
  [`/v1/projects/${PROJECT_ID}/namespaces`]: { body: [{ namespace: "default", isDefault: true }] },
  // The locales push checks local files against before it writes.
  "/v1/project/locales": {
    body: {
      sourceLocale: "en",
      locales: ["en", "de", "uk", "es", "fr"].map((code) => ({ code })),
    },
  },
};

/** A commit that created one key and value and changed another value. */
const COMMIT_OK: RouteResponse = {
  body: {
    success: true,
    stats: {
      keysCreated: 1,
      keysUpdated: 1,
      keysDeleted: 0,
      translationsCreated: 1,
      translationsUpdated: 1,
      translationsSkipped: 0,
      namespacesCreated: [],
      skippedLocales: [],
    },
  },
};

const originalIsTTY = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");

describe("comvi push", () => {
  let root: string;
  let localesDir: string;
  let exits: ProcessExitCapture;
  let output: ConsoleCapture;
  let http: FetchCapture;

  function commitBody(): Record<string, unknown> {
    return http.jsonBodyFor(PATHS.importCommit);
  }

  function setStdinTTY(isTTY: boolean): void {
    Object.defineProperty(process.stdin, "isTTY", { value: isTTY, configurable: true });
  }

  function scriptPrompt(answers: string[]): {
    question: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  } {
    const remaining = [...answers];
    const question = vi.fn(async () => {
      const answer = remaining.shift();
      if (answer === undefined) {
        throw new Error(`prompt asked more times than the ${answers.length} scripted answers`);
      }
      return answer;
    });
    const close = vi.fn();

    vi.mocked(createInterface).mockReturnValue({ question, close } as unknown as ReturnType<
      typeof createInterface
    >);

    return { question, close };
  }

  async function writeConfig(config: Record<string, unknown>): Promise<string> {
    const configPath = join(root, ".comvirc.json");
    await fs.writeFile(
      configPath,
      JSON.stringify({ apiKey: "test-key", apiBaseUrl: API_BASE_URL, ...config }),
      "utf-8",
    );
    return configPath;
  }

  async function writeTranslationFile(
    relativePath: string,
    translations: Record<string, string>,
  ): Promise<void> {
    const filePath = join(localesDir, relativePath);
    await fs.mkdir(dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(translations), "utf-8");
  }

  /**
   * The sentinel thrown by the `process.exit` spy is caught by the command's own
   * `catch`, which then exits again — in production the first call already ended
   * the process, so the first recorded code is the one that ships.
   */
  async function runPush(args: string[]): Promise<number> {
    try {
      await createPushCommand().parseAsync(args, { from: "user" });
    } catch (error) {
      if (!(error instanceof ExitSignal)) {
        throw error;
      }
    }

    if (exits.codes.length === 0) {
      throw new Error("push returned without calling process.exit");
    }
    return exits.codes[0];
  }

  beforeEach(async () => {
    vi.stubEnv("COMVI_API_KEY", "");
    vi.stubEnv("COMVI_API_BASE_URL", "");

    vi.mocked(createInterface).mockReset();
    vi.mocked(createInterface).mockImplementation(() => {
      throw new Error("the conflict prompt opened in a test that scripted no answers");
    });
    setStdinTTY(false);

    exits = stubProcessExit();
    output = captureConsole();

    root = await makeTempDir("comvi-push");
    localesDir = join(root, "locales");
  });

  afterEach(async () => {
    if (originalIsTTY) {
      Object.defineProperty(process.stdin, "isTTY", originalIsTTY);
    } else {
      delete (process.stdin as { isTTY?: boolean }).isTTY;
    }
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  it("exits 4 without an API key and sends no request", async () => {
    const configPath = await writeConfig({ apiKey: undefined, translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    const http = stubFetch({});

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(4);
    expect(output.stderr).toContain("apiKey is required");
    expect(http.requests).toEqual([]);
  });

  it.each([["--locale"], ["--ns"]])(
    "exits 4 without a request when %s is given empty",
    async (flag) => {
      const configPath = await writeConfig({ translationsPath: localesDir });
      await writeTranslationFile("en.json", { greeting: "Hello" });
      const http = stubFetch({});

      expect(await runPush(["-c", configPath, "--force-mode", "override", flag, ""])).toBe(4);

      expect(output.stderr).toContain(flag);
      expect(http.requests).toEqual([]);
    },
  );

  it("uploads the local files as a namespace-keyed import commit", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    await writeTranslationFile("admin/en.json", { title: "Admin" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(commitBody()).toEqual({
      namespaces: {
        default: { en: { greeting: "Hello" } },
        admin: { en: { title: "Admin" } },
      },
      options: {
        conflictResolution: "keep_local",
        createNamespaces: true,
        deleteOrphans: false,
      },
    });
    expect(output.log).toContain("  Keys created: 1");
    expect(output.log).toContain("  Values: 1 new, 1 changed, 0 kept on the platform");
    expect(output.stdout).toContain("Loading configuration");
    expect(output.stdout).toContain("Reading local translation files");
    expect(output.stdout).toContain("Pushing translations to TMS");
    expect(output.log).toContain("\n✓ Push complete!");
    expect(output.stderr).not.toContain("Not imported");
  });

  it("warns about the locales the platform did not import", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    await writeTranslationFile("fr.json", { greeting: "Bonjour" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.importCommit]: {
        body: {
          success: true,
          stats: {
            ...(COMMIT_OK.body as { stats: object }).stats,
            skippedLocales: ["fr"],
          },
        },
      },
    });

    expect(await runPush(["-c", configPath, "--force-mode", "override"])).toBe(0);

    expect(output.stderr).toContain(
      "⚠  Not imported: fr — not a project locale, or this API key may not write it.",
    );
  });

  it("reports the conflicts the platform kept", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: {
        body: {
          success: true,
          stats: {
            ...(COMMIT_OK.body as { stats: object }).stats,
            keysCreated: 0,
            translationsCreated: 0,
            translationsUpdated: 0,
            translationsSkipped: 1,
          },
        },
      },
    });

    expect(await runPush(["-c", configPath, "--force-mode", "keep"])).toBe(0);

    expect(output.log).toContain("  Values: 0 new, 0 changed, 1 kept on the platform");
  });

  it("reports only the key count an older platform can be trusted with", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.importCommit]: {
        body: { success: true, stats: { keysCreated: 1, translationsUpdated: 1 } },
      },
    });

    expect(await runPush(["-c", configPath, "--force-mode", "override"])).toBe(0);

    expect(output.log).toContain("  Keys created: 1");
    expect(output.stdout).not.toContain("Values:");
    expect(output.stdout).not.toContain("Updated");
  });

  it("does not fetch remote translations in override mode", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(http.paths()).toEqual([
      PATHS.project,
      `/v1/projects/${PROJECT_ID}/namespaces`,
      "/v1/project/locales",
      PATHS.importCommit,
    ]);
  });

  it("--dry-run reports the diff against remote and sends no import commit", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello", farewell: "Bye" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
    });

    const exitCode = await runPush(["-c", configPath, "--dry-run"]);

    expect(exitCode).toBe(0);
    expect(output.log).toContain("  ✅ New values: 1");
    expect(output.log).toContain("  ⚠️  Changed values: 1 (they conflict with the platform)");
    expect(output.stdout).not.toContain("keys");
    expect(output.log).toContain("\n  Run with --force-mode override to overwrite remote values.");
    expect(output.log).toContain(
      "  Run with --force-mode keep to upload only non-conflicting values.",
    );
    expect(output.log).toContain("\n📦 Push preview (dry run):");
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("--dry-run omits the force-mode hints when nothing conflicts", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
    });

    const exitCode = await runPush(["-c", configPath, "--dry-run"]);

    expect(exitCode).toBe(0);
    expect(output.log).toContain("  ⚠️  Changed values: 0 (they conflict with the platform)");
    expect(output.log).not.toContain(
      "\n  Run with --force-mode override to overwrite remote values.",
    );
  });

  it.each([[[]], [["--dry-run"]]])(
    "exits 4 naming file and key for a message core cannot compile, and sends nothing (%j)",
    async (extra) => {
      const configPath = await writeConfig({ translationsPath: localesDir });
      await writeTranslationFile("en.json", { greeting: "Hello" });
      await writeTranslationFile("shop/de.json", { "cart.items": "{count, plural, one {# item}" });
      await writeTranslationFile("shop/en.json", { "cart.total": "{n, plural, one {# item}}" });
      const http = stubFetch(DEFAULT_NAMESPACE_ROUTES);

      const exitCode = await runPush(["-c", configPath, "--force-mode", "override", ...extra]);

      expect(exitCode).toBe(4);
      expect(output.stderr).toContain(join(localesDir, "shop", "de.json"));
      expect(output.stderr).toContain("cart.items");
      expect(output.stderr).toContain("never closed");
      expect(output.stderr).toContain(join(localesDir, "shop", "en.json"));
      expect(output.stderr).toContain("cart.total: a plural or selectordinal without `other`");
      // Read-only requests only: the locales it may write, before it judges what it sends.
      expect(http.paths()).not.toContain(PATHS.importCommit);
      expect(http.paths()).not.toContain(PATHS.translations);
    },
  );

  it("--skip-unknown-locales: a broken message in a known locale still stops the push, exit 4", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "{n, plural, one {# item}}" });
    await writeTranslationFile("xx.json", { greeting: "Hello" });
    http = stubFetch(DEFAULT_NAMESPACE_ROUTES);

    const exitCode = await runPush([
      "-c",
      configPath,
      "--force-mode",
      "override",
      "--skip-unknown-locales",
    ]);

    expect(exitCode).toBe(4);
    expect(output.stderr).toContain(join(localesDir, "en.json"));
    expect(output.stderr).toContain("greeting: a plural or selectordinal without `other`");
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  // Offline, the refusal comes before any request, except under --skip-unknown-locales: which
  // locales are skipped is the project's answer, so that flag reaches the network first.
  async function pushOffline(extra: string[]): Promise<number> {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "{n, plural, one {# item}}" });
    const offline = { networkError: "ECONNREFUSED" };
    http = stubFetch(
      Object.fromEntries(Object.keys(DEFAULT_NAMESPACE_ROUTES).map((path) => [path, offline])),
    );
    return runPush(["-c", configPath, "--force-mode", "override", ...extra]);
  }

  it("offline, a broken message exits 4 naming the key, before any request", async () => {
    expect(await pushOffline([])).toBe(4);
    expect(output.stderr).toContain("greeting: a plural or selectordinal without `other`");
    expect(http.paths()).toEqual([]);
  });

  it("offline with --skip-unknown-locales, a broken message in a known locale exits 2 (network)", async () => {
    expect(await pushOffline(["--skip-unknown-locales"])).toBe(2);
    expect(output.stderr).not.toContain("greeting:");
    expect(http.paths().length).toBeGreaterThan(0);
  });

  it("--skip-unknown-locales: a broken message in a skipped locale does not block the push", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    await writeTranslationFile("xx.json", { greeting: "{broken" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush([
      "-c",
      configPath,
      "--force-mode",
      "override",
      "--skip-unknown-locales",
    ]);

    expect(exitCode).toBe(0);
    expect(commitBody().namespaces).toEqual({ default: { en: { greeting: "Hello" } } });
  });

  it("pushes a never-closed tag and an argument type core does not compile (check warns, core renders)", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { line: "One<br>two", price: "{n, number}" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(http.paths()).toContain(PATHS.importCommit);
  });

  it.each([
    ["{x, number} {n, plural, one {#}}", 0],
    ["{n, plural, one {{x, number}}}", 0],
    ["{n, plural, one {#}} {x, number}", 4],
    ["{n, selectordinal, one {#st}}", 4],
  ])("judges %j beside an argument type core does not format: exit %i", async (message, code) => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { a: message });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    expect(await runPush(["-c", configPath, "--force-mode", "override"])).toBe(code);
    if (code === 4) {
      expect(output.stderr).toContain("a: a plural or selectordinal without `other`");
      expect(http.paths()).not.toContain(PATHS.importCommit);
    }
  });

  it("exits 4 naming a translations directory that does not exist (QA: read as an empty push)", async () => {
    const configPath = await writeConfig({ translationsPath: join(localesDir, "nope") });
    http = stubFetch(DEFAULT_NAMESPACE_ROUTES);

    expect(await runPush(["-c", configPath, "--force-mode", "override"])).toBe(4);
    expect(output.stderr).toContain(
      `does not exist (${join(localesDir, "nope")}): point translationsPath (or --path) at the directory`,
    );
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("exits 4 when there are no local translation files", async () => {
    await fs.mkdir(localesDir, { recursive: true });
    const configPath = await writeConfig({ translationsPath: localesDir });
    http = stubFetch(DEFAULT_NAMESPACE_ROUTES);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(4);
    expect(output.stderr).toContain("No translation values to push");
    expect(output.stderr).toContain("--allow-empty");
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("exits 4 on an unknown --force-mode before touching the API", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({});

    const exitCode = await runPush(["-c", configPath, "--force-mode", "merge"]);

    expect(exitCode).toBe(4);
    expect(output.error[0]).toBe("✗ Invalid force-mode: merge. Use: override, keep, ask, or abort");
    expect(http.requests).toEqual([]);
  });

  it("exits 4 when .comvirc.json configures an unknown force mode", async () => {
    const configPath = await writeConfig({
      translationsPath: localesDir,
      push: { forceMode: "merge" },
    });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({});

    const exitCode = await runPush(["-c", configPath]);

    expect(exitCode).toBe(4);
    // Refused while loading the config, before the push reads a file or opens a socket.
    expect(output.error[0]).toBe(
      '✗ Push failed: Invalid configuration: "push.forceMode" must be one of "override", "keep", "ask", "abort", received string "merge"',
    );
    expect(http.requests).toEqual([]);
  });

  it("ask mode pushes without prompting when nothing conflicts", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(createInterface).not.toHaveBeenCalled();
    // Nothing conflicted in the preview, so nothing may be overwritten: a value
    // a translator saves between the preview and the commit stops the push.
    expect(commitBody().options).toEqual({
      conflictResolution: "fail",
      createNamespaces: true,
      deleteOrphans: false,
    });
  });

  it("ask mode stops when a value changed on the platform after its preview", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello", farewell: "Bye" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
      [PATHS.importCommit]: {
        body: {
          success: false,
          stats: { keysCreated: 0, translationsUpdated: 0 },
          errors: [
            {
              key: "greeting",
              namespace: "default",
              message: "Conflict: local value differs from server value",
            },
          ],
        },
      },
    });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(1);
    expect(output.error[0]).toBe(
      "✗ Push failed: 1 value changed on the platform since this push read them (default:greeting). " +
        "Nothing was written; run the push again to resolve it.",
    );
  });

  it("ask mode exits 4 with an actionable hint when stdin is not a terminal", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
    });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(4);
    expect(output.error[0]).toBe(
      "✗ Push failed: --force-mode ask requires an interactive terminal. " +
        "Use --force-mode override, keep, or abort.",
    );
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("ask mode answered with 'o' pushes local values and closes the prompt", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });
    setStdinTTY(true);
    const { question, close } = scriptPrompt(["o"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(question).toHaveBeenCalledWith(
      "Found 1 conflicting translation. Choose: [o]verride, [k]eep, [a]bort: ",
    );
    expect(close).toHaveBeenCalledTimes(1);
    expect(createInterface).toHaveBeenCalledWith({ input: process.stdin, output: process.stdout });
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_local" });
  });

  it("ask mode answered with 'k' keeps remote values and reports the skipped conflicts", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });
    setStdinTTY(true);
    scriptPrompt(["k"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_server" });
  });

  it("ask mode answered with 'a' exits 1 without sending an import commit", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
    });
    setStdinTTY(true);
    scriptPrompt(["a"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(1);
    expect(output.error[0]).toBe(
      "✗ Push failed: Conflict detected for 1 translation. Use --force-mode override or keep.",
    );
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("ask mode re-prompts after an answer it does not recognise", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });
    setStdinTTY(true);
    const { question } = scriptPrompt(["maybe", "keep"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(question).toHaveBeenCalledTimes(2);
    expect(output.log).toContain("Please enter override, keep, or abort.");
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_server" });
  });

  it("sends no commit for files that hold no translation values, with --allow-empty", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", {});
    http = stubFetch(DEFAULT_NAMESPACE_ROUTES);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override", "--allow-empty"]);

    expect(exitCode).toBe(0);
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("resolves conflicts with the force mode configured in .comvirc.json", async () => {
    const configPath = await writeConfig({
      translationsPath: localesDir,
      push: { forceMode: "override" },
    });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });

    const exitCode = await runPush(["-c", configPath]);

    expect(exitCode).toBe(0);
    expect(createInterface).not.toHaveBeenCalled();
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_local" });
  });

  it("lets --force-mode replace the force mode configured in .comvirc.json", async () => {
    const configPath = await writeConfig({
      translationsPath: localesDir,
      push: { forceMode: "override" },
    });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "keep"]);

    expect(exitCode).toBe(0);
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_server" });
  });

  it("uploads only the namespaces configured in .comvirc.json", async () => {
    const configPath = await writeConfig({
      translationsPath: localesDir,
      namespaces: ["admin"],
    });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    await writeTranslationFile("admin/en.json", { title: "Admin" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(output.log).toContain("📄 Using namespaces from .comvirc.json: admin");
    expect(commitBody().namespaces).toEqual({ admin: { en: { title: "Admin" } } });
  });
  it("documents every option in its --help output", () => {
    const command = createPushCommand();

    const help = command.helpInformation().replace(/\n\s+/g, " ");

    expect(command.name()).toBe("push");
    for (const fragment of [
      "Upload local translations to TMS",
      "-c, --config <path>",
      "Path to .comvirc.json file",
      "-l, --locale <locales>",
      "Filter by locales (comma-separated)",
      "-n, --ns <namespaces>",
      "Filter by namespaces (comma-separated)",
      "-p, --path <path>",
      "Override translations source path",
      "--dry-run",
      "Preview changes without applying",
      "--force-mode <mode>",
      "Conflict resolution: override, keep, ask, abort (default: ask)",
    ]) {
      expect(help).toContain(fragment);
    }
  });

  it("joins multi-value config filters with commas in the announcements", async () => {
    const configPath = await writeConfig({
      translationsPath: localesDir,
      locales: ["en", "uk"],
      namespaces: ["default", "admin"],
    });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    await writeTranslationFile("uk.json", { greeting: "Привіт" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(output.log).toContain("📄 Using locales from .comvirc.json: en, uk");
    expect(output.log).toContain("📄 Using namespaces from .comvirc.json: default, admin");
  });

  it("falls back to the documented API base URL when the config sets none", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir, apiBaseUrl: undefined });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(http.urlFor(PATHS.importCommit)).toBe(`https://api.comvi.io${PATHS.importCommit}`);
  });

  it("reads from ./src/locales when neither --path nor the config names a source", async () => {
    root = await fs.realpath(root);
    vi.spyOn(process, "cwd").mockReturnValue(root);
    const configPath = await writeConfig({});
    const defaultDir = join(root, "src", "locales");
    await fs.mkdir(defaultDir, { recursive: true });
    await fs.writeFile(join(defaultDir, "en.json"), JSON.stringify({ greeting: "Hello" }), "utf-8");
    http = stubFetch({ ...DEFAULT_NAMESPACE_ROUTES, [PATHS.importCommit]: COMMIT_OK });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "override"]);

    expect(exitCode).toBe(0);
    expect(commitBody().namespaces).toEqual({ default: { en: { greeting: "Hello" } } });
  });

  it("--dry-run diffs against the remote values matching the filters", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
    });

    const exitCode = await runPush(["-c", configPath, "--dry-run", "-l", "en", "-n", "default"]);

    expect(exitCode).toBe(0);
    expect(http.urlFor(PATHS.translations)).toBe(
      `${API_BASE_URL}/v1/translations?locales=en&namespaces=default`,
    );
  });

  it("ask mode diffs against the remote values matching the filters", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });

    const exitCode = await runPush([
      "-c",
      configPath,
      "--force-mode",
      "ask",
      "-l",
      "en",
      "-n",
      "default",
    ]);

    expect(exitCode).toBe(0);
    expect(http.urlFor(PATHS.translations)).toBe(
      `${API_BASE_URL}/v1/translations?locales=en&namespaces=default`,
    );
  });

  it("--force-mode abort pushes with fail-on-conflict resolution when nothing conflicts", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hello" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });

    const exitCode = await runPush(["-c", configPath, "--force-mode", "abort"]);

    expect(exitCode).toBe(0);
    expect(output.stderr).not.toContain("Invalid force-mode");
    expect(commitBody().options).toMatchObject({ conflictResolution: "fail" });
  });

  it("ask mode accepts the full word 'override'", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });
    setStdinTTY(true);
    scriptPrompt(["override"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_local" });
  });

  it("ask mode accepts the full word 'abort'", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
    });
    setStdinTTY(true);
    scriptPrompt(["abort"]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(1);
    expect(output.error[0]).toBe(
      "✗ Push failed: Conflict detected for 1 translation. Use --force-mode override or keep.",
    );
    expect(http.paths()).not.toContain(PATHS.importCommit);
  });

  it("ask mode trims and lowercases the answer before matching it", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir });
    await writeTranslationFile("en.json", { greeting: "Hello" });
    http = stubFetch({
      ...DEFAULT_NAMESPACE_ROUTES,
      [PATHS.translations]: {
        body: { locales: ["en"], namespaces: { default: { en: { greeting: "Hola" } } } },
      },
      [PATHS.importCommit]: COMMIT_OK,
    });
    setStdinTTY(true);
    const { question } = scriptPrompt([" O "]);

    const exitCode = await runPush(["-c", configPath, "--force-mode", "ask"]);

    expect(exitCode).toBe(0);
    expect(question).toHaveBeenCalledTimes(1);
    expect(commitBody().options).toMatchObject({ conflictResolution: "keep_local" });
  });

  it("exits 4 without calling the API when .comvirc.json is invalid", async () => {
    const configPath = await writeConfig({ translationsPath: localesDir, locales: [] });
    http = stubFetch({});

    const exitCode = await runPush(["-c", configPath]);

    expect(exitCode).toBe(4);
    expect(output.error[0]).toContain('"locales" is an empty list');
    expect(http.requests).toEqual([]);
  });
});
