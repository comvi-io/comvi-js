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
