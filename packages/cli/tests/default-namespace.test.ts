import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { generate } from "@comvi/typegen";
import { createPullCommand } from "../src/commands/pull";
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
  type ProcessExitCapture,
} from "./helpers";

/**
 * C1: one rule for the root file, in the CLI, typegen, core's `cdn()` and the platform's
 * CDN: `<locale>.json` holds the namespace NAMED `default`. A project whose default
 * namespace is called `common` keeps it in `common/<locale>.json`, as the CDN publishes it,
 * so the catalogs on disk and `.comvi/schema.json` generate the same declaration.
 */

const PROJECT_ID = 9;
const PATHS = {
  project: "/v1/project",
  namespaces: `/v1/projects/${PROJECT_ID}/namespaces`,
  translations: "/v1/translations",
  schema: `/v1/projects/${PROJECT_ID}/schema/v2`,
  commit: `/v1/projects/${PROJECT_ID}/import/commit`,
} as const;

const ROUTES = {
  [PATHS.project]: { body: { id: PROJECT_ID, name: "Acme" } },
  "/v1/project/locales": { body: { sourceLocale: "en", locales: [{ code: "en" }] } },
  // The project's default namespace is called `common`: no file layout follows from it.
  [PATHS.namespaces]: {
    body: [
      { namespace: "common", isDefault: true },
      { namespace: "default", isDefault: false },
    ],
  },
  [PATHS.translations]: {
    body: {
      locales: ["en"],
      namespaces: {
        common: { en: { hello: "Hello {name}" } },
        default: { en: { title: "Title" } },
      },
    },
  },
  [PATHS.schema]: {
    body: {
      v: 2,
      sourceLocale: "en",
      namespaces: {
        common: { hello: { params: { name: { kind: "string" } } } },
        default: { title: {} },
      },
    },
  },
};

describe("the default namespace is the one named `default` (C1)", () => {
  let root: string;
  let exits: ProcessExitCapture;
  let output: ConsoleCapture;

  async function run(command: Command, args: string[]): Promise<number> {
    try {
      await command.parseAsync(args, { from: "user" });
    } catch (error) {
      if (!(error instanceof ExitSignal)) throw error;
    }
    expect(exits.codes.length, output.stdout + output.stderr).toBeGreaterThan(0);
    return exits.codes[0];
  }

  beforeEach(async () => {
    root = await fs.realpath(await makeTempDir("comvi-default-ns"));
    await fs.writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "app", dependencies: { "@comvi/react": "^0.8.0" } }),
    );
    await fs.writeFile(
      join(root, ".comvirc.json"),
      JSON.stringify({ apiBaseUrl: "https://api.test.com", translationsPath: "locales" }),
    );
    vi.spyOn(process, "cwd").mockReturnValue(root);
    vi.stubEnv("COMVI_API_KEY", "test-key");
    // The test origin is the developer's own (a key from the environment goes only there).
    vi.stubEnv("COMVI_API_BASE_URL", "https://api.test.com");
    output = captureConsole();
    exits = stubProcessExit();
  });

  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  it("pull writes the CDN's layout, and the files type the same as .comvi/schema.json", async () => {
    stubFetch(ROUTES);

    expect(await run(createPullCommand(), [])).toBe(0);

    const read = (rel: string) => fs.readFile(join(root, "locales", rel), "utf-8").then(JSON.parse);
    expect(await read("en.json")).toEqual({ title: "Title" });
    expect(await read("common/en.json")).toEqual({ hello: "Hello {name}" });

    const fromFiles = await generate({ from: "locales", out: "a.d.ts", root, check: true });
    const fromSchema = await generate({
      from: ".comvi/schema.json",
      out: "b.d.ts",
      root,
      check: true,
    });
    expect(fromFiles.content).toBe(fromSchema.content);
  });

  it("push reads <locale>.json as `default` and common/<locale>.json as `common`", async () => {
    await fs.mkdir(join(root, "locales", "common"), { recursive: true });
    await fs.writeFile(join(root, "locales", "en.json"), JSON.stringify({ title: "Title" }));
    await fs.writeFile(
      join(root, "locales", "common", "en.json"),
      JSON.stringify({ hello: "Hello {name}" }),
    );
    const http = stubFetch({
      ...ROUTES,
      [PATHS.commit]: {
        body: {
          success: true,
          stats: {
            keysCreated: 2,
            keysUpdated: 0,
            keysDeleted: 0,
            translationsCreated: 2,
            translationsUpdated: 0,
            translationsSkipped: 0,
            namespacesCreated: [],
            skippedLocales: [],
          },
        },
      },
    });

    expect(await run(createPushCommand(), ["--force-mode", "override"])).toBe(0);

    expect((http.jsonBodyFor(PATHS.commit) as { namespaces: unknown }).namespaces).toEqual({
      default: { en: { title: "Title" } },
      common: { en: { hello: "Hello {name}" } },
    });
  });

  it("pull keeps `default` in default/<locale>.json when the tree keeps it there", async () => {
    await fs.mkdir(join(root, "locales", "default"), { recursive: true });
    await fs.writeFile(join(root, "locales", "default", "en.json"), JSON.stringify({ old: "Old" }));
    stubFetch(ROUTES);

    expect(await run(createPullCommand(), [])).toBe(0);

    const read = (rel: string) => fs.readFile(join(root, "locales", rel), "utf-8").then(JSON.parse);
    expect(await read("default/en.json")).toEqual({ title: "Title" });
    await expect(fs.access(join(root, "locales", "en.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("<locale>.json beside default/<locale>.json is refused, as typegen refuses it", async () => {
    await fs.mkdir(join(root, "locales", "default"), { recursive: true });
    await fs.writeFile(join(root, "locales", "en.json"), JSON.stringify({ a: "A" }));
    await fs.writeFile(join(root, "locales", "default", "en.json"), JSON.stringify({ b: "B" }));
    stubFetch(ROUTES);

    expect(await run(createPushCommand(), ["--force-mode", "override"])).toBe(4);
    expect(output.stderr).toContain(
      'Duplicate translation files for locale "en" and namespace "default"',
    );
    await expect(generate({ from: "locales", out: "c.d.ts", root })).rejects.toThrow(
      'Two catalogs of namespace "default", locale "en"',
    );
  });
});
