/**
 * Lot D1-Nuxt in the module (build time): the route table without a map (design note C.1 through
 * `extendPages`), the module keys of 5.4, 5.6 and 5.9 and their build errors, the runtime
 * templates the keys select.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { NuxtPage } from "@nuxt/schema";
import { checkStatic as checkStaticSync, pageRule } from "../src/routes";

const templates = new Map<string, () => string | Promise<string>>();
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
  updateTemplates: vi.fn(),
}));

const HERE = dirname(fileURLToPath(import.meta.url));
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

type Hook = (...args: unknown[]) => unknown;
function nuxtStub(extra: Record<string, unknown> = {}) {
  const hooks = new Map<string, Hook>();
  return {
    hooks,
    nuxt: {
      hook: (name: string, fn: Hook) => void hooks.set(name, fn),
      options: {
        runtimeConfig: { public: {} },
        srcDir: "/absent-src",
        rootDir: "/absent-root",
        buildDir: "/absent-build",
        build: { transpile: [] },
        vite: { optimizeDeps: { include: [] } },
        ...extra,
      },
    } as never,
  };
}

async function setup(options: Record<string, unknown>, stub = nuxtStub()) {
  vi.resetModules();
  const definition = (await import("../src/module")).default as unknown as {
    setup(o: unknown, n: unknown): Promise<void>;
  };
  await definition.setup(
    { timeZone: "UTC", locales: ["en", "de"], defaultLocale: "en", ...options },
    stub.nuxt,
  );
  return stub;
}

/** A generated template, evaluated. */
export async function template(name: string) {
  const dir = mkdtempSync(join(HERE, ".tmp-d1-"));
  dirs.push(dir);
  const file = join(dir, name);
  writeFileSync(file, await templates.get(name)!());
  return import(/* @vite-ignore */ file);
}

const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
];
const table = (pages: NuxtPage[]) => pages.map((p) => [p.name, p.path]);

beforeEach(() => {
  templates.clear();
  extendPagesHandler = undefined;
});

describe("the D1 options go straight to the core's check (core request R1)", () => {
  it.each([
    [
      "invalid_value",
      { localePrefix: "x" },
      '`comvi.localePrefix` must be one of "always", "as-needed", "never", "prefix-and-default".',
    ],
    [
      "invalid_value",
      { trustForwardedHost: "yes" },
      "`comvi.trustForwardedHost` must be one of true, false.",
    ],
    ["invalid_type", { domains: { domain: "a.test" } }, "`comvi.domains` must be a list of"],
    ["page_not_object", { localePrefixes: ["/x"] }, "`comvi.localePrefixes` "],
    ["link_origin", { alternateLinks: { origin: "x" } }, "`comvi.alternateLinks"],
  ])("%s: %j", async (code, options, text) => {
    const error = await setup(options).catch((e: Error & { code?: string }) => e);
    expect((error as { code?: string }).code).toBe(code);
    expect((error as Error).message).toContain("[@comvi/nuxt] " + text);
  });

  it("each valid value builds, prefix-and-default included", async () => {
    await expect(
      setup({
        localePrefix: PREFIX_AND_DEFAULT,
        localePrefixes: { de: "/germany" },
        trustForwardedHost: true,
        domains: [
          { domain: "a.test", defaultLocale: "en", locales: ["en"] },
          { domain: "b.test", defaultLocale: "de", locales: ["de"] },
        ],
        alternateLinks: true,
      }),
    ).resolves.toBeDefined();
    // what the build baked and generated for them
    expect((await template("comvi.routing.mjs")).routing).toMatchObject({
      localePrefix: PREFIX_AND_DEFAULT,
      localePrefixes: { de: "/germany" },
    });
    expect(String(await templates.get("comvi.hosts.mjs")!())).toContain("domains");
  });
});

