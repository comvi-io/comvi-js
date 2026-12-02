import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { createPullCommand } from "../src/commands/pull";
import { createPushCommand } from "../src/commands/push";
import { createTranslateCommand } from "../src/commands/translate";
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
  type Routes,
} from "./helpers";

/**
 * A tree CLI 0.7 left behind, after the upgrade (A1, A5). 0.7 put the namespace the project
 * flags as its default (`common`) in `<locale>.json`; 0.8 reads that file as the namespace
 * NAMED `default`. Nothing may be sent from it to a project that has no `default`
 * namespace (the import would create one and copy `common` into it), and nothing local is
 * lost: the file carries edits the platform does not have.
 */

const PATHS = {
  project: "/v1/project",
  namespaces: "/v1/projects/123/namespaces",
  locales: "/v1/project/locales",
  translations: "/v1/translations",
  schema: "/v1/projects/123/schema/v2",
  commit: "/v1/projects/123/import/commit",
  fill: "/v1/projects/123/mt/fill",
} as const;

const LEGACY_EN = { hello: "Hello (local edit)", localOnly: "Only here" };
const LEGACY_DEFAULT_EN = { title: "Title (local)" };
const ADMIN_EN = { panel: "Panel" };

const COMMIT_OK = {
  body: {
    success: true,
    stats: {
      keysCreated: 1,
      keysUpdated: 0,
      keysDeleted: 0,
      translationsCreated: 1,
      translationsUpdated: 0,
      translationsSkipped: 0,
      namespacesCreated: [],
      skippedLocales: [],
    },
  },
};

/** The project: `common` flagged default, and in variant B a literal `default` too. */
function routes(withLiteralDefault: boolean): Routes {
  const namespaces = [
    { namespace: "common", isDefault: true },
    { namespace: "admin", isDefault: false },
    ...(withLiteralDefault ? [{ namespace: "default", isDefault: false }] : []),
  ];
  return {
    [PATHS.project]: { body: { id: 123, name: "Acme", sourceLocale: "en" } },
    [PATHS.namespaces]: { body: namespaces },
    [PATHS.locales]: { body: { sourceLocale: "en", locales: [{ code: "en" }, { code: "de" }] } },
    [PATHS.translations]: {
      body: {
        locales: ["en", "de"],
        namespaces: {
          common: { en: { hello: "Hello (remote)" } },
          admin: { en: { panel: "Panel (remote)" } },
          ...(withLiteralDefault ? { default: { en: { title: "Title (remote)" } } } : {}),
        },
      },
    },
    [PATHS.schema]: { body: { v: 2, sourceLocale: "en", namespaces: {} } },
    [PATHS.commit]: COMMIT_OK,
  };
}

