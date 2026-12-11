/**
 * Item 8 (COM-219): what an app can import from the PACKED `@comvi/nuxt`. Its public entries
 * are the module (`.`) and the runtime options entry (`./i18n`), nothing else: every file
 * under `dist/` is unreachable by any other spelling (`runtime/*`, `runtime/_vendor/*`,
 * `runtime/utils/*`, `runtime/i18n.js`, `dist/*`), and Nuxt still finds every runtime file the
 * module registers, because it registers them by absolute path. Both lists are walked, not
 * named: every packed file, and every path the module's setup hands to Nuxt (whatever
 * expression produced it — the setup runs with a recording `@nuxt/kit`).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const BASE = "/registered/";
const calls: unknown[] = [];
const record =
  (name: string) =>
  (...args: unknown[]) => {
    calls.push([name, args]);
    return name === "addTemplate" ? { dst: "/build/x" } : undefined;
  };
vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (p: string) => BASE + p }),
  findPath: async () => null,
  addPlugin: record("addPlugin"),
  addTemplate: record("addTemplate"),
  addImports: record("addImports"),
  addComponent: record("addComponent"),
  addServerImports: record("addServerImports"),
  addServerPlugin: record("addServerPlugin"),
  addRouteMiddleware: record("addRouteMiddleware"),
  extendPages: record("extendPages"),
}));

const pkgDir = join(__dirname, "..");
let app = "";
let pkg = "";

/** Every file under `dir`, relative to it. */
const walk = (dir: string, base = ""): string[] =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(dir, join(base, e.name)) : [join(base, e.name)],
  );

/** Every string anywhere in `value`. */
const strings = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value && typeof value === "object"
      ? Object.values(value).flatMap(strings)
      : [];

/** Node's own ESM resolution of each specifier from the app: the URL, or the error's code. */
const resolveAll = (specifiers: string[]): string[] =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const out = [];
         for (const s of ${JSON.stringify(specifiers)}) {
           try { out.push(import.meta.resolve(s)); } catch (e) { out.push(e.code ?? String(e)); }
         }
         process.stdout.write(JSON.stringify(out));`,
      ],
      { cwd: app, encoding: "utf8" },
    ),
  );

const isFile = (file: string) => {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

beforeAll(() => {
  app = mkdtempSync(join(tmpdir(), "comvi-nuxt-exports-"));
  const packed = join(app, "packed");
  execFileSync("pnpm", ["pack", "--pack-destination", packed], { cwd: pkgDir, stdio: "pipe" });
  const tarball = join(packed, readdirSync(packed)[0]!);
  pkg = join(app, "node_modules/@comvi/nuxt");
  mkdirSync(pkg, { recursive: true });
  execFileSync("tar", ["-xzf", tarball, "-C", pkg, "--strip-components=1"]);
}, 60_000);

afterAll(() => {
  if (app) rmSync(app, { recursive: true, force: true });
});

describe("@comvi/nuxt exports, from the packed tarball", () => {
  it("publishes the module and ./i18n only, each with its declarations in the tarball", () => {
    const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
    expect(Object.keys(manifest.exports)).toEqual([".", "./i18n"]);
    for (const entry of Object.values(manifest.exports) as Record<string, string>[]) {
      expect(isFile(join(pkg, entry.import!)), entry.import).toBe(true);
      expect(isFile(join(pkg, entry.types!)), entry.types).toBe(true);
    }
    const [root, i18n] = resolveAll(["@comvi/nuxt", "@comvi/nuxt/i18n"]);
    expect(root).toMatch(/\/dist\/module\.mjs$/);
    expect(i18n).toMatch(/\/dist\/runtime\/i18n\.js$/);
  });

  it("refuses every other spelling of every packed file: not exported", () => {
    const files = walk(join(pkg, "dist"));
    const runtime = files.filter((f) => f.startsWith("runtime/")).map((f) => f.slice(8));
    // The withdrawn families are all there to be refused.
    for (const dir of ["_vendor/", "utils/", "composables/", "components/", "server/"])
      expect(
        runtime.some((f) => f.startsWith(dir)),
        dir,
      ).toBe(true);
    expect(runtime).toContain("i18n.js");
    const specifiers = [
      ...runtime.flatMap((f) => [
        `@comvi/nuxt/runtime/${f}`,
        `@comvi/nuxt/runtime/${f.replace(/\.(d\.ts|js)$/, "")}`,
      ]),
      ...files.map((f) => `@comvi/nuxt/dist/${f}`),
    ];
    const resolved = resolveAll(specifiers);
    expect(specifiers.filter((_, i) => resolved[i] !== "ERR_PACKAGE_PATH_NOT_EXPORTED")).toEqual(
      [],
    );
  });

  it("every runtime file the module registers with Nuxt is a regular file in the tarball", async () => {
    const definition = (await import("../src/module")).default as unknown as {
      setup: (options: object, nuxt: object) => Promise<void>;
    };
    const nuxt = {
      hook: record("hook"),
      options: {
        runtimeConfig: { public: {} },
        srcDir: join(app, "absent"),
        rootDir: join(app, "absent"),
        build: { transpile: [] as string[] },
        vite: {},
      },
    };
    await definition.setup({ locales: ["en"], defaultLocale: "en", timeZone: "UTC" }, nuxt);
    const registered = [...new Set(strings([calls, nuxt.options.build.transpile]))]
      .filter((s) => s.startsWith(BASE + "./runtime/"))
      .map((s) => s.slice(BASE.length + 2));
    // plugin, middleware, 6 composable modules, 2 components, the Nitro utility and plugin.
    expect(registered.length).toBeGreaterThanOrEqual(12);
    expect(registered.filter((r) => !isFile(join(pkg, "dist", `${r}.js`)))).toEqual([]);
    // The directory Nuxt transpiles is there too.
    expect(nuxt.options.build.transpile).toContain(BASE + "./runtime");
    expect(statSync(join(pkg, "dist/runtime")).isDirectory()).toBe(true);
  });
});

describe("the module entry's value exports (fix round S2)", () => {
  it("are exactly the documented ones: the module (default)", async () => {
    const mod = await import("../src/module");
    expect(Object.keys(mod).sort()).toEqual(["default"]);
  });

  it("the packed dist/module.mjs exports the module only", () => {
    const text = readFileSync(join(pkgDir, "dist/module.mjs"), "utf8");
    const exported = [...text.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap((m) =>
      m[1]!.split(",").map((s) =>
        s
          .trim()
          .split(/\s+as\s+/)
          .pop()!,
      ),
    );
    expect(exported.filter(Boolean).sort()).toEqual(["default"]);
  });
});
