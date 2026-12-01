/**
 * Routing contract 2.1 in `@comvi/nuxt`: an unknown `comvi` key is a build error,
 * an allowed key whose release has not come yet throws `later`, `pathnames` is
 * checked by the shared grammar (and throws `later` with `localePrefix: "never"` until
 * lot C1). Layers (5.10): `layers.test.ts`.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (path: string) => `/resolved/${path}` }),
  findPath: vi.fn(async () => undefined),
  addPlugin: vi.fn(),
  addTemplate: vi.fn(),
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: vi.fn(),
  updateTemplates: vi.fn(),
}));

// A pass-through spy on the core's option check: the tests below see what the module hands it.
vi.mock("../src/runtime/_vendor/locale-routing", async (importOriginal) => {
  const core = await importOriginal<typeof import("../src/runtime/_vendor/locale-routing")>();
  return { ...core, checkRoutingOptions: vi.fn(core.checkRoutingOptions) };
});

const nuxtStub = (layers: unknown[] = []) =>
  ({
    hook: vi.fn(),
    options: {
      runtimeConfig: { public: {} },
      srcDir: "/absent-src",
      rootDir: "/absent-root",
      build: { transpile: [] },
      vite: { optimizeDeps: { include: [] } },
      _layers: [{ cwd: "/absent-root", config: {} }, ...layers],
    },
  }) as never;

const setup = async (options: Record<string, unknown>, layers?: unknown[]) => {
  const definition = (await import("../src/module")).default as unknown as {
    setup(options: unknown, nuxt: unknown): Promise<void>;
  };
  return definition.setup(
    { locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC", ...options },
    nuxtStub(layers),
  );
};

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("comvi keys (2.1)", () => {
  it("an unknown key is a build error that names it", async () => {
    await expect(setup({ pathname: {} })).rejects.toThrow(
      "[@comvi/nuxt] `comvi.pathname` is not an option.",
    );
  });

  it("use and detectLocale are not module keys (a function does not serialize)", async () => {
    await expect(setup({ use: [] })).rejects.toThrow("`comvi.use` is not an option.");
    await expect(setup({ detectLocale: () => "en" })).rejects.toThrow(
      "`comvi.detectLocale` is not an option.",
    );
  });

  it("a localePrefix outside the four modes (lot D1: prefix_and_default is one)", async () => {
    await expect(setup({ localePrefix: "sometimes" })).rejects.toThrow(
      '`comvi.localePrefix` must be one of "always", "as-needed", "never", "prefix_and_default".',
    );
  });

  it("prefix_and_default builds (lot D1, 5.11)", async () => {
    await expect(setup({ localePrefix: "prefix_and_default" })).resolves.toBeUndefined();
    await expect(
      setup({ localePrefix: "prefix_and_default", pathnames: { "/about": { de: "/ueber-uns" } } }),
    ).resolves.toBeUndefined();
  });

  it("the D1 keys build (lot D1-Nuxt): their checks are in d1-module.test.ts", async () => {
    await expect(
      setup({
        localePrefixes: { de: "/deutsch" },
        domains: [
          { domain: "example.com", defaultLocale: "en", locales: ["en"] },
          { domain: "example.de", defaultLocale: "de", locales: ["de"] },
        ],
        trustForwardedHost: true,
        alternateLinks: true,
      }),
    ).resolves.toBeUndefined();
  });

  it("pathnames is checked by the shared grammar first", async () => {
    await expect(setup({ pathnames: { "/about/": { de: "/ueber-uns" } } })).rejects.toThrow(
      '[@comvi/nuxt] `pathnames["/about/"]` must not end with "/".',
    );
  });

  it("a valid pathnames builds (lot B)", async () => {
    await expect(setup({ pathnames: { "/about": { de: "/ueber-uns" } } })).resolves.toBeUndefined();
  });

  it('pathnames with localePrefix: "never" builds (lot C1)', async () => {
    await expect(
      setup({ localePrefix: "never", pathnames: { "/about": { de: "/ueber-uns" } } }),
    ).resolves.toBeUndefined();
  });

  it("a layer without an options file builds", async () => {
    dir = mkdtempSync(join(tmpdir(), "comvi-layer-"));
    await expect(setup({}, [{ cwd: dir, config: { rootDir: dir } }])).resolves.toBeUndefined();
  });
});

describe("required options after the layers merge (fix N2)", () => {
  const run = async (options: Record<string, unknown>) => {
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    return definition.setup({ timeZone: "UTC", ...options }, nuxtStub());
  };
  it.each([[undefined], [[]]])("locales %j: a build error (no_locales)", async (locales) => {
    await expect(run({ locales, defaultLocale: "en" })).rejects.toMatchObject({
      code: "no_locales",
      message: expect.stringMatching(/^\[@comvi\/nuxt\] `comvi\.locales` /),
    });
  });
  it('no defaultLocale: a build error (no_default_locale), never a silent "en"', async () => {
    await expect(run({ locales: ["en", "de"] })).rejects.toMatchObject({
      code: "no_default_locale",
      message: expect.stringMatching(/^\[@comvi\/nuxt\] `comvi\.defaultLocale` /),
    });
  });
});

describe("comvi.trailingSlash (5.7, lot D2)", () => {
  it.each([true, false])("%s builds and reaches the runtime config", async (value) => {
    const nuxt = nuxtStub() as unknown as {
      options: { runtimeConfig: { public: { comvi: Record<string, unknown> } } };
    };
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await definition.setup(
      { locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC", trailingSlash: value },
      nuxt,
    );
    expect(nuxt.options.runtimeConfig.public.comvi.trailingSlash).toBe(value);
  });

  it("unset: absent from the runtime config (as written)", async () => {
    const nuxt = nuxtStub() as unknown as {
      options: { runtimeConfig: { public: { comvi: Record<string, unknown> } } };
    };
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await definition.setup({ locales: ["en"], defaultLocale: "en", timeZone: "UTC" }, nuxt);
    expect("trailingSlash" in nuxt.options.runtimeConfig.public.comvi).toBe(false);
  });

  it("anything but a boolean is invalid_value", async () => {
    await expect(setup({ trailingSlash: "yes" })).rejects.toThrow(
      "[@comvi/nuxt] `comvi.trailingSlash` must be one of true, false.",
    );
  });

  it("with router.options.strict: a build error (slash_strict)", async () => {
    const nuxt = nuxtStub() as unknown as { options: Record<string, unknown> };
    nuxt.options.router = { options: { strict: true } };
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await expect(
      definition.setup(
        { locales: ["en"], defaultLocale: "en", timeZone: "UTC", trailingSlash: true },
        nuxt,
      ),
    ).rejects.toThrow(/`comvi.trailingSlash` \(true\) .*router.options.strict/);
  });
});

describe("nuxt generate without trailingSlash: true (fix N8)", () => {
  const run = async (generate: Record<string, unknown>, trailingSlash?: boolean) => {
    const nuxt = nuxtStub() as unknown as { options: Record<string, unknown> };
    Object.assign(nuxt.options, generate);
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await definition.setup(
      { locales: ["en"], defaultLocale: "en", timeZone: "UTC", trailingSlash },
      nuxt,
    );
    const said = warn.mock.calls.filter(([m]) => String(m).includes("plain static host"));
    warn.mockRestore();
    return said.length;
  };
  it.each([
    ["nuxi generate (_generate)", { _generate: true }, undefined, 1],
    ["nuxi generate, false", { _generate: true }, false, 1],
    ["nitro.static", { nitro: { static: true } }, undefined, 1],
    ["generate with true", { _generate: true }, true, 0],
    ["a server build", {}, undefined, 0],
  ] as const)("%s: %s warnings", async (_, generate, slash, count) => {
    expect(await run(generate, slash)).toBe(count);
  });
});

describe("comvi.redirectStatusCode (5.9, lot D2)", () => {
  it.each([301, 302, 303, 307, 308])("%s builds and reaches the runtime config", async (code) => {
    const nuxt = nuxtStub() as unknown as {
      options: { runtimeConfig: { public: { comvi: Record<string, unknown> } } };
    };
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await definition.setup(
      { locales: ["en"], defaultLocale: "en", timeZone: "UTC", redirectStatusCode: code },
      nuxt,
    );
    expect(nuxt.options.runtimeConfig.public.comvi.redirectStatusCode).toBe(code);
  });

  it.each([300, 200, "308"])("%j is invalid_value", async (code) => {
    await expect(setup({ redirectStatusCode: code })).rejects.toThrow(
      "[@comvi/nuxt] `comvi.redirectStatusCode` must be one of 301, 302, 303, 307, 308.",
    );
  });
});

/**
 * `trailingSlash` and `redirectStatusCode` take the normal path: the module hands them to the
 * core's `checkRoutingOptions` like every other key, and an invalid value fails the build with
 * the error that check threw (ONE implementation of the value checks, the core's).
 */
