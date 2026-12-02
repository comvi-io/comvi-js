import { promises as fs } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitCommand } from "../src/commands/init";
import { ConfigLoader, resetApiOriginNotice } from "../src/core/ConfigLoader";
import { PlatformSource } from "@comvi/typegen";
import {
  captureConsole,
  ExitSignal,
  makeTempDir,
  removeTempDirs,
  stubProcessExit,
  type ConsoleCapture,
} from "./helpers";

/**
 * A refused API base URL is never printed: the message names the option and the form it must
 * have. `alice:sample-password@tms.example` parses as an opaque `alice:` URL, so stripping the
 * parser's user and password fields would print the password.
 */
const SECRET = "alice:sample-password@tms.example";
const RULE = "must be an https URL (http only for localhost), without user:password";

describe("a refused API base URL is never printed", () => {
  let dir: string;
  let output: ConsoleCapture;
  beforeEach(async () => {
    dir = await makeTempDir("comvi-url-echo");
    output = captureConsole();
    resetApiOriginNotice();
    vi.stubEnv("COMVI_API_KEY", undefined);
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
  });
  afterEach(removeTempDirs);

  it.each([SECRET, "https://u:sample-password@tms.example", "http://tms.example/sample-password"])(
    "config file %s",
    async (url) => {
      const path = join(dir, ".comvirc.json");
      await fs.writeFile(path, JSON.stringify({ apiKey: "k", apiBaseUrl: url }), "utf-8");
      const error = (await ConfigLoader.load(path).catch((e: Error) => e)) as Error;
      expect(error.message).toContain(`"apiBaseUrl" ${RULE}`);
      expect(error.message).not.toContain("sample-password");
      expect(error.message).not.toContain("tms.example");
    },
  );

  it("COMVI_API_BASE_URL", async () => {
    vi.stubEnv("COMVI_API_KEY", "k");
    vi.stubEnv("COMVI_API_BASE_URL", SECRET);
    const path = join(dir, ".comvirc.json");
    await fs.writeFile(path, "{}", "utf-8");
    const error = (await ConfigLoader.load(path).catch((e: Error) => e)) as Error;
    expect(error.message).toContain("(from COMVI_API_BASE_URL)");
    expect(error.message).not.toContain("sample-password");
  });

  it("comvi init --api-url", async () => {
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    stubProcessExit();
    await expect(
      createInitCommand().parseAsync(["--api-url", SECRET], { from: "user" }),
    ).rejects.toBeInstanceOf(ExitSignal);
    expect(output.stderr).toContain(RULE);
    expect(output.stderr).not.toContain("sample-password");
  });

  it("the typegen platform source", () => {
    let message = "";
    try {
      new PlatformSource({ apiKey: "k", apiBaseUrl: SECRET });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(`apiBaseUrl ${RULE}`);
    expect(message).not.toContain("sample-password");
  });
});
