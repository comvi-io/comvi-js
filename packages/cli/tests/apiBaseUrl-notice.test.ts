import { promises as fs } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigLoader, resetApiOriginNotice } from "../src/core/ConfigLoader";
import { captureConsole, makeTempDir, removeTempDirs, type ConsoleCapture } from "./helpers";

/**
 * Who chooses where an API key goes. A key from the environment (`COMVI_API_KEY`) is the
 * developer's: it goes to a non-default origin only when that origin is the developer's too
 * (`COMVI_API_BASE_URL`); an `apiBaseUrl` from `.comvirc.json` (a committed file anyone with
 * write access to the repository can change) cannot send it elsewhere: a configuration error
 * naming the fix. The default origin and this machine (`localhost`, `127.0.0.1`, `[::1]`) are
 * unchanged. A key written in the file itself goes where the file says (named on stderr once).
 * `http:` to another machine and a URL with credentials are refused. Every pair of sources,
 * `.env` included: `key-destination.test.ts`.
 */
describe("apiBaseUrl from .comvirc.json and the key's source", () => {
  let output: ConsoleCapture;
  let dir: string;
  const load = async (file: object) => {
    const path = join(dir, ".comvirc.json");
    await fs.writeFile(path, JSON.stringify(file), "utf-8");
    return ConfigLoader.load(path);
  };
  beforeEach(async () => {
    dir = await makeTempDir("comvi-api-origin");
    output = captureConsole();
    resetApiOriginNotice();
    vi.stubEnv("COMVI_API_KEY", "k");
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
  });
  afterEach(removeTempDirs);

  it("key from the environment + another origin from the file: a configuration error naming the fix", async () => {
    await expect(load({ apiBaseUrl: "https://tms.example.com/api" })).rejects.toMatchObject({
      code: "CONFIG_INVALID",
      message: expect.stringContaining("COMVI_API_BASE_URL"),
    });
  });

  it("key from the environment + the default origin from the file: allowed, nothing printed", async () => {
    await expect(load({ apiBaseUrl: "https://api.comvi.io/" })).resolves.toBeDefined();
    expect(output.error).toEqual([]);
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:8080", "https://[::1]"])(
    "key from the environment + %s (this machine) from the file: allowed, as before",
    async (apiBaseUrl) => {
      await expect(load({ apiBaseUrl })).resolves.toMatchObject({ apiBaseUrl });
    },
  );

  it("key and origin both from the environment: allowed, nothing printed", async () => {
    vi.stubEnv("COMVI_API_BASE_URL", "https://env.example.com");
    await expect(load({ apiBaseUrl: "https://tms.example.com" })).resolves.toMatchObject({
      apiBaseUrl: "https://env.example.com",
    });
    expect(output.error).toEqual([]);
  });

  it("the file's origin confirmed by the environment (the same URL): allowed", async () => {
    vi.stubEnv("COMVI_API_BASE_URL", "https://tms.example.com");
    await expect(load({ apiBaseUrl: "https://tms.example.com" })).resolves.toBeDefined();
  });

  it("key and another origin both from the file: allowed, the origin named once per run", async () => {
    vi.stubEnv("COMVI_API_KEY", undefined);
    await load({ apiKey: "file-key", apiBaseUrl: "https://tms.example.com/api" });
    await load({ apiKey: "file-key", apiBaseUrl: "https://tms.example.com/api" });
    expect(output.error).toEqual([
      "ℹ  The API key is sent to https://tms.example.com (apiBaseUrl in .comvirc.json)",
    ]);
  });

  // The key and the URL from the same file, so the destination is confirmed and only the URL
  // rule can refuse it.
  it.each(["http://tms.example.com", "https://u:p@tms.example.com"])(
    "%s is refused by the URL rule before any request",
    async (url) => {
      vi.stubEnv("COMVI_API_KEY", undefined);
      await expect(load({ apiKey: "file-key", apiBaseUrl: url })).rejects.toThrow(
        '"apiBaseUrl" must be an https URL (http only for localhost), without user:password',
      );
    },
  );
});