describe("trailingSlash and redirectStatusCode go through the core's check, not a module copy", () => {
  it.each([
    ["trailingSlash", "yes"],
    ["redirectStatusCode", 300],
  ])("an invalid %s is the core's invalid_value", async (key, value) => {
    const { checkRoutingOptions } = await import("../src/runtime/_vendor/locale-routing");
    const check = vi.mocked(checkRoutingOptions);
    check.mockClear();
    const error = await setup({ [key]: value }).catch((e: unknown) => e);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0]![0]).toHaveProperty(key, value);
    expect(check.mock.results[0]!.type).toBe("throw");
    expect(error).toBe(check.mock.results[0]!.value);
    expect(error).toMatchObject({ code: "invalid_value" });
  });
});

describe("locales repeated after layers merge (2.1)", () => {
  it("collapse to one, the first one winning", async () => {
    const nuxt = nuxtStub() as unknown as {
      options: { runtimeConfig: { public: { comvi: Record<string, unknown> } } };
    };
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await definition.setup(
      {
        locales: [{ code: "en", name: "English" }, "de", "en", { code: "de", name: "Layer" }],
        defaultLocale: "en",
        timeZone: "UTC",
      },
      nuxt,
    );
    const { locales, localeObjects } = nuxt.options.runtimeConfig.public.comvi;
    expect(locales).toEqual(["en", "de"]);
    expect(localeObjects).toEqual({ en: { code: "en", name: "English" }, de: { code: "de" } });
  });
});