describe("5.11 without a map: every locale cloned, the default's records kept (C.1)", () => {
  it("prefix-and-default", async () => {
    await setup({ localePrefix: PREFIX_AND_DEFAULT });
    const pages = PAGES();
    extendPagesHandler!(pages);
    expect(table(pages)).toEqual([
      ["index", "/"],
      ["about", "/about"],
      ["index___en", "/en"],
      ["about___en", "/en/about"],
      ["index___de", "/de"],
      ["about___de", "/de/about"],
    ]);
  });

  it.each([
    [
      "as-needed",
      [
        ["index", "/"],
        ["about", "/about"],
        ["index___de", "/de"],
        ["about___de", "/de/about"],
      ],
    ],
    [
      "always",
      [
        ["index___en", "/en"],
        ["about___en", "/en/about"],
        ["index___de", "/de"],
        ["about___de", "/de/about"],
      ],
    ],
  ])("%s keeps its table", async (localePrefix, expected) => {
    await setup({ localePrefix });
    const pages = PAGES();
    extendPagesHandler!(pages);
    expect(table(pages)).toEqual(expected);
  });
});

describe("5.6 the module key localePrefixes", () => {
  const prefixes = { de: "/deutsch" };

  it("without a map: the clone's path is the prefix, its name the code", async () => {
    await setup({ localePrefixes: prefixes });
    const pages = PAGES();
    extendPagesHandler!(pages);
    expect(table(pages)).toEqual([
      ["index", "/"],
      ["about", "/about"],
      ["index___de", "/deutsch"],
      ["about___de", "/deutsch/about"],
    ]);
  });

  it("an alias that already carries a locale's prefix is re-prefixed, not doubled", async () => {
    await setup({ localePrefixes: prefixes });
    const pages: NuxtPage[] = [{ name: "about", path: "/about", alias: "/deutsch/old" }];
    extendPagesHandler!(pages);
    expect(pages.find((p) => p.name === "about___de")!.alias).toBe("/deutsch/old");
    expect(pages.find((p) => p.name === "about")!.alias).toBe("/deutsch/old");
  });

  it("the baked routing carries it where the mode has prefixes; under never it is inert", async () => {
    await setup({ localePrefixes: prefixes });
    expect(await template("comvi.routing.mjs")).toMatchObject({
      routing: { localePrefixes: prefixes },
    });
    await setup({ localePrefixes: prefixes, localePrefix: "never" });
    expect((await template("comvi.routing.mjs")).routing).not.toHaveProperty("localePrefixes");
  });

  it.each([
    ["prefix_value", { de: "deutsch" }, '`comvi.localePrefixes["de"]` ("deutsch")'],
    ["prefix_value", { de: "/a/b" }, '`comvi.localePrefixes["de"]` ("/a/b")'],
    [
      "prefix_taken",
      { de: "/EN" },
      '`comvi.localePrefixes["de"]` ("/EN") is the code or the prefix of another locale',
    ],
    ["unknown_locale", { fr: "/fr" }, '`comvi.localePrefixes["fr"]`'],
    ["page_not_object", ["/x"], "`comvi.localePrefixes` "],
  ])("a build error: %s", async (code, value, text) => {
    const error = await setup({ localePrefixes: value }).catch((e: Error & { code: string }) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as { code: string }).code).toBe(code);
    expect((error as Error).message).toContain(text);
  });

  it("pathnames: a translated path may not start with another locale's prefix", async () => {
    await expect(
      setup({ localePrefixes: prefixes, pathnames: { "/about": { en: "/deutsch/x" } } }),
    ).rejects.toThrow("deutsch");
  });
});

