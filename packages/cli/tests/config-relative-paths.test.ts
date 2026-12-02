import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { createTypegenCommand } from "../src/commands/generate-types";
import { createPullCommand } from "../src/commands/pull";
import { createCheckCommand } from "../src/commands/check";
import {
  assertNoUnexpectedRequests,
  captureConsole,
  ExitSignal,
  makeTempDir,
  removeTempDirs,
  stubFetch,
  stubProcessExit,
  type ConsoleCapture,
  type ProcessExitCapture,
} from "./helpers";

/**
 * C5: `.comvirc.json` is found by walking up from the working directory, so the paths in
 * it are the project's: they resolve from the config file's directory, wherever in the
 * project a command starts. A flag's path is the shell's, relative to the working directory.
 */

const PROJECT_ID = 7;
const SCHEMA = {
  v: 2,
  sourceLocale: "en",
  namespaces: { default: { hello: { params: { name: { kind: "string" } } } } },
};
const ROUTES = {
  "/v1/project": { body: { id: PROJECT_ID, name: "Acme" } },
  [`/v1/projects/${PROJECT_ID}/schema/v2`]: { body: SCHEMA },
  "/v1/translations": {
    body: { locales: ["en"], namespaces: { default: { en: { hello: "Hello {name}" } } } },
  },
};

