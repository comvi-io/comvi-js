/**
 * Routing contract 5.10, layers (lot D2): `comvi.i18n` is looked up in `nuxt.options._layers`
 * in Nuxt's order (the app first); the first layer that has it wins, factories are not merged.
 * `comvi` options from layers reach the module merged by Nuxt (`defu`: the app's value first,
 * arrays concatenated, objects merged key by key); a list or a map set in two layers would be a
 * value neither layer wrote, so the module refuses it by the layers' names: a list
 * (`locales`, `domains`) comes from one layer, a map (`pathnames`, `localePrefixes`) is merged
 * by key with no key in two layers.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const templates = new Map<string, () => string | Promise<string>>();
vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: () => ({ resolve: (path: string) => `/resolved/${path}` }),
  // Nuxt's own lookup, as far as the module uses it: a file with an extension it resolves.
  findPath: vi.fn(async (specifier: string, o: { cwd: string }) => {
    for (const ext of [".ts", ".mts", ".js", ".mjs"]) {
      const file = join(o.cwd, specifier + ext);
      if (existsSync(file)) return file;
    }
    return undefined;
  }),
  addPlugin: vi.fn(),
  addTemplate: vi.fn((t: { filename: string; getContents: () => string }) =>
    templates.set(t.filename, t.getContents),
  ),
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: vi.fn(),
  updateTemplates: vi.fn(),
}));

let root: string | undefined;
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
  templates.clear();
});

/** A layer directory with `srcDir` (`app/`), optionally its own `comvi.i18n.ts`. */
function layer(name: string, file: boolean, comvi?: Record<string, unknown>) {
  root ??= mkdtempSync(join(tmpdir(), "comvi-layers-"));
  const dir = join(root, name);
  mkdirSync(join(dir, "app"), { recursive: true });
  if (file) writeFileSync(join(dir, "app", "comvi.i18n.ts"), "export default () => ({})\n");
  return {
    cwd: dir,
    config: { rootDir: dir, srcDir: join(dir, "app"), ...(comvi ? { comvi } : {}) },
  };
}

async function setup(layers: ReturnType<typeof layer>[], options: Record<string, unknown> = {}) {
  const definition = (await import("../src/module")).default as unknown as {
    setup(options: unknown, nuxt: unknown): Promise<void>;
  };
  const [app] = layers;
  await definition.setup(
    { locales: ["en", "de"], defaultLocale: "en", timeZone: "UTC", ...options },
    {
      hook: vi.fn(),
      options: {
        runtimeConfig: { public: {} },
        srcDir: app!.config.srcDir,
        rootDir: app!.config.rootDir,
        build: { transpile: [] },
        vite: { optimizeDeps: { include: [] } },
        _layers: layers,
      },
    },
  );
  return String(await templates.get("comvi.options.mjs")!());
}

/** The routing options the module baked from the merged options (`#build/comvi.routing`). */
async function baked(): Promise<Record<string, any>> {
  const text = String(await templates.get("comvi.routing.mjs")!());
  return JSON.parse(text.slice(text.indexOf("=") + 1).replace(/;\s*$/, ""));
}

describe("comvi.i18n in layers: the first one found wins", () => {
  it("the app's own file wins over a layer's", async () => {
    const out = await setup([layer("app", true), layer("base", true)]);
    expect(out).toContain(join(root!, "app", "app", "comvi.i18n.ts"));
    expect(out).not.toContain(join(root!, "base"));
  });

  it("without one in the app, the first layer that has it, in Nuxt's order", async () => {
    const out = await setup([
      layer("app", false),
      layer("ui", false),
      layer("base", true),
      layer("deeper", true),
    ]);
    expect(out).toContain(join(root!, "base", "app", "comvi.i18n.ts"));
    expect(out).not.toContain(join(root!, "deeper"));
  });

  it("factories are not merged: the template imports one file", async () => {
    const out = await setup([layer("app", true), layer("base", true)]);
    expect(out.match(/^import /gm)).toHaveLength(1);
  });

  it("a layer whose file sits at its root (srcDir = rootDir, Nuxt 3) is found", async () => {
    const base = layer("base", false);
    writeFileSync(join(base.cwd, "comvi.i18n.ts"), "export default () => ({})\n");
    const out = await setup([
      layer("app", false),
      { cwd: base.cwd, config: { rootDir: base.cwd } } as never,
    ]);
    expect(out).toContain(join(root!, "base", "comvi.i18n.ts"));
  });

  it("none anywhere: the app runs without a factory", async () => {
    expect(await setup([layer("app", false), layer("base", false)])).toContain(
      "export const options = () => ({});",
    );
  });

  it("an explicit comvi.i18nModule is the app's, not looked up in layers", async () => {
    const app = layer("app", false);
    writeFileSync(join(app.config.srcDir, "mine.ts"), "export default () => ({})\n");
    const out = await setup([app, layer("base", true)], { i18nModule: "./mine" });
    expect(out).toContain(join(root!, "app", "app", "mine.ts"));
  });
});

/**
 * Every array-valued option (dotted path) and a value for it: Nuxt's merge CONCATENATES arrays
 * from two layers (fix round S1). `layers-arrays.test-d.ts` checks this list against the type.
 */
