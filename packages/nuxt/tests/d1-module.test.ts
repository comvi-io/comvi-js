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
  // As Hookable: every function registered under a name runs, in the order registered.
  const hooks = new Map<string, Hook>();
  const lists = new Map<string, Hook[]>();
  return {
    hooks,
    nuxt: {
      hook: (name: string, fn: Hook) => {
        const list = lists.get(name) ?? [];
        lists.set(name, [...list, fn]);
        const all = lists.get(name)!;
        hooks.set(
          name,
          all.length === 1
            ? fn
            : async (...args: unknown[]) => {
                for (const f of all) await f(...args);
              },
        );
      },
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
      "`comvi.alternateLinks.origin` must be the app's origin",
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

/** The pages of the checks below: a page under `/_…` keeps a shared render off its segment. */
const isPage = ["/", "/about", "/x", "/blog/:slug()", "/_legal"];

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
    // Without domains `nitro:init` only adds the catalog middleware (`rollup:before`).
    const registered: string[] = [];
    plain.hooks.get("nitro:init")!({
      options: { handlers: [] },
      hooks: { hook: (name: string) => registered.push(name) },
    });
    expect(registered).toEqual(["rollup:before"]);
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
      '[@comvi/nuxt] `routeRules["/about"].swr` renders a route of a page once for every host, so one domain\'s answer would be served on every domain of `comvi.domains`: a cached route is keyed by its path. Under domains only a rule whose first segment is exactly "api" or starts with "_" (`/api/**`, `/_nuxt/**`) may share a render, only where no page\'s path begins with that segment, and not at all beside a page whose first segment is dynamic or with pages switched off. Remove the rule, or the domains; to cache a server route, cache inside its handler (`defineCachedEventHandler`).',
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

  it("under never without a map: a page whose first segment is a locale code (its URL redirects away, so it could never open)", async () => {
    await setup({ localePrefix: "never" });
    const pages = [...PAGES(), { name: "de-x", path: "/de/x", file: "/app/pages/de/x.vue" }];
    expect(await code(() => extendPagesHandler!(pages))).toBe("prefix_page");
  });

  it("under never the message only says to move the page (a custom prefix is inert there); other modes keep the prefix advice", async () => {
    const message = async (fn: () => unknown) => {
      try {
        await fn();
      } catch (e) {
        return (e as Error).message;
      }
      return undefined;
    };
    const dePage = { name: "de-x", path: "/de/x", file: "/app/pages/de/x.vue" };
    await setup({ localePrefix: "never", localePrefixes: { de: "/deutsch" } });
    const never = await message(() => extendPagesHandler!([...PAGES(), dePage]));
    expect(never).toMatch(/\("\/de" names a locale\): move the page\.$/);
    const stub = await setup({ localePrefix: "never", pathnames: { "/about": { de: "/ueber" } } });
    const neverMap = await message(() => stub.hooks.get("pages:extend")!([...PAGES(), dePage]));
    expect(neverMap).toMatch(/\("\/de" names a locale\): move the page\.$/);
    await setup({});
    expect(await message(() => extendPagesHandler!([...PAGES(), dePage]))).toMatch(
      /: move the page, or give the locale another prefix in `comvi\.localePrefixes`\.$/,
    );
  });

  it("under never without a map: a page whose first segment is not a locale code builds", async () => {
    await setup({ localePrefix: "never" });
    const pages = [...PAGES(), { name: "dex-x", path: "/dex/x", file: "/app/pages/dex/x.vue" }];
    expect(await code(() => extendPagesHandler!(pages))).toBeUndefined();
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

/**
 * Under domains a route rule that shares one render between visitors (prerender, swr, isr,
 * cache, static) stands only on a path whose first segment, as written, is exactly `api` or
 * starts with `_`, and only when no page's path or alias starts with that segment. Nothing else
 * is guessed: no handler exempts a rule, no pattern is intersected with the pages.
 */
describe("domain_shared_render: one rule, no guessing", () => {
  const D = [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }];
  type Handler = { route?: string; method?: string; middleware?: boolean };
  const build = async (
    pages: NuxtPage[],
    routeRules: Record<string, unknown>,
    handlers: Handler[] = [],
    options: Record<string, unknown> = {},
    late?: NuxtPage[],
    nuxtOptions: Record<string, unknown> = {},
  ) => {
    const stub = await setup({ domains: D, ...options }, nuxtStub(nuxtOptions));
    await stub.hooks.get("modules:done")?.();
    if (options.pathnames) await stub.hooks.get("pages:extend")!(pages);
    else extendPagesHandler!(pages);
    if (late) await stub.hooks.get("pages:resolved")?.([...pages, ...late]);
    else await stub.hooks.get("pages:resolved")?.(pages);
    const before: (() => unknown)[] = [];
    stub.hooks.get("nitro:init")!({
      options: { static: false, routeRules, prerender: { routes: [] }, handlers },
      scannedHandlers: [],
      hooks: {
        hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
      },
    });
    try {
      before[0]!();
    } catch (e) {
      return e as Error & { code?: string };
    }
    return undefined;
  };
  const page = (path: string, extra: Partial<NuxtPage> = {}): NuxtPage => ({
    name: path.replace(/\W/g, "") || "index",
    path,
    ...extra,
  });

  it.each<[string, NuxtPage[], string, Handler[]]>([
    ["a parameter rule over a literal page", [page("/blog/foo")], "/blog/:id", []],
    [
      "a page beside a catch-all handler under it",
      [page("/feed")],
      "/feed",
      [{ route: "/feed/**" }],
    ],
    ["a page with a GET handler on its path", [page("/about")], "/about", [{ route: "/about" }]],
    ["a page with a handler in another case", [page("/about")], "/about", [{ route: "/ABOUT" }]],
    [
      "a page with a routed middleware handler",
      [page("/about")],
      "/about",
      [{ route: "/about", middleware: true }],
    ],
    [
      "a child page under its parent's alias",
      [page("/shop", { alias: "/store", children: [page("item")] })],
      "/store/item",
      [],
    ],
    ["every path", [page("/about")], "/**", []],
    ["a path no page has", [page("/about")], "/sitemap.xml", []],
    ["an API look-alike in another case", [page("/about")], "/API/x", []],
    ["a parameter first segment", [page("/about")], "/:x/feed", []],
  ])("%s: domain_shared_render", async (_, pages, rule, handlers) => {
    const error = await build(pages, { [rule]: { swr: 60 } }, handlers);
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toContain(`\`routeRules["${rule}"].swr\``);
    expect(error?.message).toContain(
      'only a rule whose first segment is exactly "api" or starts with "_"',
    );
  });

  it("a rule beside the map's own catch-all: domain_shared_render", async () => {
    const error = await build(
      [page("/"), page("/about"), page("/:slug(.*)*")],
      { "/de/docs/guide": { swr: 60 } },
      [],
      { pathnames: { "/about": { de: "/ueber" } } },
    );
    expect(error?.code).toBe("domain_shared_render");
  });

  it.each(["/api/**", "/api", "/_nuxt/**", "/__sitemap__/**", "/_ipx/**"])(
    "%s: the rule stands",
    async (rule) => {
      const error = await build([page("/"), page("/about")], {
        [rule]: { swr: 60, prerender: true, cache: { maxAge: 1 } },
      });
      expect(error).toBeUndefined();
    },
  );

  it.each<[string, NuxtPage[]]>([
    ["/api/**", [page("/api/help")]],
    ["/_legal", [page("/_legal")]],
    ["/api/x", [page("/docs", { alias: "/Api" })]],
    ["/_x/y", [page("/a", { children: [page("/_x/y")] })]],
  ])("%s beside a page under its first segment: domain_shared_render", async (rule, pages) => {
    expect((await build(pages, { [rule]: { swr: 60 } }))?.code).toBe("domain_shared_render");
  });

  it.each<[string, NuxtPage[], string]>([
    ["pages/[slug].vue", [page("/about"), page("/:slug()")], "/_legal"],
    ["pages/[...slug].vue", [page("/about"), page("/:slug(.*)*")], "/api/**"],
    ["an optional first segment", [page("/:lang?/api/x")], "/api/**"],
    ["a mixed first segment", [page("/about"), page("/api:rest(.*)*")], "/_x"],
    ["a dynamic alias", [page("/about", { alias: "/:any()" })], "/api/x"],
  ])("%s: a page with a dynamic first segment takes the exemption away", async (_, pages, rule) => {
    const error = await build(pages, { [rule]: { swr: 60 } });
    expect(error?.code).toBe("domain_shared_render");
    expect(error?.message).toContain("defineCachedEventHandler");
  });

  it("pages switched off: no rule shares a render", async () => {
    const error = await build([], { "/api/**": { swr: 60 } }, [], {}, undefined, {
      pages: false,
    });
    expect(error?.code).toBe("domain_shared_render");
  });

  it("static pages only: /api/** and /_nuxt/** stand", async () => {
    const error = await build([page("/"), page("/about"), page("/blog/:slug()")], {
      "/api/**": { swr: 60 },
      "/_nuxt/**": { cache: { maxAge: 1 } },
    });
    expect(error).toBeUndefined();
  });

  it("an alias a later module adds in pages:resolved is read: the build fails", async () => {
    const stub = await setup({ domains: D });
    // another module, installed after this one, adds the alias to the final records
    (stub.nuxt as { hook(name: string, fn: (pages: NuxtPage[]) => void): void }).hook(
      "pages:resolved",
      (pages) => {
        pages.find((p) => p.path === "/about")!.alias = ["/_late"];
      },
    );
    await stub.hooks.get("modules:done")?.();
    const pages = [page("/"), page("/about")];
    extendPagesHandler!(pages);
    await stub.hooks.get("pages:resolved")!(pages);
    const before: (() => unknown)[] = [];
    stub.hooks.get("nitro:init")!({
      options: { static: false, routeRules: { "/_late": { swr: 60 } }, prerender: { routes: [] } },
      hooks: {
        hook: (name: string, fn: () => unknown) => name === "build:before" && before.push(fn),
      },
    });
    let error: (Error & { code?: string }) | undefined;
    try {
      before[0]!();
    } catch (e) {
      error = e as Error & { code?: string };
    }
    expect(error?.code).toBe("domain_shared_render");
  });

  it("a page a later module adds (the final page records) keeps its segment guarded", async () => {
    const error = await build([page("/about")], { "/_late": { swr: 60 } }, [], {}, [
      page("/_late"),
    ]);
    expect(error?.code).toBe("domain_shared_render");
  });
});

describe("COMVI-125: the catalog middleware and its route table", () => {
  const MIDDLEWARE = /runtime\/server\/middleware\/catalog$/;
  const nitroWith = (handlers: Record<string, unknown>[], scanned: Record<string, unknown>[]) => {
    const rollup: (() => void)[] = [];
    return {
      rollup,
      nitro: {
        options: { dev: false, preset: "node-server", renderer: "/nuxt/renderer", handlers },
        scannedHandlers: scanned,
        hooks: {
          hook: (name: string, fn: () => void) => name === "rollup:before" && rollup.push(fn),
        },
      },
    };
  };

  it("is added once, last, when Nitro bundles; its table is the server routes Nitro's router will have", async () => {
    const stub = await setup({});
    const config: { virtual?: Record<string, () => string> } = {};
    stub.hooks.get("nitro:config")!(config);
    const own = { middleware: true, handler: "/app/server/middleware/auth.ts" };
    const { nitro, rollup } = nitroWith(
      [
        { route: "/__nuxt_error", handler: "/nuxt/renderer", lazy: true },
        { route: "/__nuxt_island/**", handler: "/nuxt/island-renderer.mjs" },
        { route: "/api/dev-only", handler: "/a.ts", env: "dev" },
        { route: "/api/prod-only", handler: "/b.ts", env: ["prod"] },
        { route: "/api/node", handler: "/c.ts", env: "node-server" },
        { route: "/x", handler: "/nuxt/renderer" },
        { handler: "/no-route.ts" },
        own,
      ],
      [
        { route: "/api/i18n/:locale/:ns", handler: "/d.ts", method: "GET" },
        { route: "/api/hook", handler: "/e.ts", middleware: true },
        { route: "/files/**", handler: "/f.ts" },
      ],
    );
    stub.hooks.get("nitro:init")!(nitro);
    rollup.forEach((fn) => fn());
    rollup.forEach((fn) => fn()); // a dev reload bundles again

    const added = nitro.options.handlers.filter((h) => MIDDLEWARE.test(String(h.handler)));
    expect(added).toEqual([{ middleware: true, handler: expect.stringMatching(MIDDLEWARE) }]);
    expect(nitro.options.handlers.at(-1)).toBe(added[0]);
    expect(config.virtual!["#comvi/catalog-routes"]!()).toBe(
      `export const routes = ${JSON.stringify([
        { path: "/api/i18n/:locale/:ns", method: "get" },
        { path: "/files/**" },
        { path: "/api/prod-only" },
        { path: "/api/node" },
      ])};\n`,
    );
  });

  it("in development the dev-only routes are in the table and the prod-only ones are not", async () => {
    const stub = await setup({});
    const config: { virtual?: Record<string, () => string> } = {};
    stub.hooks.get("nitro:config")!(config);
    const { nitro } = nitroWith(
      [
        { route: "/api/dev-only", handler: "/a.ts", env: "dev" },
        { route: "/api/prod-only", handler: "/b.ts", env: "prod" },
      ],
      [],
    );
    nitro.options.dev = true;
    stub.hooks.get("nitro:init")!(nitro);

    expect(config.virtual!["#comvi/catalog-routes"]!()).toBe(
      `export const routes = ${JSON.stringify([{ path: "/api/dev-only" }])};\n`,
    );
  });
});
