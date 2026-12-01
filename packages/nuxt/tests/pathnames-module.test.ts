/**
 * `comvi.pathnames` in the module (lot B-Nuxt item 1, 2, 8): the EFFECTIVE options validated
 * with the Nuxt grammar and the unprefixed table, `never` + `pathnames` still `later` (C1),
 * the runtime template, the case transport through `pages:routerOptions` (probe #3), and an
 * app without a map keeping lot A's generator.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";

const templates = new Map<string, () => string | Promise<string>>();
const updateTemplates = vi.fn();
let extendPagesHandler: ((pages: NuxtPage[]) => void) | undefined;

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (path: string) => `/resolved/${path}` }),
  findPath: vi.fn(async () => undefined),
  addPlugin: vi.fn(),
  addTemplate: (t: { filename: string; getContents: () => string | Promise<string> }) => {
    templates.set(t.filename, t.getContents);
    return { dst: `/build/${t.filename}` };
  },
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: (handler: (pages: NuxtPage[]) => void) => {
    extendPagesHandler = handler;
  },
  updateTemplates: (...args: unknown[]) => updateTemplates(...args),
}));

/** Temporary files the tests import live under the package (Vite serves files there only). */
const HERE = dirname(fileURLToPath(import.meta.url));
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function nuxtStub(buildDir = "/absent-build") {
  const hooks = new Map<string, (...args: unknown[]) => unknown>();
  return {
    hooks,
    nuxt: {
      hook: (name: string, fn: (...args: unknown[]) => unknown) => hooks.set(name, fn),
      options: {
        runtimeConfig: { public: {} },
        srcDir: "/absent-src",
        rootDir: "/absent-root",
        buildDir,
        build: { transpile: [] },
        vite: { optimizeDeps: { include: [] } },
      },
    } as never,
  };
}

async function setup(options: Record<string, unknown>, nuxt = nuxtStub().nuxt) {
  vi.resetModules();
  const definition = (await import("../src/module")).default as unknown as {
    setup(o: unknown, n: unknown): Promise<void>;
  };
  return definition.setup(
    { timeZone: "UTC", locales: ["en", "de"], defaultLocale: "en", ...options },
    nuxt,
  );
}

/** The generated `#build/comvi.pathnames` module, evaluated. */
async function runtimeTemplate() {
  const dir = mkdtempSync(join(HERE, ".tmp-pathnames-"));
  dirs.push(dir);
  const file = join(dir, "comvi.pathnames.mjs");
  writeFileSync(file, await templates.get("comvi.pathnames.mjs")!());
  return import(/* @vite-ignore */ file);
}

beforeEach(() => {
  templates.clear();
  updateTemplates.mockReset();
  extendPagesHandler = undefined;
});

describe("build-time validation of comvi.pathnames", () => {
  it("validates with the Nuxt grammar: [[name]] is accepted, [[...name]] is not", async () => {
    await expect(
      setup({ pathnames: { "/p/[[tab]]": { de: "/q/[[tab]]" } } }),
    ).resolves.toBeUndefined();
    await expect(setup({ pathnames: { "/p/[[...rest]]": {} } })).rejects.toThrow(
      '[@comvi/nuxt] `pathnames["/p/[[...rest]]"]` has a segment outside the grammar ("[[...rest]]")',
    );
  });

  it("the design note's rules: shape, and a key's characters", async () => {
    await expect(setup({ pathnames: { "/items/[s]": { de: "/[s]" } } })).rejects.toThrow(
      "must keep the shape of its key",
    );
    await expect(setup({ pathnames: { "/über": { de: "/ueber" } } })).rejects.toThrow(
      "may use only A–Z, a–z, 0–9",
    );
  });

  it.each([
    ["unsafe_char", { pathnames: { "/a": { de: "/b c" } } }],
    ["segment", { pathnames: { "/a/[__proto__]": {} } }],
    ["locale_chars", { locales: ["en", "de!"] }],
    ["locale_case", { locales: ["en", "de", "DE"] }],
  ])("the shared checks of round 2 fail the build: %s", async (code, options) => {
    const error = await setup(options).then(
      () => undefined,
      (e: Error & { code?: string }) => e,
    );
    expect(error?.code).toBe(code);
    expect(error?.message).toMatch(/^\[@comvi\/nuxt\] /);
  });

  it('pathnames with localePrefix: "never" is `later` (C1), after the grammar', async () => {
    await expect(
      setup({ localePrefix: "never", pathnames: { "/a/[x]": { de: "/b/[y]" } } }),
    ).rejects.toThrow("must keep the shape of its key");
    await expect(
      setup({ localePrefix: "never", pathnames: { "/a": { de: "/b" } } }),
    ).rejects.toThrow("is not available yet");
  });
});

