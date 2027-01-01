/**
 * `comvi.pathnames` in the module (lot B-Nuxt item 1, 2, 8): the EFFECTIVE options validated
 * with the Nuxt grammar and the unprefixed table, `never` + `pathnames` still `later` (C1),
 * the runtime template, the case transport through `pages:routerOptions` (probe #3), and an
 * app without a map keeping lot A's generator.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
      hook: (name: string, fn: (...args: unknown[]) => unknown) => {
        // Every function of a hook, in the order registered (as Hookable runs them).
        const earlier = hooks.get(name);
        hooks.set(name, earlier ? (...args) => (earlier(...args), fn(...args)) : fn);
        if (name === "pages:extend" || name === "pages:resolved")
          pagesHook = fn as (pages: NuxtPage[]) => void;
      },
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

/** The generated `#build/comvi.pathnames-data` module, evaluated. */
async function runtimeData() {
  const dir = mkdtempSync(join(HERE, ".tmp-pathnames-"));
  dirs.push(dir);
  const file = join(dir, "comvi.pathnames-data.mjs");
  writeFileSync(file, await templates.get("comvi.pathnames-data.mjs")!());
  return import(/* @vite-ignore */ file);
}

/** The pages hook the module registered with a map (`pages:extend` by default). */
let pagesHook: ((pages: NuxtPage[]) => void) | undefined;

beforeEach(() => {
  templates.clear();
  pagesHook = undefined;
  updateTemplates.mockReset();
  extendPagesHandler = undefined;
});

describe("what the module adds to a static site (`static-site.ts`)", () => {
  const hooksOf = async (nuxtOptions: object, options = {}) => {
    const { nuxt, hooks } = nuxtStub();
    Object.assign((nuxt as { options: object }).options, nuxtOptions);
    await setup(options, nuxt);
    hooks.get("modules:done")!();
    return hooks;
  };

  it("a build → reads Nitro's prerender; a dev server, `ssr: false` → nothing", async () => {
    expect((await hooksOf({})).has("nitro:init")).toBe(true);
    expect((await hooksOf({ dev: true })).has("nitro:init")).toBe(false);
    expect((await hooksOf({ ssr: false })).has("nitro:init")).toBe(false);
  });

  it("`ssr: false` → a Nitro plugin with the script; not in hash mode, with detection off or with `domains`", async () => {
    const plugin = async (nuxtOptions: object, options = {}) => {
      templates.clear();
      await hooksOf({ ssr: false, ...nuxtOptions }, options);
      return templates.get("comvi/first-visit.mjs")?.();
    };

    const code = (await plugin({}))!;
    const html = { bodyAppend: ["<script>config</script>"] };
    const source = code.replace("export default", "return");
    new Function(source)()({ hooks: { hook: (_: string, fn: (h: object) => void) => fn(html) } });
    expect(html.bodyAppend).toHaveLength(2);
    expect(html.bodyAppend[1]).toMatch(/^<script>.*history\.replaceState.*<\/script>$/s);
    expect(code).toContain("; Secure");
    // over plain HTTP a dev server's cookie is not `Secure`
    expect(await plugin({ dev: true })).not.toContain("; Secure");
    expect(await plugin({ router: { options: { hashMode: true } } })).toBeUndefined();
    expect(await plugin({}, { localeDetection: false })).toBeUndefined();
    expect(
      await plugin(
        {},
        { domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }] },
      ),
    ).toBeUndefined();
  });

  it("`ssr: false` with `pathnames` → the script knows the pages a locale does not have", async () => {
    const hooks = await hooksOf({ ssr: false }, { pathnames: { "/about": { de: false } } });
    const code = templates.get("comvi/first-visit.mjs")!();
    hooks.get("pages:extend")!([
      { name: "about", path: "/about", file: "/app/pages/about.vue" },
    ] as NuxtPage[]);

    expect(await code).toContain(JSON.stringify('[["about"],0,["de"]]').slice(1, -1));
  });

  it("a server build → none of Nitro's hooks", async () => {
    const hook = vi.fn();
    const init = (await hooksOf({})).get("nitro:init")!;
    init({ options: { static: false }, hooks: { hook } });
    expect(hook).not.toHaveBeenCalled();
    init({ options: { static: true, output: { publicDir: "/x" } }, hooks: { hook } });
    expect(hook.mock.calls.map(([name]) => name)).toEqual([
      "prerender:routes",
      "prerender:route",
      "prerender:generate",
      "prerender:done",
    ]);
  });
});