describe("5.4 the module key domains", () => {
  const DOMAINS = [
    { domain: "a.test", defaultLocale: "en", locales: ["en"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  ];

  /** Nitro's virtual modules, as the module registers them. */
  const nitroVirtual = (stub: ReturnType<typeof nuxtStub>) => {
    const config: { virtual?: Record<string, () => string> } = {};
    stub.hooks.get("nitro:config")!(config);
    return config.virtual!;
  };

  it("without it the build template imports none of the domains code (5.12)", async () => {
    const stub = await setup({});
    const app = String(await templates.get("comvi.hosts.mjs")!());
    expect(app).toBe('export * from "/resolved/./runtime/routing/no-hosts";\n');
    expect(nitroVirtual(stub)["#comvi/hosts"]!()).toBe("export const hosts = undefined;\n");
  });

  it("with it the template selects the domains plugin, the data written beside it", async () => {
    const stub = await setup({ domains: DOMAINS, trustForwardedHost: true });
    const app = String(await templates.get("comvi.hosts.mjs")!());
    expect(app).toContain('import { domains } from "/resolved/./runtime/_vendor/locale-routing";');
    expect(app).toContain(
      `export const useHosts = appHosts([domains], ${JSON.stringify({ domains: DOMAINS, trustForwardedHost: true })});`,
    );
    expect(nitroVirtual(stub)["#comvi/hosts"]!()).toContain("hostsFor([domains]");
  });

  it("without a map: every locale has its prefixed clones (the table does not depend on the host)", async () => {
    await setup({ domains: DOMAINS });
    const pages = PAGES();
    extendPagesHandler!(pages);
    expect(table(pages)).toEqual([
      ["index", "/"],
      ["about", "/about"],
      ["index___en", "/en"],
      ["about___en", "/en/about"],
      ["index___de", "/de"],
      ["about___de", "/de/about"],
    ]);
  });

  it("with a map: the domain defaults share the unprefixed table (U) and have both routes", async () => {
    const stub = await setup({ domains: DOMAINS, pathnames: { "/about": { de: "/ueber" } } });
    const pages = PAGES();
    stub.hooks.get("pages:extend")!(pages);
    expect(table(pages)).toEqual([
      ["index___en", "/en"],
      ["about___en", "/en/about"],
      ["index", "/"],
      ["about", "/about"],
      ["index___de", "/de"],
      ["about___de", "/de/ueber"],
      ["about___de___default", "/ueber"],
    ]);
    const data = await template("comvi.pathnames-data.mjs");
    expect(data.unprefixed).toEqual(["en", "de"]);
  });

  it("`nuxt generate` with domains is a build error (the shared domain_static)", async () => {
    const error = await setup(
      { domains: DOMAINS },
      nuxtStub({ _generate: true, nitro: { static: true } }),
    ).catch((e: Error & { code?: string }) => e);
    expect((error as { code?: string }).code).toBe("domain_static");
    expect((error as Error).message).toBe(
      "[@comvi/nuxt] `comvi.domains` cannot be used with a static build, which has no server to read the request's host (`nuxt generate`): build for a server, or remove the domains.",
    );
    await expect(setup({}, nuxtStub({ _generate: true }))).resolves.toBeDefined();
    expect((await template("comvi.routing.mjs")).routing.locales).toEqual(["en", "de"]);
  });

  it.each([
    ["domain_entry", { domains: [1] }],
    ["invalid_type", { domains: [{ domain: "a.test", defaultLocale: "en", locales: [] }] }],
    [
      "domain_host",
      { domains: [{ domain: "https://a.test", defaultLocale: "en", locales: ["en", "de"] }] },
    ],
    [
      "domain_host",
      { domains: [{ domain: "a.test:443", defaultLocale: "en", locales: ["en", "de"] }] },
    ],
    [
      "domain_duplicate",
      { domains: [...DOMAINS, { domain: "A.TEST", defaultLocale: "en", locales: ["en"] }] },
    ],
    ["domain_missing", { domains: [DOMAINS[0]] }],
    ["domain_default_false", { domains: DOMAINS, pathnames: { "/about": { de: false } } }],
    ["unknown_key", { domains: [{ ...DOMAINS[0], prefix: "/x" }, DOMAINS[1]] }],
    ["later", { domains: [{ ...DOMAINS[0], localePrefix: "always" }, DOMAINS[1]] }],
    ["invalid_value", { domains: DOMAINS, trustForwardedHost: "yes" }],
  ])("a build error: %s", async (code, options) => {
    const error = await setup(options).catch((e: Error & { code?: string }) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as { code?: string }).code).toBe(code);
    expect((error as Error).message).toMatch(/^\[@comvi\/nuxt\] `/);
  });
});

describe("5.9 the module key alternateLinks", () => {
  // The test seam (vitest.config.ts) rewrites `import.meta.server` in src, the module's template
  // text included; the build writes it as it stands.
  const text = async () =>
    String(await templates.get("comvi.hosts.mjs")!()).replaceAll(
      "(globalThis.__COMVI_TEST_SERVER__ === true)",
      "import.meta.server",
    );
  const DOMAINS = [
    { domain: "a.test", defaultLocale: "en", locales: ["en"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  ];

  it("{ origin } without domains: the template adds the plugin on the server only", async () => {
    await setup({ alternateLinks: { origin: "https://example.com" } });
    const app = await text();
    expect(app).toBe(
      'import { alternateLinks } from "/resolved/./runtime/_vendor/locale-routing";\n' +
        'import { appHosts } from "/resolved/./runtime/routing/use-hosts";\n' +
        'import { useHosts as none } from "/resolved/./runtime/routing/no-hosts";\n' +
        'export const useHosts = import.meta.server ? appHosts([alternateLinks({"origin":"https://example.com"})], {}) : none;\n',
    );
  });

  it("true with domains: both plugins", async () => {
    await setup({ alternateLinks: true, domains: DOMAINS });
    const app = await text();
    expect(app).toContain('import { domains, alternateLinks } from "');
    expect(app).toContain(
      "appHosts([domains, ...(import.meta.server ? [alternateLinks({})] : [])]",
    );
  });

  it("false or unset: no plugin, no import", async () => {
    for (const alternateLinks of [false, undefined]) {
      await setup({ alternateLinks });
      expect(String(await templates.get("comvi.hosts.mjs")!())).not.toContain("alternateLinks");
    }
  });

  it.each([
    [
      "link_origin",
      { alternateLinks: true },
      "`comvi.alternateLinks` (true) must be the app's origin",
    ],
    [
      "link_origin",
      { alternateLinks: {} },
      "`comvi.alternateLinks.origin` must be the app's origin",
    ],
    [
      "link_origin",
      { alternateLinks: { origin: "https://example.com/shop" } },
      '`comvi.alternateLinks.origin` ("https://example.com/shop")',
    ],
    [
      "link_origin",
      { alternateLinks: { origin: "https://example.com:443" } },
      "`comvi.alternateLinks.origin`",
    ],
    [
      "link_origin",
      { alternateLinks: { origin: "ftp://example.com" } },
      "`comvi.alternateLinks.origin`",
    ],
    [
      "link_origin",
      { alternateLinks: { origin: "https://a.test" }, domains: DOMAINS },
      "`comvi.alternateLinks.origin`",
    ],
    ["invalid_value", { alternateLinks: "yes" }, "`comvi.alternateLinks` must be one of"],
    [
      "unknown_key",
      { alternateLinks: { origin: "https://a.test", base: "/x" } },
      "`comvi.alternateLinks.base`",
    ],
  ])("a build error: %s %j", async (code, options, text) => {
    const error = await setup(options).catch((e: Error & { code?: string }) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as { code?: string }).code).toBe(code);
    expect((error as Error).message).toContain("[@comvi/nuxt] " + text);
  });

  it.each([
    { alternateLinks: { origin: "https://example.com" } },
    { alternateLinks: { origin: "http://localhost:3000" } },
    { alternateLinks: true, domains: DOMAINS },
  ])("builds: %j", async (options) => {
    await expect(setup(options)).resolves.toBeDefined();
    // the Link writer is in the generated hosts module
    expect(String(await templates.get("comvi.hosts.mjs")!())).toContain("alternateLinks");
  });
});

/** The pages of the checks below: a rule is judged by the pages it can render. */
const isPage = pageRule(["/", "/about", "/x", "/blog/:slug()", "/_legal"], ["en", "de"]);

describe("fix round B1/S6: no page rendered once for every host under domains", () => {
  const D = [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }];
  it.each([
    [
      "prerender.routes",
      { prerender: { routes: ["/api/x", "/about"] } },
      '`nitro.prerender.routes` has "/about"',
    ],
    ["crawlLinks", { prerender: { crawlLinks: true } }, "`nitro.prerender.crawlLinks`"],
    [
      "routeRules prerender",
      { routeRules: { "/blog/**": { prerender: true } } },
      '`routeRules["/blog/**"].prerender`',
    ],
    ["routeRules swr", { routeRules: { "/x": { swr: 60 } } }, '`routeRules["/x"].swr`'],
    ["routeRules isr", { routeRules: { "/x": { isr: true } } }, '`routeRules["/x"].isr`'],
    [
      "routeRules cache",
      { routeRules: { "/x": { cache: { maxAge: 60 } } } },
      '`routeRules["/x"].cache`',
    ],
  ])("%s is domain_shared_render", async (_n, nitro, text) => {
    const { checkStatic } = await import("../src/routes");
    let error: (Error & { code?: string }) | undefined;
    try {
      checkStatic(nitro as never, D, isPage);
    } catch (e) {
      error = e as Error & { code?: string };
    }
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toContain(text);
  });

  it("server routes, internals, `cache: false` and an app without domains pass", async () => {
    const { checkStatic } = await import("../src/routes");
    const ok = {
      prerender: { routes: ["/api/sitemap.xml", "/_nuxt/robots.txt", "/__nuxt_error"] },
      routeRules: { "/api/**": { swr: 60, prerender: true }, "/x": { cache: false } },
    };
    expect(() => checkStatic(ok as never, D, isPage)).not.toThrow();
    expect(() =>
      checkStatic({ routeRules: { "/x": { swr: 60 } } } as never, undefined),
    ).not.toThrow();
  });

  it("a page a prerender rendered (use-hosts' refusal) stops the build, naming it", async () => {
    const { checkPrerendered } = await import("../src/routes");
    const { PRERENDER_REFUSED } = await import("../src/runtime/routing/use-hosts");
    const failed = [
      { route: "/about", error: { statusMessage: PRERENDER_REFUSED } },
      { route: "/x", error: { statusMessage: "Not Found" } },
    ];
    expect(() => checkPrerendered(failed, PRERENDER_REFUSED, true)).toThrow(
      "(`nitro.prerender` of /about)",
    );
    expect(() => checkPrerendered(failed.slice(1), PRERENDER_REFUSED, true)).not.toThrow();
  });

  it("the module reads the refusal by the runtime's own text", async () => {
    const source = (await import("node:fs")).readFileSync(join(HERE, "../src/module.ts"), "utf8");
    const { PRERENDER_REFUSED } = await import("../src/runtime/routing/use-hosts");
    expect(source).toContain(
      `checkPrerendered(failedRoutes, ${JSON.stringify(PRERENDER_REFUSED)},`,
    );
  });

  it("the module checks Nitro's final config and hooks the prerender only with domains", async () => {
    const stub = await setup({
      domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
    });
    // before the pages are known only the crawler is judged; the rules are judged before
    // Nitro's build, against the pages
    expect(() => stub.hooks.get("nitro:config")!({ prerender: { crawlLinks: true } })).toThrow(
      "`nitro.prerender.crawlLinks`",
    );
    expect(stub.hooks.has("nitro:init")).toBe(true);
    const plain = await setup({});
    expect(() =>
      plain.hooks.get("nitro:config")!({ prerender: { crawlLinks: true } }),
    ).not.toThrow();
    expect(plain.hooks.has("nitro:init")).toBe(false);
  });
});

describe("review R2d S1/S2: every form that renders a page once for every host, the reason named", () => {
  const D = [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }];
  const thrown = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return e as Error & { code?: string };
    }
    return undefined;
  };

  it.each([
    [
      "a page whose path starts with _",
      { routeRules: { "/_legal": { swr: 60 } } },
      '`routeRules["/_legal"].swr`',
    ],
    [
      "Nitro's static rule",
      { routeRules: { "/about": { static: true } } },
      '`routeRules["/about"].static`',
    ],
    [
      "a prerendered page whose path starts with _",
      { prerender: { routes: ["/_legal"] } },
      '"/_legal"',
    ],
  ])("%s", async (_n, nitro, where) => {
    const { checkStatic } = await import("../src/routes");
    const error = thrown(() => checkStatic(nitro as never, D, isPage));
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toContain(where);
  });

  it("a cache rule's message names the reason and says to remove the rule, not to build for a server", async () => {
    const { checkStatic } = await import("../src/routes");
    const error = thrown(() => checkStatic({ routeRules: { "/about": { swr: 60 } } }, D, isPage));
    expect(error?.message).toBe(
      '[@comvi/nuxt] `routeRules["/about"].swr` renders a route of a page once for every host, so one domain\'s answer would be served on every domain of `comvi.domains`: a cached route is keyed by its path. Remove the rule, or the domains.',
    );
  });

  it("server routes and Nuxt's internals pass", async () => {
    const { checkStatic } = await import("../src/routes");
    const ok = {
      prerender: { routes: ["/api/sitemap.xml", "/api", "/__nuxt_error", "/_nuxt/x.js"] },
      routeRules: {
        "/api/**": { swr: 60, prerender: true },
        "/_nuxt/**": { cache: { maxAge: 1 } },
        "/x": { cache: false },
      },
    };
    expect(thrown(() => checkStatic(ok as never, D, isPage))).toBeUndefined();
  });

  it("Nitro's final config is checked again before its build (a later module, an inline rule, nitro:init)", async () => {
    const stub = await setup({ domains: D });
    extendPagesHandler!(PAGES());
    const before: (() => unknown)[] = [];
    const nitro = {
      options: {
        static: false,
        routeRules: {} as Record<string, unknown>,
        prerender: { routes: [] },
      },
      hooks: {
        hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
      },
    };
    stub.hooks.get("nitro:init")!(nitro);
    expect(before).toHaveLength(1);
    expect(thrown(() => before[0]!())).toBeUndefined();
    nitro.options.routeRules["/about"] = { swr: 60, cache: { swr: true, maxAge: 60 } };
    expect(thrown(() => before[0]!())?.code).toBe("domain_shared_render");
  });

  it("a page a prerender rendered: domain_static in a static build, the prerender named otherwise", async () => {
    const { checkPrerendered } = await import("../src/routes");
    const { PRERENDER_REFUSED } = await import("../src/runtime/routing/use-hosts");
    const failed = [{ route: "/about", error: { statusMessage: PRERENDER_REFUSED } }];
    expect(thrown(() => checkPrerendered(failed, PRERENDER_REFUSED, true))?.code).toBe(
      "domain_static",
    );
    const error = thrown(() => checkPrerendered(failed, PRERENDER_REFUSED, false));
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toContain("Remove the page from the prerender");
  });
});

describe("fix round S2: a locale's prefix is no page's first segment, nor a path the middleware skips", () => {
  const code = async (fn: () => unknown) => {
    try {
      await fn();
    } catch (e) {
      return (e as { code?: string }).code;
    }
    return undefined;
  };

  it("without a map: a custom prefix equal to a page (any case)", async () => {
    await setup({ localePrefixes: { de: "/About" } });
    expect(await code(() => extendPagesHandler!(PAGES()))).toBe("prefix_page");
  });

  it("without a map: a locale code equal to a page", async () => {
    await setup({ locales: ["en", "about"] });
    expect(await code(() => extendPagesHandler!(PAGES()))).toBe("prefix_page");
  });

  it("with a map: a prefix equal to the first segment of a page outside the map", async () => {
    const stub = await setup({
      localePrefixes: { de: "/shop" },
      pathnames: { "/about": { de: "/ueber" } },
    });
    const pages = [...PAGES(), { name: "shop-id", path: "/shop/:id()" }];
    expect(await code(() => stub.hooks.get("pages:extend")!(pages))).toBe("prefix_page");
  });

  it.each([
    [{ localePrefixes: { de: "/api" } }],
    [{ localePrefixes: { de: "/API" } }],
    [{ locales: ["en", "api"] }],
  ])("a prefix the middleware leaves alone: %j", async (options) => {
    expect(await code(() => setup(options))).toBe("prefix_reserved");
  });

  it("a page beside the prefixes builds", async () => {
    await setup({ localePrefixes: { de: "/deutsch" } });
    expect(await code(() => extendPagesHandler!(PAGES()))).toBeUndefined();
  });
});

describe("fix round N4, N5", () => {
  it("N4: trustForwardedHost without domains is a build error", async () => {
    const error = await setup({ trustForwardedHost: true }).catch((e: { code?: string }) => e);
    expect((error as { code?: string }).code).toBe("trust_without_domains");
    await expect(setup({ trustForwardedHost: false })).resolves.toBeDefined();
    expect(String(await templates.get("comvi.hosts.mjs")!())).toContain("no-hosts");
  });

  it("N5: the origin is written as a URL writes it (lower case, no trailing slash)", async () => {
    await setup({ alternateLinks: { origin: "HTTPS://Example.COM/" } });
    expect(String(await templates.get("comvi.hosts.mjs")!())).toContain(
      'alternateLinks({"origin":"https://example.com"})',
    );
    for (const origin of ["ftp://example.com", "https://example.com/shop", "example.com"])
      expect(
        ((await setup({ alternateLinks: { origin } }).catch((e) => e)) as { code?: string }).code,
      ).toBe("link_origin");
  });
});

describe("domain_shared_render judges a rule by the routes it can render", () => {
  const D = [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }];
  const thrown = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return e as Error & { code?: string };
    }
    return undefined;
  };
  it.each([
    ["/sitemap.xml", { swr: 3600 }],
    ["/feed.xml", { prerender: true }],
    ["/robots.txt", { cache: { maxAge: 60 } }],
    ["/_ipx/**", { cache: { maxAge: 60 } }],
    ["/__sitemap__/**", { swr: 60 }],
    ["/_og/**", { isr: true }],
  ])("%s: no page matches it, the rule stands", (path, rule) => {
    expect(thrown(() => checkStaticOf({ routeRules: { [path]: rule } }))).toBeUndefined();
  });
  it.each([
    ["/about", { swr: 60 }],
    ["/de/about", { swr: 60 }],
    ["/blog/**", { prerender: true }],
    ["/blog/hello", { isr: true }],
    ["/**", { swr: 60 }],
  ])("%s renders a page: domain_shared_render, the message says route", (path, rule) => {
    const error = thrown(() => checkStaticOf({ routeRules: { [path]: rule } }));
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toMatch(/a (cached|prerendered) route/);
  });
  it("with a catch-all page every path is a page, except a server route's", async () => {
    const { checkStatic, pageRule } = await import("../src/routes");
    const all = pageRule(["/", "/:slug(.*)*"], ["en", "de"], ["/sitemap.xml"]);
    expect(
      thrown(() => checkStatic({ routeRules: { "/feed.xml": { swr: 1 } } }, D, all))?.code,
    ).toBe("domain_shared_render");
    expect(
      thrown(() => checkStatic({ routeRules: { "/sitemap.xml": { swr: 1 } } }, D, all)),
    ).toBeUndefined();
  });
  // A wildcard rule is judged by pattern intersection, not by one sample path, and a handler
  // exempts a rule only when it covers all of it.
  it.each([
    ["/**", ["/about"], ["/x"]],
    ["/news/*/view", ["/news/fixed/:id()"], []],
    ["/blog/*", ["/blog/:slug()"], ["/blog/feed"]],
    ["/de/news/**", ["/news/:id()"], ["/news/rss"]],
    ["/a/*-x", ["/a/:id()-x"], []],
  ])(
    "rule %s with pages %j and handlers %j: domain_shared_render",
    async (rule, pages, handlers) => {
      const { checkStatic, pageRule } = await import("../src/routes");
      const judge = pageRule(pages, ["en", "de"], handlers);
      expect(
        thrown(() => checkStatic({ routeRules: { [rule]: { swr: 1 } } }, D, judge))?.code,
      ).toBe("domain_shared_render");
    },
  );
  it.each([
    ["/api/**", ["/", "/:all(.*)*"], ["/api/**"]],
    ["/api/users", ["/:all(.*)*"], ["/api/:id"]],
    ["/feed/*", ["/about"], []],
    ["/news/*/edit/x", ["/news/fixed/:id()"], []],
  ])("rule %s with pages %j and handlers %j: no page", async (rule, pages, handlers) => {
    const { checkStatic, pageRule } = await import("../src/routes");
    const judge = pageRule(pages, ["en", "de"], handlers);
    expect(
      thrown(() => checkStatic({ routeRules: { [rule]: { swr: 1 } } }, D, judge)),
    ).toBeUndefined();
  });
  it("with pages switched off every path renders app.vue", async () => {
    const { checkStatic, pageRule } = await import("../src/routes");
    const off = pageRule(undefined, []);
    expect(
      thrown(() => checkStatic({ routeRules: { "/feed.xml": { swr: 1 } } }, D, off))?.code,
    ).toBe("domain_shared_render");
  });
  it("the module judges Nitro's final rules against its pages and server routes", async () => {
    const stub = await setup({ domains: D });
    extendPagesHandler!(PAGES());
    const before: (() => unknown)[] = [];
    const nitro = {
      options: {
        static: false,
        routeRules: { "/sitemap.xml": { swr: 60 }, "/api/feed": { swr: 60 } } as Record<
          string,
          unknown
        >,
        prerender: { routes: [] },
        handlers: [{ route: "/api/feed" }],
      },
      hooks: {
        hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
      },
    };
    stub.hooks.get("nitro:init")!(nitro);
    expect(thrown(() => before[0]!())).toBeUndefined();
    nitro.options.routeRules["/de/about"] = { swr: 60 };
    expect(thrown(() => before[0]!())?.code).toBe("domain_shared_render");
  });
  // Three shapes where a rule on a real page slipped through: a page's alias is a page path; a
  // handler for another method (`about.post.ts`) leaves GET to the page; Nuxt's own renderer is a
  // `/**` handler and exempts nothing.
  it.each([
    ["a page's alias", [{ name: "new", path: "/new", alias: "/old" }], { "/old": { swr: 60 } }, []],
    [
      "a page beside a POST handler on its path",
      [{ name: "about", path: "/about" }],
      { "/about": { swr: 60 } },
      [{ route: "/about", method: "post" }],
    ],
    [
      "any page beside a /** handler",
      [{ name: "about", path: "/about" }],
      { "/about": { swr: 60 } },
      [{ route: "/**" }],
    ],
  ])("%s: domain_shared_render", async (_, pages, routeRules, handlers) => {
    const stub = await setup({ domains: D });
    extendPagesHandler!(pages as NuxtPage[]);
    const before: (() => unknown)[] = [];
    const nitro = {
      options: { static: false, routeRules, prerender: { routes: [] }, handlers },
      hooks: {
        hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
      },
    };
    stub.hooks.get("nitro:init")!(nitro);
    expect(thrown(() => before[0]!())?.code).toBe("domain_shared_render");
  });
  it("a GET handler, or one for any method, on the rule's path still renders no page", async () => {
    for (const handler of [{ route: "/about" }, { route: "/about", method: "GET" }]) {
      const stub = await setup({ domains: D });
      extendPagesHandler!([{ name: "about", path: "/about" }]);
      const before: (() => unknown)[] = [];
      const nitro = {
        options: {
          static: false,
          routeRules: { "/about": { swr: 60 } },
          prerender: { routes: [] },
          handlers: [handler],
        },
        hooks: {
          hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
        },
      };
      stub.hooks.get("nitro:init")!(nitro);
      expect(thrown(() => before[0]!())).toBeUndefined();
    }
  });
  function checkStaticOf(nitro: Record<string, unknown>) {
    return checkStaticSync(nitro, D, isPage);
  }
});