export const ARRAY_OPTIONS = [
  "locales",
  "fallbackLocale",
  "namespaces",
  "localeDetection.order",
  // lot D1 (5.4): one layer's domains, never a concatenation of two
  "domains",
] as const;
const ARRAY_VALUES: Record<(typeof ARRAY_OPTIONS)[number], unknown> = {
  locales: ["en", "de"],
  fallbackLocale: ["en"],
  namespaces: ["default", "admin"],
  "localeDetection.order": ["cookie"],
  domains: [{ domain: "example.com", defaultLocale: "en", locales: ["en", "de"] }],
};
const nested = (path: string, value: unknown): Record<string, unknown> => {
  const [head, ...rest] = path.split(".");
  return { [head!]: rest.length ? nested(rest.join("."), value) : value };
};

describe("comvi options from two layers", () => {
  it.each(ARRAY_OPTIONS)("%s (an array) set in two layers: layer_merge", async (path) => {
    const value = ARRAY_VALUES[path];
    await expect(
      setup([layer("app", false, nested(path, value)), layer("base", false, nested(path, value))]),
    ).rejects.toThrow(
      new RegExp(
        `^\\[@comvi/nuxt\\] \`comvi\\.${path.replace(".", "\\.")}\` is set in more than one layer`,
      ),
    );
  });

  it("an array an unknown future option would have is caught too (the walk, not a list)", async () => {
    // `domains` is a later key; its array from two layers is refused before anything reads it.
    await expect(
      setup([layer("app", false, { domains: [] }), layer("base", false, { domains: [] })]),
    ).rejects.toThrow(/`comvi\.domains` is set in more than one layer/);
  });

  it("one layer's array beside another layer's other options builds, with both", async () => {
    await expect(
      setup(
        [
          layer("app", false, { localeDetection: { order: ["cookie"] } }),
          layer("base", false, { localeDetection: { redirectOn: "all" } }),
        ],
        // as Nuxt merges them
        { localeDetection: { order: ["cookie"], redirectOn: "all" } },
      ),
    ).resolves.toBeDefined();
    expect((await baked()).localeDetection).toMatchObject({ order: ["cookie"], redirectOn: "all" });
  });

  it.each(["locales", "domains"])(
    "%s set in two layers: a build error naming both",
    async (key) => {
      const value = key === "locales" ? ["en", "de"] : [];
      await expect(
        setup([layer("app", false, { [key]: value }), layer("base", false, { [key]: value })]),
      ).rejects.toThrow(
        new RegExp(
          `^\\[@comvi/nuxt\\] \`comvi\\.${key}\` is set in more than one layer, .* \\(.*app, .*base\\)`,
        ),
      );
    },
  );

  it("pathnames: keys merge across layers; one key in two layers is a build error", async () => {
    await expect(
      setup(
        [
          layer("app", false, { pathnames: { "/about": { de: "/ueber-uns" } } }),
          layer("base", false, { pathnames: { "/layered": { de: "/geschichtet" } } }),
        ],
        { pathnames: { "/about": { de: "/ueber-uns" }, "/layered": { de: "/geschichtet" } } },
      ),
    ).resolves.toBeDefined();
    // the merged map selects the map's runtime
    expect(String(await templates.get("comvi.pathnames.mjs")!())).toContain("with-map");
    await expect(
      setup([
        layer("app", false, { pathnames: { "/about": { de: "/ueber-uns" } } }),
        layer("base", false, { pathnames: { "/about": { fr: "/a-propos" } } }),
      ]),
    ).rejects.toThrow(
      /^\[@comvi\/nuxt\] `comvi\.pathnames\["\/about"\]` is set in more than one layer, .* \(.*app, .*base\)/,
    );
  });

  it("localePrefixes (lot D1, 5.6): keys merge across layers; one key in two layers is a build error", async () => {
    // Nuxt has merged the two layers' maps into the options (defu, key by key).
    await expect(
      setup(
        [
          layer("app", false, { localePrefixes: { de: "/deutsch" } }),
          layer("base", false, { localePrefixes: { en: "/english" } }),
        ],
        { localePrefixes: { de: "/deutsch", en: "/english" } },
      ),
    ).resolves.toBeDefined();
    expect((await baked()).localePrefixes).toEqual({ de: "/deutsch", en: "/english" });
    await expect(
      setup(
        [
          layer("app", false, { localePrefixes: { de: "/deutsch" } }),
          layer("base", false, { localePrefixes: { de: "/germanic" } }),
        ],
        { localePrefixes: { de: "/deutsch" } },
      ),
    ).rejects.toThrow(
      /^\[@comvi\/nuxt\] `comvi\.localePrefixes\["de"\]` is set in more than one layer, .* \(.*app, .*base\)/,
    );
  });

  it("a scalar set in a layer only builds (Nuxt's merge: the app's value first)", async () => {
    await expect(
      setup(
        [
          layer("app", false),
          layer("base", false, { trailingSlash: true, redirectStatusCode: 308 }),
        ],
        { trailingSlash: true, redirectStatusCode: 308 },
      ),
    ).resolves.toBeDefined();
    expect(await baked()).toMatchObject({ trailingSlash: true, redirectStatusCode: 308 });
  });
});
