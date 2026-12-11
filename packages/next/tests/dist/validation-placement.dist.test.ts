// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Where the routing configuration is checked (review items 9 and 13), on the BUILT files a
 * consumer resolves through the exports map, each in its own Node process:
 *
 * - the production middleware (`middleware.js`, the Edge bundle) checks nothing;
 * - the development middleware (`middleware.dev.js`) checks with full sentences;
 * - `defineRouting` on the server (`react-server`) checks during `next build`
 *   (`NEXT_PHASE=phase-production-build`, set in every build worker) with short codes, so a
 *   bad config fails the build; never at production runtime (lot B-Next fix S2); in
 *   development with full sentences;
 * - `defineRouting` in the client build checks in development only.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, "../..");

beforeAll(() => {
  for (const file of ["middleware.js", "middleware.dev.js", "index.server.js", "index.js"]) {
    if (!fs.existsSync(path.join(packageRoot, "dist", file))) {
      throw new Error(`dist is missing — build @comvi/next before this test (${file})`);
    }
  }
});

const BAD = { locales: ["en", "de"], defaultLocale: "en", pathname: {} };

/** The message `fn` of the built `file` throws for a config (one with an unknown key by default), or "no error". */
async function call(file: string, fn: string, config: unknown = BAD): Promise<string> {
  const mod = (await import(path.join(packageRoot, "dist", file))) as Record<
    string,
    (config: unknown) => unknown
  >;
  try {
    mod[fn]!(config);
    return "no error";
  } catch (error) {
    return (error as Error).message;
  }
}

type Plugins = { domains: () => unknown; alternateLinks: (o?: { origin?: string }) => unknown };
/** The built plugin values an app imports: `domains` from the root, `alternateLinks` from /middleware. */
async function builtPlugins(dev = ""): Promise<Plugins> {
  // (one build family: each carries its own copy of the plugins' brand)
  const root = await import(path.join(packageRoot, `dist/index.server${dev}.js`));
  const mw = await import(path.join(packageRoot, `dist/middleware${dev}.js`));
  return { domains: root.domains, alternateLinks: mw.alternateLinks };
}

/** `next build`: Next sets this in the build process and in every worker (probe, report). */
const duringBuild = () => vi.stubEnv("NEXT_PHASE", "phase-production-build");
afterEach(() => vi.unstubAllEnvs());