describe("the runtime template", () => {
  it("waits for the pages (Nuxt 3.7 runs extendPages inside its own routes template)", async () => {
    await setup({ pathnames: { "/a": { de: "/b" } } });
    let done = false;
    const contents = Promise.resolve(templates.get("comvi.pathnames.mjs")!()).then((c) => {
      done = true;
      return c;
    });
    await new Promise((r) => setImmediate(r));
    expect(done).toBe(false);
    extendPagesHandler!([{ name: "a", path: "/a" }]);
    expect(await contents).toContain('"/a":{"de":"/b"}');
    expect(updateTemplates).not.toHaveBeenCalled();
    // A later pass with other tables (a page added in development) regenerates it.
    extendPagesHandler!([
      { name: "a", path: "/a" },
      { name: "c", path: "/c" },
    ]);
    expect(updateTemplates).toHaveBeenCalledTimes(1);
    expect(updateTemplates.mock.calls[0]![0].filter({ filename: "comvi.pathnames.mjs" })).toBe(
      true,
    );
    // The same tables again: nothing to regenerate.
    await templates.get("comvi.pathnames.mjs")!();
    extendPagesHandler!([
      { name: "a", path: "/a" },
      { name: "c", path: "/c" },
    ]);
    expect(updateTemplates).toHaveBeenCalledTimes(1);
  });

  it("never without a map: written at once (no extendPages)", async () => {
    await setup({ localePrefix: "never" });
    expect(await templates.get("comvi.pathnames.mjs")!()).toContain("export const names = {}");
  });

  it("without a map: no map, the clone name tables of lot A's generator", async () => {
    await setup({});
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about", children: [{ name: "about-team", path: "team" }] },
    ];
    extendPagesHandler!(pages);
    // Lot A's generator, unchanged: relative child paths, sources kept under as-needed.
    expect(pages.map((p) => [p.name, p.path, p.children?.map((c) => c.path)])).toEqual([
      ["index", "/", undefined],
      ["about", "/about", ["team"]],
      ["index___de", "/de", undefined],
      ["about___de", "/de/about", ["team"]],
    ]);
    const t = await runtimeTemplate();
    expect(t.pathnames).toBeUndefined();
    expect(t.unprefixed).toEqual(["en"]);
    expect(t.routes).toEqual({
      index: { de: "index___de" },
      about: { de: "about___de" },
      "about-team": { de: "about-team___de" },
    });
    expect(t.names["about-team___de"]).toEqual(["about-team", "", "de"]);
  });

  it("with a map: the effective map (the pages the module lists included) and the tables", async () => {
    await setup({ pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } } });
    extendPagesHandler!([
      { name: "index", path: "/" },
      { name: "blog-slug", path: "/blog/:slug()" },
      { name: "blog-new", path: "/blog/new" },
    ]);
    const t = await runtimeTemplate();
    expect(t.pathnames).toEqual({ "/blog/[slug]": { de: "/artikel/[slug]" }, "/blog/new": {} });
    expect(t.names["blog-slug___de"]).toEqual(["blog-slug", "/blog/[slug]", "de"]);
    expect(t.routes["blog-new"]).toEqual({ en: "blog-new", de: "blog-new___de" });
  });

  it("always: no unprefixed table", async () => {
    await setup({ localePrefix: "always", pathnames: { "/a": { de: "/b" } } });
    extendPagesHandler!([{ name: "a", path: "/a" }]);
    expect((await runtimeTemplate()).unprefixed).toEqual([]);
  });
});

describe("case-sensitive map records on Nuxt ≥ 3.10 (pages:routerOptions, probe #3)", () => {
  it("is not registered without a map", async () => {
    const { nuxt, hooks } = nuxtStub();
    await setup({}, nuxt);
    expect(hooks.has("pages:routerOptions")).toBe(false);
  });

  it("marks the map's records sensitive, after a routes option an earlier file defines", async () => {
    const buildDir = mkdtempSync(join(HERE, ".tmp-build-"));
    dirs.push(buildDir);
    const earlier = join(buildDir, "app-router.options.mjs");
    writeFileSync(
      earlier,
      "export default { routes: (routes) => routes.filter((r) => r.name !== 'drop') };\n",
    );
    const { nuxt, hooks } = nuxtStub(buildDir);
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    const ctx = { files: [{ path: earlier }] };
    hooks.get("pages:routerOptions")!(ctx);
    expect(ctx.files).toHaveLength(2);
    expect(ctx.files[1]).toMatchObject({ optional: true });
    const options = (await import(/* @vite-ignore */ ctx.files[1]!.path)).default;
    const routes = options.routes([
      { name: "a", path: "/a", meta: { comvi: { src: "/a", locale: "en", key: "/a" } } },
      { name: "drop", path: "/drop" },
      {
        name: "x",
        path: "/x",
        meta: { comvi: { src: "/x", locale: "en" } },
        children: [{ path: "/de/b", meta: { comvi: { src: "/a", locale: "de", key: "/a" } } }],
      },
    ]);
    expect(
      routes.map((r: { name: string; sensitive?: boolean }) => [r.name, !!r.sensitive]),
    ).toEqual([
      ["a", true],
      ["x", false],
    ]);
    expect(routes[1].children[0].sensitive).toBe(true);
  });
});
