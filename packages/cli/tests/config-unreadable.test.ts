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
 * an invalid configuration in every command that reads it: exit 4, naming the file, and no request is made.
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

  // A directory on the way to `-c` without search permission: the file may well exist, so the
  // message says it cannot be read (EACCES), not that it is missing.
  // POSIX permissions: `chmod(000)` does not stop traversal on Windows, and root ignores it.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "-c behind a directory without search permission says it cannot be read, exit 4",
    async () => {
      const locked = join(await makeTempDir("comvi-config-locked"), "locked");
      await fs.mkdir(locked);
      const lockedConfig = join(locked, ".comvirc.json");
      await fs.writeFile(lockedConfig, "{}");
      await fs.chmod(locked, 0o000);
      const http = stubFetch({});

      try {
        await createPullCommand().parseAsync(["-c", lockedConfig], { from: "user" });
      } catch (error) {
        if (!(error instanceof ExitSignal)) throw error;
      } finally {
        await fs.chmod(locked, 0o700);
      }

      expect(exits.codes[0], output.stdout + output.stderr).toBe(4);
      expect(output.stderr).toContain(`Invalid configuration in ${lockedConfig}`);
      expect(output.stderr).toContain("EACCES");
      expect(output.stderr).not.toContain("not found");
      expect(http.requests).toEqual([]);
    },
  );

  // A path that exists but cannot be resolved (a symlink loop: ELOOP) is not a missing file.
  it.skipIf(process.platform === "win32")(
    "-c naming a symlink loop says it cannot be read, exit 4",
    async () => {
      const dir = await makeTempDir("comvi-config-loop");
      const loop = join(dir, "a.json");
      await fs.symlink(join(dir, "b.json"), loop);
      await fs.symlink(loop, join(dir, "b.json"));
      const http = stubFetch({});

      try {
        await createPullCommand().parseAsync(["-c", loop], { from: "user" });
      } catch (error) {
        if (!(error instanceof ExitSignal)) throw error;
      }

      expect(exits.codes[0], output.stdout + output.stderr).toBe(4);
      expect(output.stderr).toContain(`Invalid configuration in ${loop}`);
      expect(output.stderr).toContain("ELOOP");
      expect(output.stderr).not.toContain("not found");
      expect(http.requests).toEqual([]);
    },
  );

  it.each([
    ["a missing file", (dir: string) => join(dir, "nope.json")],
    ["a path through a file (ENOTDIR)", (dir: string) => join(dir, "file", ".comvirc.json")],
  ])("-c naming %s says it is not found, exit 4", async (_label, pathIn) => {
    const dir = await makeTempDir("comvi-config-missing");
    await fs.writeFile(join(dir, "file"), "");
    const missing = pathIn(dir);
    const http = stubFetch({});

    try {
      await createPullCommand().parseAsync(["-c", missing], { from: "user" });
    } catch (error) {
      if (!(error instanceof ExitSignal)) throw error;
    }

    expect(exits.codes[0], output.stdout + output.stderr).toBe(4);
    expect(output.stderr).toContain(`Config file not found: ${missing}`);
    expect(http.requests).toEqual([]);
  });
});