describe("build-time validation of comvi.pathnames", () => {
  it("validates with the Nuxt grammar: [[name]] is accepted, [[...name]] is not", async () => {
    await expect(
      setup({ pathnames: { "/p/[[tab]]": { de: "/q/[[tab]]" } } }),
    ).resolves.toBeUndefined();
    await expect(setup({ pathnames: { "/p/[[...rest]]": {} } })).rejects.toThrow(
      '[@comvi/nuxt] `comvi.pathnames["/p/[[...rest]]"]` has a segment outside the grammar ("[[...rest]]")',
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

  it("the reserved first segment in any case (core round 3): a loop is a build error", async () => {
    await expect(
      setup({ pathnames: { "/a": { en: "/EN/b" }, "/b": { en: "/EN/a" } } }),
    ).rejects.toThrow(expect.objectContaining({ code: "locale_segment" }));
  });

  it('pathnames with localePrefix: "never" (C1): validated with the grammar, then built', async () => {
    await expect(
      setup({ localePrefix: "never", pathnames: { "/a/[x]": { de: "/b/[y]" } } }),
    ).rejects.toThrow("must keep the shape of its key");
    await expect(
      setup({ localePrefix: "never", pathnames: { "/a": { de: "/b" } } }),
    ).resolves.toBeUndefined();
    expect(pagesHook).toBeTypeOf("function");
  });
});

describe("5.3 in the module (lot C1): `false` validated with the core's table U", () => {
  const codeOf = (options: Record<string, unknown>) =>
    setup(options).then(
      () => undefined,
      (e: Error & { code?: string }) => e.code ?? e.message,
    );

  it("the default locale switched off under as-needed is a page, not an error (U is empty there)", async () => {
    expect(await codeOf({ pathnames: { "/about": { en: false } } })).toBeUndefined();
    expect(
      await codeOf({ localePrefix: "always", pathnames: { "/admin": false } }),
    ).toBeUndefined();
  });

  it.each([
    ["all_false", { pathnames: { "/about": { en: false, de: false } } }],
    ["false_param", { pathnames: { "/[x]": false } }],
    ["unprefixed_false", { localePrefix: "never", pathnames: { "/about": { de: false } } }],
    // core review N1: a page outside i18n outranked in one locale only, in a prefixed mode
    ["false_overlap", { pathnames: { "/b/[...x]": false, "/b/b/b": { en: "/b/a" } } }],
  ])("%s fails the build", async (code, options) => {
    expect(await codeOf(options)).toBe(code);
  });

  it("the data template carries the core's U: every locale under never, none otherwise", async () => {
    for (const [mode, u] of [
      ["as-needed", []],
      ["always", []],
      ["never", ["en", "de"]],
    ] as const) {
      await setup({ localePrefix: mode, pathnames: { "/about": { de: "/ueber" } } });
      pagesHook!([{ name: "about", path: "/about", file: "/app/pages/about.vue" }]);
      expect((await runtimeData()).unprefixed).toEqual(u);
    }
  });
});

describe("the runtime templates (fix round D1, A8, B4)", () => {
  const impl = async () => templates.get("comvi.pathnames.mjs")!();

  it("without a map: the prefix-only implementation and no data template", async () => {
    await setup({});
    expect(await impl()).toContain("/runtime/routing/no-map");
    expect(templates.has("comvi.pathnames-data.mjs")).toBe(false);
  });

  it("with a map: the matcher, and the data once the pages are known", async () => {
    await setup({ pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } } });
    expect(await impl()).toContain("/runtime/routing/with-map");
    let done = false;
    const contents = Promise.resolve(templates.get("comvi.pathnames-data.mjs")!()).then((c) => {
      done = true;
      return c;
    });
    await new Promise((r) => setImmediate(r));
    expect(done).toBe(false);
    pagesHook!([
      { name: "index", path: "/" },
      { name: "blog-slug", path: "/blog/:slug()" },
      { name: "blog-new", path: "/blog/new" },
    ]);
    await contents;
    const t = await runtimeData();
    expect(t.pathnames).toEqual({ "/blog/[slug]": { de: "/artikel/[slug]" }, "/blog/new": {} });
    expect(t.names.get("blog-slug___de")).toEqual(["blog-slug", "/blog/[slug]", "de"]);
    // The core's U (lot C1): none under as-needed (lot B wrote the default locale here).
    expect(t.unprefixed).toEqual([]);
  });

  it("a route named like an Object.prototype member survives the table", async () => {
    await setup({ pathnames: { "/purchase": { de: "/kauf" } } });
    pagesHook!([
      { name: "index", path: "/" },
      { name: "constructor", path: "/purchase" },
      { name: "__proto__", path: "/x" },
    ]);
    const t = await runtimeData();
    expect(t.names.get("constructor___de")).toEqual(["constructor", "/purchase", "de"]);
    expect(t.names.get("__proto_____de")).toEqual(["__proto__", "", "de"]);
    expect(t.names.get("__proto__")).toEqual(["__proto__", "", "en"]);
    expect(t.names.get("constructor")).toEqual(["constructor", "/purchase", "en"]);
  });

  it("pages switched off: the data is written at once (no hang)", async () => {
    const { nuxt, hooks } = nuxtStub();
    (nuxt as { options: { pages?: unknown } }).options.pages = false;
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    hooks.get("modules:done")!();
    expect(await templates.get("comvi.pathnames-data.mjs")!()).toContain("export const names");
    const second = nuxtStub();
    (second.nuxt as { options: { pages?: unknown } }).options.pages = { enabled: false };
    await setup({ pathnames: { "/a": { de: "/b" } } }, second.nuxt);
    second.hooks.get("modules:done")!();
    expect(await templates.get("comvi.pathnames-data.mjs")!()).toContain("export const names");
  });

  it("a later pass with another table regenerates the data", async () => {
    await setup({ pathnames: { "/a": { de: "/b" } } });
    pagesHook!([{ name: "a", path: "/a" }]);
    await templates.get("comvi.pathnames-data.mjs")!();
    expect(updateTemplates).not.toHaveBeenCalled();
    pagesHook!([
      { name: "a", path: "/a" },
      { name: "c", path: "/c" },
    ]);
    expect(updateTemplates).toHaveBeenCalledTimes(1);
    expect(updateTemplates.mock.calls[0]![0].filter({ filename: "comvi.pathnames-data.mjs" })).toBe(
      true,
    );
  });

  it("always: no unprefixed table", async () => {
    await setup({ localePrefix: "always", pathnames: { "/a": { de: "/b" } } });
    pagesHook!([{ name: "a", path: "/a" }]);
    expect((await runtimeData()).unprefixed).toEqual([]);
  });
});

describe("where the table is built (fix round A7)", () => {
  it.each([
    ["after-resolve", "pages:resolved"],
    [true, "pages:extend"],
    [undefined, "pages:extend"],
  ])("scanPageMeta %s → %s", async (scan, hook) => {
    const { nuxt, hooks } = nuxtStub();
    (nuxt as { options: { experimental?: unknown } }).options.experimental = { scanPageMeta: scan };
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    expect(hooks.has(hook)).toBe(true);
    expect(extendPagesHandler).toBeUndefined();
  });

  it("by capability: Nuxt 3.13 has no pages:resolved even when the option says after-resolve", async () => {
    const { nuxt, hooks } = nuxtStub();
    Object.assign(nuxt, { _version: "3.13.0" });
    (nuxt as { options: { experimental?: unknown } }).options.experimental = {
      scanPageMeta: "after-resolve",
    };
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    expect(hooks.has("pages:extend")).toBe(true);
    expect(hooks.has("pages:resolved")).toBe(false);
  });

  it("a pages:resolved that never ran fails the build at template time, not a hang", async () => {
    const { nuxt, hooks } = nuxtStub();
    (nuxt as { options: { experimental?: unknown } }).options.experimental = {
      scanPageMeta: "after-resolve",
    };
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    await expect(templates.get("comvi.pathnames-data.mjs")!()).rejects.toThrow(
      "`pages:resolved` did not run",
    );
    hooks.get("pages:resolved")!([{ name: "a", path: "/a" }]);
    await expect(templates.get("comvi.pathnames-data.mjs")!()).resolves.toContain("names");
  });

  it("without scanning, a definePageMeta route field is a build error", async () => {
    const dir = mkdtempSync(join(HERE, ".tmp-meta-"));
    dirs.push(dir);
    const file = join(dir, "old.vue");
    writeFileSync(file, "<script setup>\ndefinePageMeta({ name: 'promo___de' })\n</script>\n");
    const { nuxt, hooks } = nuxtStub();
    await setup({ pathnames: { "/a": { de: "/b" } } }, nuxt);
    expect(() =>
      hooks.get("pages:extend")!([
        { name: "a", path: "/a" },
        { name: "old", path: "/old", file },
      ]),
    ).toThrow(expect.objectContaining({ code: "page_meta" }));
  });

  it("experimental.early404 with a map is a build error (fix round C3)", async () => {
    const { nuxt } = nuxtStub();
    (nuxt as { options: { experimental?: unknown } }).options.experimental = { early404: true };
    await expect(setup({ pathnames: { "/a": { de: "/b" } } }, nuxt)).rejects.toThrow(
      expect.objectContaining({ code: "early404" }),
    );
    await expect(setup({}, nuxtStub().nuxt)).resolves.toBeUndefined();
  });
});

describe("case-sensitive map records on Nuxt ≥ 3.10 (pages:routerOptions, probe #3)", () => {
  it("is not registered without a map and without a transit prefix (`always`)", async () => {
    const { nuxt, hooks } = nuxtStub();
    await setup({ localePrefix: "always" }, nuxt);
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
    // (`always`: no transit prefix, so the file only marks; `transit-records.test.ts` has both)
    await setup({ localePrefix: "always", pathnames: { "/a": { de: "/b" } } }, nuxt);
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

describe("the redirects of `routeRules` in the browser", () => {
  const NUXT = "/nuxt/app/middleware/route-rules";
  /** The global middleware after `app:resolve`, as Nuxt fires the hooks. */
  async function middlewareOf(
    routeRules: Record<string, unknown> | undefined,
    options = {},
    nitro = true,
    experimental = {},
  ) {
    const buildDir = mkdtempSync(join(HERE, ".tmp-rules-"));
    dirs.push(buildDir);
    const { nuxt, hooks } = nuxtStub(buildDir);
    Object.assign((nuxt as { options: object }).options, { experimental });
    await setup(options, nuxt);
    const middleware = [
      { name: "validate", path: "/nuxt/validate", global: true },
      { name: "app", path: "/app/middleware/app.global.ts", global: true },
      { name: "comvi", path: "/comvi/i18n.global", global: true },
      { name: "manifest-route-rule", path: NUXT, global: true },
    ];
    hooks.get("modules:done")!();
    const app = nuxt as { options: { routeRules?: object }; _nitro?: object };
    if (nitro) app._nitro = { options: { routeRules } };
    else app.options.routeRules = routeRules;
    hooks.get("ready")!();
    hooks.get("app:resolve")!({ middleware });
    return { middleware, buildDir };
  }

  it("an app with a redirect → Nuxt's middleware also runs right after the module's first one", async () => {
    const { middleware } = await middlewareOf({ "/old": { redirect: { to: "/new" } } });

    expect(middleware.map(({ name }) => name)).toEqual([
      "comvi-start",
      "comvi-route-rules",
      "validate",
      "app",
      "comvi",
      "manifest-route-rule",
    ]);
  });

  it("the added middleware is Nuxt's own, through the module's check", async () => {
    const { buildDir } = await middlewareOf({ "/old": { redirect: "/new" } });

    expect(readFileSync(join(buildDir, "comvi/route-rules.mjs"), "utf8")).toBe(
      `import rules from "${NUXT}";\n` +
        `import { rulesFirst } from "/resolved/./runtime/route-rules";\n` +
        `export default rulesFirst(rules);\n`,
    );
  });

  it("a server builder without Nitro → the rules of the Nuxt config, or none", async () => {
    const names = async (rules: Record<string, unknown> | undefined) =>
      (await middlewareOf(rules, {}, false)).middleware.map(({ name }) => name);

    expect(await names({ "/old": { redirect: "/new" } })).toContain("comvi-route-rules");
    expect(await names(undefined)).not.toContain("comvi-route-rules");
  });

  it("`experimental.inlineRouteRules`, whose rules Nuxt reads from the pages later → the same", async () => {
    const { middleware } = await middlewareOf({}, {}, true, { inlineRouteRules: true });

    expect(middleware.map(({ name }) => name)).toContain("comvi-route-rules");
  });

  it("Nuxt's record for a redirect is marked, a page of the app is not", async () => {
    const { nuxt, hooks } = nuxtStub();
    await setup({}, nuxt);
    hooks.get("modules:done")!();
    const file = "/nuxt/dist/pages/runtime/component-stub.js";
    const pages = [
      { path: "/old", file, _sync: true },
      { path: "/about", file: "/app/about.vue" },
    ];
    hooks.get("pages:extend")!(pages);

    expect(pages).toEqual([
      { path: "/old", file, _sync: true, meta: { comviStub: true } },
      { path: "/about", file: "/app/about.vue" },
    ]);
  });

  it("an app without a redirect → its middleware as before", async () => {
    const { middleware } = await middlewareOf({ "/cached": { swr: 60 } });

    expect(middleware.map(({ name }) => name)).toEqual([
      "comvi-start",
      "validate",
      "app",
      "comvi",
      "manifest-route-rule",
    ]);
  });
});