describe("routing configuration checks in the built files", () => {
  it("the production middleware checks nothing (the Edge bundle carries no validator)", async () => {
    expect(await call("middleware.js", "createMiddleware")).toBe("no error");
  });

  it("the development middleware checks, with the full sentence", async () => {
    expect(await call("middleware.dev.js", "createMiddleware")).toBe(
      "[@comvi/next] `pathname` is not an option.",
    );
  });

  it("defineRouting on the server checks during next build, with the code", async () => {
    duringBuild();
    expect(await call("index.server.js", "defineRouting")).toBe(
      "[@comvi/next] `pathname` (unknown_key).",
    );
  });

  it("defineRouting under NEXT_RUNTIME=edge never checks, even in the build phase (the Edge middleware graph drops the check)", async () => {
    duringBuild();
    vi.stubEnv("NEXT_RUNTIME", "edge");
    expect(await call("index.server.js", "defineRouting")).toBe("no error");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    expect(await call("index.server.js", "defineRouting")).toBe(
      "[@comvi/next] `pathname` (unknown_key).",
    );
  });

  it("defineRouting on the server checks nothing at production runtime (next start, any NEXT_PHASE but the build)", async () => {
    expect(await call("index.server.js", "defineRouting")).toBe("no error");
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    expect(await call("index.server.js", "defineRouting")).toBe("no error");
  });

  it("defineRouting on the server in development: the full sentence", async () => {
    expect(await call("index.server.dev.js", "defineRouting")).toBe(
      "[@comvi/next] `pathname` is not an option.",
    );
  });

  it("defineRouting in the production client build checks nothing", async () => {
    expect(await call("index.js", "defineRouting")).toBe("no error");
  });

  // Lot B-Next item 1: `[param]` maps are validated with Next's options, so a bad one fails
  // `next build` (the server `defineRouting`), with its code; one fixture per code family the
  // bracket grammar brought, each bracketed.
  it.each([
    ["segment", "as-needed", { "/p/[[tab]]": {} }],
    ["optional_not_last", "as-needed", { "/p/[...a]/b": {} }],
    ["shape", "as-needed", { "/blog/[s]": { de: "/[s]" } }],
    ["dot_segment", "as-needed", { "/a/../[x]": {} }],
    ["overlap", "as-needed", { "/p/[id]": {}, "/p/[slug]": {} }],
    ["key_chars", "as-needed", { "/über/[x]": {} }],
    ["unprefixed_overlap", "never", { "/[...x]": {}, "/blog/[s]": { de: "/artikel/[s]" } }],
    [
      "unprefixed_shadow",
      "never",
      { "/blog/[s]": { de: "/artikel/[s]" }, "/blog/new": { de: "/artikel/neu" } },
    ],
    // The core's round 2.
    ["unsafe_char", "as-needed", { "/blog/[s]": { de: "/art ikel/[s]" } }],
    ["segment", "as-needed", { "/p/[__proto__]": {} }],
    // Lot C1 (5.3, `false`).
    ["unprefixed_false", "never", { "/about": { de: false } }],
    ["all_false", "as-needed", { "/about": { en: false, de: false } }],
    ["false_param", "as-needed", { "/[x]/admin": false }],
    ["false_overlap", "as-needed", { "/b/[...x]": false, "/b/b/b": { en: "/b/a" } }],
  ])(
    "defineRouting on the server throws %s in production for a bracketed map",
    async (code, localePrefix, pathnames) => {
      const config = { locales: ["en", "de"], defaultLocale: "en", localePrefix, pathnames };
      duringBuild();
      expect(await call("index.server.js", "defineRouting", config)).toContain(`(${code})`);
      // The production client checks nothing. The production Edge middleware compiles the
      // map when it is created and carries no validator, so it never names a code (a map
      // outside the grammar is undefined there: production runs what development accepted).
      expect(await call("index.js", "defineRouting", config)).toBe("no error");
      expect(await call("middleware.js", "createMiddleware", config)).not.toContain(`(${code})`);
    },
  );

  // Lot D1: the codes of 5.4, 5.6 and 5.12 fail `next build` too (the server `defineRouting`),
  // with their code; the production client and Edge middleware never name one.
  const DOMAINS = [
    { domain: "a.test", defaultLocale: "en", locales: ["en"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  ];
  it.each([
    ["prefix_value", (_: Plugins) => ({ localePrefixes: { de: "d" } })],
    ["prefix_taken", (_: Plugins) => ({ localePrefixes: { de: "/EN" } })],
    ["domain_entry", (p: Plugins) => ({ domains: ["a.test"], use: [p.domains()] })],
    [
      "domain_host",
      (p: Plugins) => ({
        domains: [{ domain: "https://a.test", defaultLocale: "en", locales: ["en", "de"] }],
        use: [p.domains()],
      }),
    ],
    [
      "domain_duplicate",
      (p: Plugins) => ({
        domains: [DOMAINS[0], { ...DOMAINS[1], domain: "A.test" }],
        use: [p.domains()],
      }),
    ],
    ["domain_missing", (p: Plugins) => ({ domains: [DOMAINS[0]], use: [p.domains()] })],
    [
      "domain_default_false",
      (p: Plugins) => ({
        domains: DOMAINS,
        use: [p.domains()],
        pathnames: { "/x": { de: false } },
      }),
    ],
    ["use_missing", (_: Plugins) => ({ domains: DOMAINS })],
    ["reserved_segment", (_: Plugins) => ({ localePrefixes: { de: "/api" } })],
    ["use_place", (p: Plugins) => ({ use: [p.alternateLinks({ origin: "https://a.test" })] })],
    ["invalid_value", (_: Plugins) => ({ use: [{ name: "domains", setup: () => ({}) }] })],
  ])(
    "defineRouting on the server throws %s in production; the client and the Edge never",
    async (code, extra) => {
      const plugins = await builtPlugins();
      const config = { locales: ["en", "de"], defaultLocale: "en", ...extra(plugins) };
      duringBuild();
      expect(await call("index.server.js", "defineRouting", config)).toContain(`(${code})`);
      expect(await call("index.js", "defineRouting", config)).toBe("no error");
      // (`use_missing` is the one the production middleware throws too: fix round 2, below)
      if (code !== "use_missing")
        expect(await call("middleware.js", "createMiddleware", config)).not.toContain(`(${code})`);
    },
  );

  it('domain_static: domains with next.config output: "export" fails the build', async () => {
    const plugins = await builtPlugins();
    duringBuild();
    vi.stubEnv("__NEXT_CONFIG_OUTPUT", "export");
    const config = {
      locales: ["en", "de"],
      defaultLocale: "en",
      domains: DOMAINS,
      use: [plugins.domains()],
    };
    expect(await call("index.server.js", "defineRouting", config)).toBe(
      '[@comvi/next] `domains` (domain_static) (next.config `output: "export"`).',
    );
  });

  // Fix round 2: a forgotten spread of the routing's `use` (`createMiddleware({ ...routing, use:
  // [alternateLinks()] })`) would run production without the domains behaviour: it throws at
  // creation in every build, the production one with the code.
  it("domains without the domains plugin in the middleware's use throws at creation, in production too", async () => {
    const prod = await builtPlugins();
    const config = {
      locales: ["en", "de"],
      defaultLocale: "en",
      domains: DOMAINS,
      use: [prod.alternateLinks()],
    };
    expect(await call("middleware.js", "createMiddleware", config)).toBe(
      "[@comvi/next] `domains` (use_missing).",
    );
    const dev = await builtPlugins(".dev");
    expect(
      await call("middleware.dev.js", "createMiddleware", {
        ...config,
        use: [dev.alternateLinks()],
      }),
    ).toContain("`use` does not have the function that implements it");
    expect(
      await call("middleware.js", "createMiddleware", { ...config, use: [prod.domains()] }),
    ).toBe("no error");
  });

  // Fix round 9 kept production fail-safe (never a reflected host); the release review made it
  // loud: `alternateLinks` with no usable origin and no `domains` (absent or malformed) throws
  // `link_origin` at creation in every build, the production one with the short code.
  it("alternateLinks without a usable origin throws link_origin at creation, in production too", async () => {
    const prod = await builtPlugins();
    const base = { locales: ["en", "de"], defaultLocale: "en" };
    // (the default ports too: the production fail-safe refuses `:80` / `:443`, review R2c M17)
    for (const origin of [
      undefined,
      "x.test",
      "https://x.test/",
      "https://x.test/base",
      "javascript:x",
      "https://x.test:443",
      "http://x.test:80",
    ])
      expect(
        await call("middleware.js", "createMiddleware", {
          ...base,
          use: [prod.alternateLinks(origin === undefined ? undefined : { origin })],
        }),
        String(origin),
      ).toBe("[@comvi/next] `alternateLinks({ origin })` (link_origin).");
    const { createMiddleware } = (await import(path.join(packageRoot, "dist/middleware.js"))) as {
      createMiddleware: (c: unknown) => (r: unknown) => Response;
    };
    const { NextRequest } = await import("next/server");
    const good = createMiddleware({
      ...base,
      use: [prod.alternateLinks({ origin: "https://x.test" })],
    });
    expect(good(new NextRequest("https://x.test/about")).headers.get("link")).toContain(
      "<https://x.test/about>",
    );
    // with domains no origin is needed (each URL is on its locale's configured host)
    expect(
      await call("middleware.js", "createMiddleware", {
        ...base,
        domains: DOMAINS,
        use: [prod.domains(), prod.alternateLinks()],
      }),
    ).toBe("no error");
    const dev = await builtPlugins(".dev");
    expect(
      await call("middleware.dev.js", "createMiddleware", { ...base, use: [dev.alternateLinks()] }),
    ).toContain("`alternateLinks({ origin })` must be the app's origin");
  });

  it("a valid bracketed map passes the build check", async () => {
    duringBuild();
    const config = {
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" }, "/docs/[[...p]]": {} },
    };
    expect(await call("index.server.js", "defineRouting", config)).toBe("no error");
  });

  // Fix S2: production runtime does zero validation work. Counted: every read of the map
  // (a Proxy over `pathnames` and over each page) while `defineRouting` runs.
  it("counted: production runtime reads the map zero times; the build check reads it", async () => {
    const count = { reads: 0 };
    const watch = <T extends object>(o: T): T =>
      new Proxy(o, {
        get: (t, k, r) => (count.reads++, Reflect.get(t, k, r)),
        ownKeys: (t) => (count.reads++, Reflect.ownKeys(t)),
        getOwnPropertyDescriptor: (t, k) => (count.reads++, Reflect.getOwnPropertyDescriptor(t, k)),
      });
    const config = () => ({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: watch({
        "/blog/[s]": watch({ de: "/artikel/[s]" }),
        "/about": watch({ de: "/ueber-uns" }),
      }),
    });
    const { defineRouting } = (await import(path.join(packageRoot, "dist/index.server.js"))) as {
      defineRouting: (c: unknown) => unknown;
    };
    defineRouting(config());
    expect(count.reads).toBe(0);
    duringBuild();
    defineRouting(config());
    expect(count.reads).toBeGreaterThan(0);
  });

  // Fix C6: a raw config passed to the PRODUCTION middleware is not checked; what each of
  // three invalid maps does there is pinned (with `defineRouting`, `next build` fails on all).
  it.each([
    ["a Nuxt-grammar value", { "/blog/[s]": { de: "/x/[[s]]" } }, "segment", "accepted"],
    ["an unsupported key", { "/über": {} }, "key_chars", "accepted"],
    [
      "two pages with one de slug",
      { "/a": { de: "/x" }, "/b": { de: "/x" } },
      "duplicate",
      "accepted",
    ],
  ])(
    "%s: the build fails with %s; the production middleware: %s",
    async (_name, pathnames, code, prod) => {
      const config = { locales: ["en", "de"], defaultLocale: "en", pathnames };
      const atCreation = await call("middleware.js", "createMiddleware", config);
      expect(atCreation === "no error" ? "accepted" : "creation").toBe(prod);
      expect(atCreation).not.toContain(`(${code})`);
      duringBuild();
      expect(await call("index.server.js", "defineRouting", config)).toContain(`(${code})`);
    },
  );

  // The core's round 2: locale codes are checked with the options (`locale_chars`,
  // `locale_case`), during the build like the map.
  it.each([
    ["locale_chars", ["en", "de!"]],
    ["locale_case", ["en", "de", "DE"]],
  ])("the build fails with %s", async (code, locales) => {
    duringBuild();
    const config = { locales, defaultLocale: "en", pathnames: { "/about": { de: "/ueber-uns" } } };
    expect(await call("index.server.js", "defineRouting", config)).toContain(`(${code})`);
  });

  // The core's round 3: the reserved first segment is any case. This map redirected forever.
  it("the build fails on a locale code in another case as a first segment (locale_segment)", async () => {
    duringBuild();
    const config = {
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/a": { en: "/EN/b" }, "/b": { en: "/EN/a" } },
    };
    expect(await call("index.server.js", "defineRouting", config)).toContain("(locale_segment)");
  });
});

// Review R2c M34: the production server `defineRouting` checks during `next build` only off the
// Edge (`NEXT_RUNTIME !== "edge"`, which Next inlines in the middleware build): read here at the
// unit level on the production entry, the two runtimes in one build phase.
describe("the server defineRouting's build-time check reads NEXT_RUNTIME", () => {
  it("nodejs: the code; edge: no check", async () => {
    const bad = { locales: ["en"], defaultLocale: "de" };
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    expect(await call("index.server.js", "defineRouting", bad)).toContain("(default_locale)");
    vi.stubEnv("NEXT_RUNTIME", "edge");
    expect(await call("index.server.js", "defineRouting", bad)).toBe("no error");
  });
});
