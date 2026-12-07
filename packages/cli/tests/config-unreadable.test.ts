import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { Command } from "commander";
import { createCheckCommand } from "../src/commands/check";
import { createPullCommand } from "../src/commands/pull";
import { createPushCommand } from "../src/commands/push";
import { createTranslateCommand } from "../src/commands/translate";
import { createTypegenCommand } from "../src/commands/generate-types";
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
 * A `.comvirc.json` that cannot be read (here a directory: EISDIR; EACCES is the same path) is
 * an invalid configuration in every command: exit 4, naming the file, and no request is made.
 */
describe("an unreadable .comvirc.json", () => {
  let configPath: string;
  let output: ConsoleCapture;
  let exits: ProcessExitCapture;

  beforeEach(async () => {
    vi.stubEnv("COMVI_API_KEY", "");
    vi.stubEnv("COMVI_API_BASE_URL", "");
    const dir = await makeTempDir("comvi-config-unreadable");
    configPath = join(dir, ".comvirc.json");
    await fs.mkdir(configPath);
    output = captureConsole();
    exits = stubProcessExit();
  });

  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  it.each([
    ["check", createCheckCommand, []],
    ["pull", createPullCommand, []],
    ["push", createPushCommand, []],
    ["translate", createTranslateCommand, []],
    ["typegen", createTypegenCommand, []],
    ["typegen --from", createTypegenCommand, ["--from", "locales"]],
  ] as [string, () => Command, string[]][])(
    "comvi %s exits 4 and names the file",
    async (_name, create, extra) => {
      const http = stubFetch({});

      try {
        await create().parseAsync(["-c", configPath, ...extra], { from: "user" });
      } catch (error) {
        if (!(error instanceof ExitSignal)) throw error;
      }

      expect(exits.codes[0], output.stdout + output.stderr).toBe(4);
      expect(output.stderr).toContain(`Invalid configuration in ${configPath}`);
      expect(output.stderr).toContain("EISDIR");
      expect(http.requests).toEqual([]);
    },
  );
});
