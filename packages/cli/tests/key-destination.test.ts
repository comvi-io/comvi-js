import { promises as fs } from "fs";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitCommand } from "../src/commands/init";
import { ConfigLoader, resetApiOriginNotice } from "../src/core/ConfigLoader";
import { loadEnv } from "../src/core/EnvLoader";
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
} from "./helpers";

/**
 * Where an API key may go, for every pair of sources. A `.env` found in the checkout is checkout
 * content, like `.comvirc.json`: anyone who can change the repository can change either. A key
 * from the shell (or a flag) goes to a non-default origin only when that origin comes from the
 * shell (or a flag) too. A checkout file confirms only a key from that same file: `.env` key with
 * `.env` origin, `.comvirc.json` key with `.comvirc.json` origin (named on stderr once). Every
 * other pair is a configuration error naming the fix. The default origin and this machine stay
 * open to any key.
 */
type Source = "shell" | "dotenv" | "file";

const ORIGIN = "https://tms.example.com";

describe("the key's destination, per pair of sources (commands)", () => {
  let dir: string;
  let output: ConsoleCapture;

  beforeEach(async () => {
    dir = await makeTempDir("comvi-key-destination");
    await fs.writeFile(join(dir, "package.json"), "{}", "utf-8");
    output = captureConsole();
    resetApiOriginNotice();
    vi.stubEnv("COMVI_API_KEY", undefined);
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
  });
  afterEach(removeTempDirs);

  const run = async (key: Source, origin: Source, url = ORIGIN) => {
    const file: Record<string, string> = {};
    const dotenv: string[] = [];
    if (key === "shell") vi.stubEnv("COMVI_API_KEY", "shell-key");
    if (key === "dotenv") dotenv.push("COMVI_API_KEY=dotenv-key");
    if (key === "file") file.apiKey = "file-key";
    if (origin === "shell") vi.stubEnv("COMVI_API_BASE_URL", url);
    if (origin === "dotenv") dotenv.push(`COMVI_API_BASE_URL=${url}`);
    if (origin === "file") file.apiBaseUrl = url;
    // As the CLI does before every command: one run, one `.env` read (or none found).
    if (dotenv.length > 0) await fs.writeFile(join(dir, ".env"), dotenv.join("\n"), "utf-8");
    const env = loadEnv({ cwd: dir });
    if (dotenv.length > 0) expect(env).toMatchObject({ added: dotenv.length });
    const path = join(dir, ".comvirc.json");
    await fs.writeFile(path, JSON.stringify(file), "utf-8");
    return ConfigLoader.load(path);
  };

  const allowed: Array<[Source, Source]> = [
    ["shell", "shell"],
    ["dotenv", "shell"],
    ["file", "shell"],
    ["dotenv", "dotenv"],
    ["file", "file"],
  ];
  const refused: Array<[Source, Source]> = [
    ["shell", "dotenv"],
    ["shell", "file"],
    ["dotenv", "file"],
    ["file", "dotenv"],
  ];

  it.each(allowed)("key from %s, origin from %s: allowed", async (key, origin) => {
    await expect(run(key, origin)).resolves.toMatchObject({ apiBaseUrl: ORIGIN });
  });

  it.each(refused)(
    "key from %s, origin from %s: a configuration error naming the fix",
    async (key, origin) => {
      await expect(run(key, origin)).rejects.toMatchObject({
        code: "CONFIG_INVALID",
        message: expect.stringMatching(
          /cannot choose where your key goes: set COMVI_API_BASE_URL in your shell or CI/,
        ),
      });
    },
  );

  it("key and origin from the same .env: the origin is named once per run", async () => {
    await run("dotenv", "dotenv");
    await ConfigLoader.load(join(dir, ".comvirc.json"));
    expect(output.error).toEqual([
      `ℹ  The API key is sent to ${ORIGIN} (COMVI_API_BASE_URL in ${join(dir, ".env")})`,
    ]);
  });

  it("key from the shell, origin from the shell: nothing printed", async () => {
    await run("shell", "shell");
    expect(output.error).toEqual([]);
  });

  it.each<[Source, Source]>([
    ["shell", "dotenv"],
    ["file", "dotenv"],
  ])("key from %s, this machine from .env: allowed (a local server)", async (key, origin) => {
    await expect(run(key, origin, "http://localhost:3000")).resolves.toMatchObject({
      apiBaseUrl: "http://localhost:3000",
    });
  });

  it("the refusal does not print the origin", async () => {
    const error = await run("shell", "dotenv").catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("tms.example.com");
  });

  // Windows: variable names are case-insensitive, so `comvi_api_base_url` in `.env` is the
  // `COMVI_API_BASE_URL` the config loader reads. It is still checkout content.
  it("key from the shell, origin from .env in another case (Windows): refused", async () => {
    const real = process.env;
    const env: Record<string, string | undefined> = {};
    for (const [name, value] of Object.entries(real)) env[name.toUpperCase()] = value;
    const upper = (name: string | symbol) => (typeof name === "string" ? name.toUpperCase() : name);
    process.env = new Proxy(env, {
      get: (target, name) => Reflect.get(target, upper(name)),
      set: (target, name, value) => Reflect.set(target, upper(name), String(value)),
      has: (target, name) => Reflect.has(target, upper(name)),
      deleteProperty: (target, name) => Reflect.deleteProperty(target, upper(name)),
    }) as NodeJS.ProcessEnv;
    try {
      process.env.COMVI_API_KEY = "shell-key";
      delete process.env.COMVI_API_BASE_URL;
      await fs.writeFile(join(dir, ".env"), `comvi_api_base_url=${ORIGIN}`, "utf-8");
      expect(loadEnv({ cwd: dir })).toMatchObject({ added: 1 });
      expect(process.env.COMVI_API_BASE_URL).toBe(ORIGIN);
      const path = join(dir, ".comvirc.json");
      await fs.writeFile(path, "{}", "utf-8");
      await expect(ConfigLoader.load(path)).rejects.toMatchObject({
        code: "CONFIG_INVALID",
        message: expect.stringMatching(/cannot choose where your key goes/),
      });
    } finally {
      process.env = real;
    }
  });

  // A refused URL fails on the URL rule itself, with a destination the key's own source confirms,
  // so the destination guard cannot be what throws.
  it.each(["http://tms.example.com", "https://u:p@tms.example.com"])(
    "%s with a confirmed destination is refused by the URL rule",
    async (url) => {
      await expect(run("shell", "shell", url)).rejects.toMatchObject({
        code: "CONFIG_INVALID",
        message: expect.stringContaining(
          "must be an https URL (http only for localhost), without user:password",
        ),
      });
      await expect(run("file", "file", url)).rejects.toMatchObject({
        message: expect.stringContaining(
          "must be an https URL (http only for localhost), without user:password",
        ),
      });
    },
  );
});