describe("paths in .comvirc.json resolve from its directory (C5)", () => {
  let root: string;
  let sub: string;
  let exits: ProcessExitCapture;
  let output: ConsoleCapture;

  async function run(command: Command, args: string[]): Promise<number> {
    try {
      await command.parseAsync(args, { from: "user" });
    } catch (error) {
      if (!(error instanceof ExitSignal)) throw error;
    }
    return exits.codes[0];
  }

  const exists = (file: string) =>
    fs.access(file).then(
      () => true,
      () => false,
    );

  beforeEach(async () => {
    root = await fs.realpath(await makeTempDir("comvi-config-root"));
    sub = join(root, "src", "pages");
    await fs.mkdir(sub, { recursive: true });
    await fs.writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { "@comvi/react": "^0.8.0" } }),
    );
    await fs.writeFile(
      join(root, ".comvirc.json"),
      JSON.stringify({
        apiBaseUrl: "https://api.test.com",
        translationsPath: "./i18n",
        outputPath: "types/comvi.d.ts",
      }),
    );
    // Started from a subdirectory of the project (no package.json of its own).
    vi.spyOn(process, "cwd").mockReturnValue(sub);
    vi.stubEnv("COMVI_API_KEY", "test-key");
    // The test origin is the developer's own (a key from the environment goes only there).
    vi.stubEnv("COMVI_API_BASE_URL", "https://api.test.com");
    vi.stubEnv("COMVI_NO_ENV", "1");
    output = captureConsole();
    exits = stubProcessExit();
  });

  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  it("typegen writes outputPath beside the config and augments the project's package", async () => {
    stubFetch(ROUTES);

    expect(await run(createTypegenCommand(), [])).toBe(0);

    const written = await fs.readFile(join(root, "types", "comvi.d.ts"), "utf-8");
    expect(written).toContain("declare module '@comvi/react'");
    expect(await exists(join(sub, "types"))).toBe(false);
  });

  it("typegen --out is the shell's path: relative to the working directory", async () => {
    stubFetch(ROUTES);

    expect(await run(createTypegenCommand(), ["--out", "here.d.ts"])).toBe(0);

    expect(await exists(join(sub, "here.d.ts"))).toBe(true);
  });

  it("pull writes translationsPath and .comvi/schema.json beside the config", async () => {
    stubFetch(ROUTES);

    expect(await run(createPullCommand(), [])).toBe(0);

    expect(JSON.parse(await fs.readFile(join(root, "i18n", "en.json"), "utf-8"))).toEqual({
      hello: "Hello {name}",
    });
    expect(await exists(join(root, ".comvi", "schema.json"))).toBe(true);
    expect(await exists(join(sub, "i18n"))).toBe(false);
    expect(await exists(join(sub, ".comvi"))).toBe(false);
  });

  it.each([
    ["discovered config, --empty-dir", [] as string[], ["--empty-dir"]],
    ["discovered config, --empty-dir --dry-run", [], ["--empty-dir", "--dry-run"]],
    ["explicit -c from outside the project", ["-c", "CONFIG"], ["--empty-dir"]],
  ])(
    "pull %s clears the project's directory, not one under cwd (D14)",
    async (_l, config, args) => {
      await fs.mkdir(join(root, "i18n", "old"), { recursive: true });
      await fs.writeFile(join(root, "i18n", "old", "en.json"), "{}");
      if (config.length > 0) {
        const outside = await fs.realpath(await makeTempDir("comvi-elsewhere"));
        vi.spyOn(process, "cwd").mockReturnValue(outside);
        config = ["-c", join(root, ".comvirc.json")];
      }
      stubFetch(ROUTES);

      expect(await run(createPullCommand(), [...config, ...args])).toBe(0);

      const dryRun = args.includes("--dry-run");
      expect(await exists(join(root, "i18n", "old", "en.json"))).toBe(dryRun);
      expect(await exists(join(root, "i18n", "en.json"))).toBe(!dryRun);
    },
  );

  it("typegen -c config/ci.json from the app root reads the app's package.json (D15)", async () => {
    await fs.mkdir(join(root, "config"));
    await fs.writeFile(
      join(root, "config", "ci.json"),
      JSON.stringify({ translationsPath: "../i18n", outputPath: "../types/ci.d.ts" }),
    );
    await fs.mkdir(join(root, "locales"));
    await fs.writeFile(join(root, "locales", "en.json"), JSON.stringify({ a: "A" }));
    vi.spyOn(process, "cwd").mockReturnValue(root);
    stubFetch({});

    expect(await run(createTypegenCommand(), ["-c", "config/ci.json", "--from", "locales"])).toBe(
      0,
    );

    const written = await fs.readFile(join(root, "types", "ci.d.ts"), "utf-8");
    expect(written).toContain("declare module '@comvi/react'");
  });

  it("a workspace's shared config: the app the command runs in names the module (D15)", async () => {
    // The workspace root holds the config; the app declares its own binding.
    const app = join(root, "apps", "web");
    await fs.mkdir(join(app, "locales"), { recursive: true });
    await fs.writeFile(join(root, "package.json"), JSON.stringify({ name: "workspace" }));
    await fs.writeFile(
      join(app, "package.json"),
      JSON.stringify({ name: "web", dependencies: { "@comvi/vue": "^0.8.0" } }),
    );
    await fs.writeFile(join(app, "locales", "en.json"), JSON.stringify({ a: "A" }));
    vi.spyOn(process, "cwd").mockReturnValue(app);
    stubFetch({});

    expect(
      await run(createTypegenCommand(), [
        "-c",
        "../../.comvirc.json",
        "--from",
        "locales",
        "--out",
        "comvi.d.ts",
      ]),
    ).toBe(0);

    expect(await fs.readFile(join(app, "comvi.d.ts"), "utf-8")).toContain(
      "declare module '@comvi/vue'",
    );
  });

  it("pull names the schema file it wrote by its path from the working directory (D16)", async () => {
    stubFetch(ROUTES);

    expect(await run(createPullCommand(), [])).toBe(0);

    expect(output.stdout).toContain(
      `Wrote the typegen schema → ${join("..", "..", ".comvi", "schema.json")}`,
    );
  });

  it("check --format json names translationsPath as the config writes it, from anywhere (D16)", async () => {
    await fs.mkdir(join(root, "i18n"));
    await fs.writeFile(join(root, "i18n", "en.json"), JSON.stringify({ hello: "Hello" }));

    expect(await run(createCheckCommand(), ["--format", "json"])).toBe(0);
    vi.spyOn(process, "cwd").mockReturnValue(root);
    exits.codes.length = 0;
    expect(await run(createCheckCommand(), ["--format", "json"])).toBe(0);

    const reports = output.log.map((text) => JSON.parse(text).translationsPath);
    expect(reports).toEqual(["./i18n", "./i18n"]);
  });

  it("check reads translationsPath beside the config", async () => {
    await fs.mkdir(join(root, "i18n"));
    await fs.writeFile(join(root, "i18n", "en.json"), JSON.stringify({ hello: "Hello" }));

    expect(await run(createCheckCommand(), [])).toBe(0);
  });
});