describe("defaultLocale must be one of locales (review item 10)", () => {
  it("a build error that names it", async () => {
    await expect(setup({ locales: ["de"], defaultLocale: "en" })).rejects.toThrow(
      '[@comvi/nuxt] `comvi.defaultLocale` ("en") must be one of `locales`.',
    );
  });

  it("locale objects count by their code", async () => {
    await expect(
      setup({ locales: [{ code: "de" }, { code: "en" }], defaultLocale: "en" }),
    ).resolves.toBeUndefined();
  });
});

describe("explicitly off is not a later key (review item 11)", () => {
  it.each([
    ["alternateLinks", false],
    ["domains", []],
  ])("%s: %j builds", async (key, value) => {
    await expect(setup({ [key]: value })).resolves.toBeUndefined();
  });

  it.each(["localeCookie", "localeDetection"])("%s: true is rejected", async (key) => {
    await expect(setup({ [key]: true })).rejects.toThrow(`\`comvi.${key}\` must be one of`);
  });
});

describe("runtimeConfig.public.comvi overrides are checked too (review item 12)", () => {
  const withRuntime = async (comvi: Record<string, unknown>) => {
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    const nuxt = nuxtStub() as unknown as { options: { runtimeConfig: { public: object } } };
    nuxt.options.runtimeConfig.public = { comvi };
    return definition.setup({ locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC" }, nuxt);
  };

  it("a redirectOn typo in the runtime override is an error, not root", async () => {
    await expect(withRuntime({ localeDetection: { redirectOn: "typo" } })).rejects.toThrow(
      '[@comvi/nuxt] `runtimeConfig.public.comvi.localeDetection.redirectOn` must be one of "root", "all".',
    );
  });

  it("an unknown top-level field of the override is an error", async () => {
    await expect(withRuntime({ extraPublicField: 1 })).rejects.toThrow(
      "[@comvi/nuxt] `runtimeConfig.public.comvi.extraPublicField` is not an option.",
    );
  });

  it("a valid override builds", async () => {
    await expect(
      withRuntime({ localeDetection: { redirectOn: "all" }, localeCookie: { name: "x" } }),
    ).resolves.toBeUndefined();
  });
});

describe("the runtime-config override accepts prefix_and_default (D1 integration)", () => {
  // The check passes it (it threw `later` before the integration); the mode the module writes is
  // `comvi.localePrefix`, as for every mode: the route table is built from it at build time.
  it("builds; the module's own mode is the one written", async () => {
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    const nuxt = nuxtStub() as unknown as {
      options: { runtimeConfig: { public: { comvi?: Record<string, unknown> } } };
    };
    nuxt.options.runtimeConfig.public = { comvi: { localePrefix: "prefix_and_default" } };
    await expect(
      definition.setup({ locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC" }, nuxt),
    ).resolves.toBeUndefined();
    expect(nuxt.options.runtimeConfig.public.comvi!.localePrefix).toBe("as-needed");
  });
});