type InitSource = "shell" | "dotenv" | "flag";

describe("the key's destination, per pair of sources (comvi init)", () => {
  let cwd: string;
  let output: ConsoleCapture;
  let http: FetchCapture;

  beforeEach(async () => {
    cwd = await makeTempDir("comvi-init-destination");
    await fs.writeFile(join(cwd, "package.json"), "{}", "utf-8");
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    vi.stubEnv("COMVI_API_KEY", undefined);
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
    output = captureConsole();
    stubProcessExit();
    http = stubFetch({ "/v1/project": { body: { id: 1, name: "Acme" } } });
  });
  afterEach(async () => {
    await removeTempDirs();
    assertNoUnexpectedRequests();
  });

  const init = async (key: InitSource, origin: InitSource) => {
    const args: string[] = [];
    const dotenv: string[] = [];
    if (key === "shell") vi.stubEnv("COMVI_API_KEY", "shell-key");
    if (key === "dotenv") dotenv.push("COMVI_API_KEY=dotenv-key");
    if (key === "flag") args.push("--api-key", "flag-key");
    if (origin === "shell") vi.stubEnv("COMVI_API_BASE_URL", ORIGIN);
    if (origin === "dotenv") dotenv.push(`COMVI_API_BASE_URL=${ORIGIN}`);
    if (origin === "flag") args.push("--api-url", ORIGIN);
    // As the CLI does before every command: one run, one `.env` read (or none found).
    if (dotenv.length > 0) await fs.writeFile(join(cwd, ".env"), dotenv.join("\n"), "utf-8");
    const env = loadEnv({ cwd });
    if (dotenv.length > 0) expect(env).toMatchObject({ added: dotenv.length });
    return createInitCommand().parseAsync(args, { from: "user" });
  };

  it.each<[InitSource, InitSource]>([
    ["shell", "shell"],
    ["shell", "flag"],
    ["flag", "flag"],
    ["flag", "shell"],
    ["dotenv", "shell"],
    ["dotenv", "flag"],
    ["dotenv", "dotenv"],
  ])("key from %s, origin from %s: the key is validated there", async (key, origin) => {
    await init(key, origin);
    expect(new URL(http.urlFor("/v1/project")).origin).toBe(ORIGIN);
  });

  it.each<[InitSource, InitSource]>([
    ["shell", "dotenv"],
    ["flag", "dotenv"],
  ])("key from %s, origin from %s: a configuration error, no request", async (key, origin) => {
    await expect(init(key, origin)).rejects.toBeInstanceOf(ExitSignal);
    expect(http.paths()).toEqual([]);
    expect(output.stderr).toMatch(
      /cannot choose where your key goes: set COMVI_API_BASE_URL in your shell or CI/,
    );
    expect(output.stderr).not.toContain("tms.example.com");
  });
});

describe("a refused apiBaseUrl is never printed", () => {
  beforeEach(() => {
    vi.stubEnv("COMVI_API_KEY", undefined);
    vi.stubEnv("COMVI_API_BASE_URL", undefined);
  });
  afterEach(removeTempDirs);

  it("not a string: the type is named, not the value", async () => {
    const dir = await makeTempDir("comvi-api-url-type");
    const path = join(dir, ".comvirc.json");
    await fs.writeFile(
      path,
      JSON.stringify({ apiKey: "k", apiBaseUrl: ["https://site.test/?token=SECRET"] }),
      "utf-8",
    );
    const error = await ConfigLoader.load(path).catch((e: Error) => e);
    expect(error).toMatchObject({ code: "CONFIG_INVALID" });
    expect((error as Error).message).toContain('"apiBaseUrl" must be a non-empty string');
    expect((error as Error).message).not.toMatch(/SECRET|site\.test/);
  });
});