describe("a tree CLI 0.7 wrote, after the upgrade (A1, A5)", () => {
  let root: string;
  let locales: string;
  let exits: ProcessExitCapture;
  let output: ConsoleCapture;
  let http: FetchCapture;

  async function run(command: Command, args: string[]): Promise<number> {
    try {
      await command.parseAsync(args, { from: "user" });
    } catch (error) {
      if (!(error instanceof ExitSignal)) throw error;
    }
    expect(exits.codes.length, output.stdout + output.stderr).toBeGreaterThan(0);
    return exits.codes[0];
  }

  const write = async (rel: string, value: unknown) => {
    await fs.mkdir(join(locales, rel, ".."), { recursive: true });
    await fs.writeFile(join(locales, rel), JSON.stringify(value));
  };
  const read = async (rel: string) => JSON.parse(await fs.readFile(join(locales, rel), "utf-8"));
  const sent = () => http.paths().filter((p) => p === PATHS.commit || p === PATHS.fill);

  beforeEach(async () => {
    root = await fs.realpath(await makeTempDir("comvi-upgrade"));
    locales = join(root, "locales");
    await fs.writeFile(
      join(root, ".comvirc.json"),
      JSON.stringify({ apiBaseUrl: "https://api.test.com", translationsPath: "locales" }),
    );
    await fs.writeFile(join(root, "package.json"), "{}");
    vi.spyOn(process, "cwd").mockReturnValue(root);
    vi.stubEnv("COMVI_API_KEY", "test-key");
    // The test origin is the developer's own (a key from the environment goes only there).
    vi.stubEnv("COMVI_API_BASE_URL", "https://api.test.com");
    output = captureConsole();
    exits = stubProcessExit();
    // 0.7's layout for a project whose default namespace is `common`.
    await write("en.json", LEGACY_EN);
    await write("admin/en.json", ADMIN_EN);
  });

  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  describe("project with `common` only", () => {
    it.each([
      ["push", () => createPushCommand(), ["--force-mode", "override"]],
      ["push --locale en", () => createPushCommand(), ["--force-mode", "override", "-l", "en"]],
      ["translate", () => createTranslateCommand(), ["--force-mode", "override"]],
      ["translate --no-push", () => createTranslateCommand(), ["--no-push"]],
    ])("%s refuses with exit 4, names the move, and sends nothing", async (_l, make, args) => {
      http = stubFetch(routes(false));

      expect(await run(make(), args)).toBe(4);

      expect(output.stderr).toContain('its default namespace is "common"');
      expect(output.stderr).toContain(`Move en.json → ${join("common", "en.json")}`);
      expect(sent()).toEqual([]);
      expect(await read("en.json")).toEqual(LEGACY_EN);
    });

    it("push --ns admin sends admin alone: the root file is not in scope", async () => {
      http = stubFetch(routes(false));

      expect(await run(createPushCommand(), ["--force-mode", "override", "--ns", "admin"])).toBe(0);

      expect(http.jsonBodyFor(PATHS.commit)).toMatchObject({
        namespaces: { admin: { en: ADMIN_EN } },
      });
      expect(Object.keys(http.jsonBodyFor(PATHS.commit).namespaces as object)).toEqual(["admin"]);
      expect(http.paths()).not.toContain(PATHS.namespaces);
    });

    it.each([
      ["pull", []],
      ["pull --empty-dir", ["--empty-dir"]],
      ["pull --ns common --empty-dir", ["--ns", "common", "--empty-dir"]],
    ])("%s writes common/en.json, keeps en.json with its edits, and says so", async (_l, args) => {
      http = stubFetch(routes(false));

      expect(await run(createPullCommand(), args)).toBe(0);

      expect(await read("common/en.json")).toEqual({ hello: "Hello (remote)" });
      expect(await read("en.json")).toEqual(LEGACY_EN);
      expect(output.stderr).toContain(`Move en.json → ${join("common", "en.json")}`);
      expect(sent()).toEqual([]);
    });
  });

  describe("project with `common` and a literal `default`", () => {
    beforeEach(async () => {
      // 0.7 kept the literal `default` in its own directory.
      await write("default/en.json", LEGACY_DEFAULT_EN);
    });

    it.each([
      ["push", () => createPushCommand(), ["--force-mode", "override"]],
      ["translate --no-push", () => createTranslateCommand(), ["--no-push"]],
    ])("%s refuses the two files of one catalog, and sends nothing", async (_l, make, args) => {
      http = stubFetch(routes(true));

      expect(await run(make(), args)).toBe(4);

      expect(output.stderr).toContain(join(locales, "default", "en.json"));
      expect(output.stderr).toContain(join(locales, "en.json"));
      expect(sent()).toEqual([]);
    });

    it("pull refuses to write en.json beside default/en.json, and leaves both", async () => {
      http = stubFetch(routes(true));

      expect(await run(createPullCommand(), ["--empty-dir"])).toBe(4);

      expect(output.stderr).toContain(
        `${join(locales, "default", "en.json")} and ${join(locales, "en.json")}`,
      );
      expect(await read("en.json")).toEqual(LEGACY_EN);
      expect(await read("default/en.json")).toEqual(LEGACY_DEFAULT_EN);
      await expect(fs.access(join(locales, "common"))).rejects.toMatchObject({ code: "ENOENT" });
    });
  });
});
