import { promises as fs } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigLoader, resetApiOriginNotice } from "../src/core/ConfigLoader";
import { captureConsole, makeTempDir, removeTempDirs, type ConsoleCapture } from "./helpers";

/**
 * Release security review M1: an `apiBaseUrl` from the config FILE (a committed file anyone
 * with write access to the repository can change) that is not the default origin is named on
 * stderr once per run: the developer sees where the key goes. `http:` to another machine and
 * a URL with credentials are refused.
 */
describe("apiBaseUrl from .comvirc.json", () => {
  let output: ConsoleCapture;
  let dir: string;
  const load = async (apiBaseUrl: string) => {
    const file = join(dir, ".comvirc.json");
    await fs.writeFile(file, JSON.stringify({ apiBaseUrl }), "utf-8");
    return ConfigLoader.load(file);
  };
  beforeEach(async () => {
    dir = await makeTempDir("comvi-api-origin");
    output = captureConsole();
    resetApiOriginNotice();
    vi.stubEnv("COMVI_API_KEY", "k");
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
  });
  afterEach(removeTempDirs);

  it("another origin is named once per run, on stderr", async () => {
    await load("https://tms.example.com/api");
    await load("https://tms.example.com/api");
    expect(output.error).toEqual([
      "ℹ  The API key is sent to https://tms.example.com (apiBaseUrl in .comvirc.json)",
    ]);
    expect(output.log).toEqual([]);
  });

  it("the default origin, or one from COMVI_API_BASE_URL, prints nothing", async () => {
    await load("https://api.comvi.io/");
    vi.stubEnv("COMVI_API_BASE_URL", "https://env.example.com");
    await load("https://tms.example.com");
    expect(output.error).toEqual([]);
  });

  it.each(["http://tms.example.com", "https://u:p@tms.example.com"])(
    "%s is refused before any request",
    async (url) => {
      await expect(load(url)).rejects.toThrow(/apiBaseUrl/);
    },
  );
});
