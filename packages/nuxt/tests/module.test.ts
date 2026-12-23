import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";

type NuxtTemplateStub = { filename: string; write?: boolean; getContents: () => string };
type ResolvedTemplateStub = { filename: string; dst: string };

const nuxtKitMocks = {
  createResolver: vi.fn(),
  findPath: vi.fn(),
  addPlugin: vi.fn(),
  addTemplate: vi.fn<(template: NuxtTemplateStub) => ResolvedTemplateStub>(),
  addImports: vi.fn(),
  addComponent: vi.fn(),
  addServerImports: vi.fn(),
  addServerPlugin: vi.fn(),
  addRouteMiddleware: vi.fn(),
  extendPages: vi.fn(),
  updateTemplates: vi.fn(),
};

let extendPagesHandler: ((pages: NuxtPage[]) => void) | undefined;

/**
 * The `comvi.setup` near-miss probe READS srcDir and rootDir, so every case
 * that expects no warning needs those reads to fail. A unique path under
 * os.tmpdir() is absent by construction — unlike "/app", which a container
 * could genuinely have — and the one case that wants the warning points srcDir
 * at a real tree instead.
 */
const ABSENT_ROOT_DIR = join(tmpdir(), `comvi-nuxt-module-absent-${process.pid}`);
const ABSENT_SRC_DIR = join(ABSENT_ROOT_DIR, "src");

vi.mock("@nuxt/kit", () => ({
  defineNuxtModule: (definition: unknown) => definition,
  createResolver: (...args: unknown[]) => nuxtKitMocks.createResolver(...args),
  findPath: (...args: unknown[]) => nuxtKitMocks.findPath(...args),
  addPlugin: (...args: unknown[]) => nuxtKitMocks.addPlugin(...args),
  addTemplate: (template: NuxtTemplateStub) => nuxtKitMocks.addTemplate(template),
  addImports: (...args: unknown[]) => nuxtKitMocks.addImports(...args),
  addComponent: (...args: unknown[]) => nuxtKitMocks.addComponent(...args),
  addServerImports: (...args: unknown[]) => nuxtKitMocks.addServerImports(...args),
  addServerPlugin: (...args: unknown[]) => nuxtKitMocks.addServerPlugin(...args),
  addRouteMiddleware: (...args: unknown[]) => nuxtKitMocks.addRouteMiddleware(...args),
  extendPages: (handler: (pages: NuxtPage[]) => void) => {
    extendPagesHandler = handler;
    nuxtKitMocks.extendPages(handler);
  },
  updateTemplates: (...args: unknown[]) => nuxtKitMocks.updateTemplates(...args),
}));

function createNuxtStub() {
  return {
    // The module registers the generated `types/comvi-i18n.ts` as a tsconfig
    // reference through `prepare:types`; the payload handler is invoked by the
    // cases that assert on it.
    hook: vi.fn(),
    options: {
      runtimeConfig: {
        public: {},
        comvi: {},
      },
      appConfig: {},
      srcDir: ABSENT_SRC_DIR,
      rootDir: ABSENT_ROOT_DIR,
      build: {
        transpile: [] as string[],
      },
      vite: {
        optimizeDeps: {
          include: [] as string[],
        },
      },
    },
  } as any;
}

/** The module definition; its `setup` gets the one required option unless a test sets it. */
async function importModule() {
  vi.resetModules();
  const definition = (await import("../src/module")).default as any;
  return {
    ...definition,
    setup: (options: Record<string, unknown>, nuxt: unknown) =>
      definition.setup({ timeZone: "UTC", ...options }, nuxt),
  };
}

/** Templates are looked up by filename; their registration order is not a contract. */
function template(filename: string) {
  return nuxtKitMocks.addTemplate.mock.calls.find(
    ([candidate]) => candidate.filename === filename,
  )?.[0];
}

const optionsTemplateContents = () => template("comvi.options.mjs")?.getContents();

/** The routing options the module baked into `#build/comvi.routing`. */
const baked = (): Record<string, any> => {
  const text = String(template("comvi.routing.mjs")!.getContents());
  return JSON.parse(text.slice(text.indexOf("=") + 1).replace(/;\s*$/, ""));
};

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

describe("nuxt module setup", () => {
  beforeEach(() => {
    extendPagesHandler = undefined;
    nuxtKitMocks.createResolver.mockReset();
    nuxtKitMocks.findPath.mockReset();
    nuxtKitMocks.addPlugin.mockReset();
    nuxtKitMocks.addTemplate.mockReset();
    nuxtKitMocks.addImports.mockReset();
    nuxtKitMocks.addComponent.mockReset();
    nuxtKitMocks.addServerImports.mockReset();
    nuxtKitMocks.addServerPlugin.mockReset();
    nuxtKitMocks.addRouteMiddleware.mockReset();
    nuxtKitMocks.extendPages.mockReset();
    nuxtKitMocks.createResolver.mockReturnValue({
      resolve: (id: string) => `/resolved/${id}`,
    });
    nuxtKitMocks.findPath.mockResolvedValue(null);
    // `addTemplate` RESOLVES a template, and the module reads `.dst` off the
    // type-check template to register it as a tsconfig reference.
    nuxtKitMocks.addTemplate.mockImplementation((candidate) => ({
      filename: candidate.filename,
      dst: `/build/${candidate.filename}`,
    }));
  });

  // The server utilities run in the Nitro build, where `#build/*` is refused:
  // an app whose `server/api` route called `useTranslation(event)` failed
  // `nuxt build`. `test-apps/nuxt4/server/api/translate.get.ts` is that route.

  it("transpiles the runtime and pre-bundles the wrapper packages", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

    expect(nuxt.options.build.transpile).toContain("/resolved/./runtime");
    expect(nuxt.options.build.transpile).toContain("@comvi/vue");
    expect(nuxt.options.build.transpile).toContain("@comvi/core");
    expect(nuxt.options.vite.optimizeDeps.include).toEqual(
      expect.arrayContaining(["@comvi/vue", "@comvi/core"]),
    );
  });

  it("stays quiet when locales are configured", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("bakes the routing options the module resolved, nothing undefined", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        head: false,
        localeCookie: { name: "module_locale", maxAge: 60 },
      },
      nuxt,
    );

    expect(baked()).toEqual({
      locales: ["en", "de"],
      localeObjects: { en: { code: "en" }, de: { code: "de" } },
      defaultLocale: "en",
      localePrefix: "as-needed",
      head: false,
      localeCookie: { name: "module_locale", maxAge: 60, secure: true, sameSite: "lax" },
      localeDetection: { order: ["query", "cookie", "accept-language"], redirectOn: "root" },
    });
  });

  it("keeps the app's own vite configuration while pre-bundling the wrappers", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();
    nuxt.options.vite = {
      server: { hmr: false },
      optimizeDeps: { include: ["existing-dep"] },
    };

    await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

    expect(nuxt.options.vite.server).toEqual({ hmr: false });
    expect(nuxt.options.vite.optimizeDeps.include).toEqual([
      "existing-dep",
      "@comvi/vue",
      "@comvi/core",
    ]);
  });

  it("creates the vite pre-bundle entry when the app declares no vite config", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();
    nuxt.options.vite = undefined;

    await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

    expect(nuxt.options.vite.optimizeDeps.include).toEqual(["@comvi/vue", "@comvi/core"]);
  });

  it("prefixes non-default locales when localePrefix is left unset", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup({ locales: ["en", "de"], defaultLocale: "en" }, nuxt);

    const pages: NuxtPage[] = [{ name: "index", path: "/" }];
    extendPagesHandler!(pages);

    expect(pages.map((page) => page.path)).toEqual(["/", "/de"]);
  });

  describe("review R2d S6: a page with a `locale` parameter is a build error naming it", () => {
    const run = async (options: Record<string, unknown>, pages: NuxtPage[]) => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      await moduleDefinition.setup(
        { locales: ["en", "de"], defaultLocale: "en", ...options },
        nuxt,
      );
      try {
        extendPagesHandler!(pages);
      } catch (error) {
        return error as Error & { code?: string };
      }
      return undefined;
    };
    it.each([
      [{}, { name: "blog", path: "/:locale/blog" }, '"/:locale/blog"'],
      [{ localePrefix: "always" }, { name: "x", path: "/:locale" }, '"/:locale"'],
      [{ localePrefix: "never" }, { name: "x", path: "/x/:locale()" }, '"/x/:locale()"'],
      [
        {},
        { name: "blog", path: "/blog", file: "/app/pages/[locale]/blog.vue" },
        "pages/[locale]/blog.vue",
      ],
      [
        {},
        {
          name: "s",
          path: "/settings",
          children: [{ name: "s-l", path: ":locale()", file: "/app/pages/settings/[locale].vue" }],
        },
        "pages/settings/[locale].vue",
      ],
    ])("%j %j", async (options, page, named) => {
      const error = await run(options, [{ name: "index", path: "/" }, page as NuxtPage]);
      expect(error?.code).toBe("locale_page");
      expect(error?.message).toContain(named);
    });
  });

  it("does not remove routes that only start with ':locale' (e.g. :localeId)", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "as-needed",
      },
      nuxt,
    );

    const pages: NuxtPage[] = [{ name: "profile", path: "/:localeId/profile" }];

    extendPagesHandler!(pages);

    const paths = pages.map((page) => page.path);
    expect(paths).toEqual(["/:localeId/profile", "/de/:localeId/profile"]);
  });

  /**
   * Route generation for aliases and redirects, through the real `extendPages`
   * hook. A clone that keeps its source's unprefixed alias re-opens the
   * unlocalized URL (under `localePrefix: "always"` that URL is supposed to be
   * gone), and an unprefixed redirect drops the visitor out of their locale.
   */
  describe("localeCookie and localeDetection, the shared vocabulary", () => {
    const setupWith = async (options: Record<string, unknown>, dev = false) => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      nuxt.options.dev = dev;
      await moduleDefinition.setup(
        { locales: ["en", "de"], defaultLocale: "en", ...options },
        nuxt,
      );
      return baked();
    };

    it("resolves every localeCookie attribute into runtime config", async () => {
      const comvi = await setupWith({
        localeCookie: {
          name: "LANG",
          maxAge: 600,
          secure: false,
          sameSite: "strict",
          domain: ".example.com",
        },
      });

      expect(comvi.localeCookie).toEqual({
        name: "LANG",
        maxAge: 600,
        secure: false,
        sameSite: "strict",
        domain: ".example.com",
      });
    });

    it("reads a localeCookie string as the cookie name", async () => {
      const comvi = await setupWith({ localeCookie: "LANG" });

      expect(comvi.localeCookie).toEqual({
        name: "LANG",
        maxAge: 31536000,
        secure: true,
        sameSite: "lax",
      });
    });

    it("turns persistence off with localeCookie: false and keeps detection on", async () => {
      const comvi = await setupWith({ localeCookie: false });

      expect(comvi.localeCookie).toBe(false);
      expect(comvi.localeDetection).toEqual({
        order: ["query", "cookie", "accept-language"],
        redirectOn: "root",
      });
    });

    it("carries order, queryParam and headerName, and nothing unset", async () => {
      const comvi = await setupWith({
        localeDetection: {
          order: ["header", "cookie"],
          queryParam: "lang",
          headerName: "x-locale",
        },
      });

      expect(comvi.localeDetection).toEqual({
        order: ["header", "cookie"],
        redirectOn: "root",
        queryParam: "lang",
        headerName: "x-locale",
      });
    });

    it("turns detection off with localeDetection: false and keeps the cookie", async () => {
      const comvi = await setupWith({ localeDetection: false });

      expect(comvi.localeDetection).toBe(false);
      expect(comvi.localeCookie).toMatchObject({ name: "comvi_locale" });
    });

    it("names the cookie comvi_locale, the name @comvi/core/plugins' detect() and persist() use", async () => {
      const { LOCALE_KEY } = await import("@comvi/core/plugins");
      const comvi = await setupWith({});

      expect(comvi.localeCookie).toMatchObject({ name: LOCALE_KEY });
      expect(LOCALE_KEY).toBe("comvi_locale");
    });

    it("keeps nuxt-i18n's cookie with localeCookie: { name: 'i18n_locale' }", async () => {
      const comvi = await setupWith({ localeCookie: { name: "i18n_locale" } });

      expect(comvi.localeCookie).toMatchObject({ name: "i18n_locale" });
    });

    it("copies resolveAcceptLanguage into #build/comvi.detection as source", async () => {
      await setupWith({
        localeDetection: {
          resolveAcceptLanguage: (header: string, locales: readonly string[]) =>
            locales.find((locale) => header.startsWith(locale)),
        },
      });

      const contents = template("comvi.detection.mjs")?.getContents() ?? "";
      const run = new Function(
        `${contents.replace("export const", "const")}; return resolveAcceptLanguage;`,
      )() as (header: string, locales: string[]) => string | undefined;
      expect(run("de-AT", ["en", "de"])).toBe("de");
    });

    it("copies a method-shorthand resolveAcceptLanguage too", async () => {
      await setupWith({
        localeDetection: {
          resolveAcceptLanguage(header: string) {
            return header === "x" ? "de" : undefined;
          },
        },
      });

      const contents = template("comvi.detection.mjs")?.getContents() ?? "";
      const run = new Function(
        `${contents.replace("export const", "const")}; return resolveAcceptLanguage;`,
      )() as (header: string) => string | undefined;
      expect(run("x")).toBe("de");
    });

    it("exports no resolver when the app set none", async () => {
      await setupWith({});

      expect(template("comvi.detection.mjs")?.getContents()).toBe(
        "export const resolveAcceptLanguage = undefined;\n",
      );
    });

    it("refuses a resolver it cannot copy, by name", async () => {
      const resolver = ((header: string) => header).bind(null);

      await setupWith({ localeDetection: { resolveAcceptLanguage: resolver } });

      expect(() => template("comvi.detection.mjs")?.getContents()).toThrow(
        "[@comvi/nuxt] `localeDetection.resolveAcceptLanguage` could not be copied into the build.",
      );
    });

    it("refuses a resolver whose source is not valid JavaScript", async () => {
      const resolver = (header: string) => header;
      const toString = vi
        .spyOn(Function.prototype, "toString")
        .mockImplementation(() => "(header => ) garbage {");

      try {
        await setupWith({ localeDetection: { resolveAcceptLanguage: resolver } });
        expect(() => template("comvi.detection.mjs")?.getContents()).toThrow(
          "[@comvi/nuxt] `localeDetection.resolveAcceptLanguage` could not be copied into the build.",
        );
      } finally {
        toString.mockRestore();
      }
    });
  });

  describe("0.5 has no aliases: a removed key fails setup, naming its replacement", () => {
    const setupFails = async (
      options: Record<string, unknown>,
      runtime?: Record<string, unknown>,
    ) => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      if (runtime) nuxt.options.runtimeConfig.public.comvi = runtime;
      return moduleDefinition.setup({ locales: ["en"], defaultLocale: "en", ...options }, nuxt);
    };

    it.each([
      [
        { detectBrowserLanguage: { cookieName: "x" } },
        undefined,
        "[@comvi/nuxt] `comvi.detectBrowserLanguage` is not an option: use `localeCookie` and `localeDetection`.",
      ],
      [
        { detectBrowserLanguage: false },
        undefined,
        "[@comvi/nuxt] `comvi.detectBrowserLanguage` is not an option: use `localeCookie` and `localeDetection`.",
      ],
      [
        { fallbackLanguage: "en" },
        undefined,
        "[@comvi/nuxt] `comvi.fallbackLanguage` is not an option: use `fallbackLocale`.",
      ],
      [
        { locales: ["en", { code: "de", iso: "de-DE" }] },
        undefined,
        "[@comvi/nuxt] `comvi.locales[1].iso` is not an option: use `comvi.locales[1].language`.",
      ],
      [
        { localeDetection: { cookieName: "x" } },
        undefined,
        "[@comvi/nuxt] `comvi.localeDetection.cookieName` is not an option: use `comvi.localeCookie.name`.",
      ],
      [
        { localeCookie: { cookieMaxAge: 60 } },
        undefined,
        "[@comvi/nuxt] `comvi.localeCookie.cookieMaxAge` is not an option: use `comvi.localeCookie.maxAge`.",
      ],
      [
        { localeDetection: { redirectOnFirstVisit: false } },
        undefined,
        "[@comvi/nuxt] `comvi.localeDetection.redirectOnFirstVisit` is not an option.",
      ],
    ])("%j %j", async (options, runtime, message) => {
      await expect(setupFails(options, runtime)).rejects.toThrow(message);
    });
  });

  it("writes exactly what the shared normalizeRoutingOptions decides for the same input", async () => {
    const { normalizeRoutingOptions } = await import("../src/runtime/_vendor/locale-routing");
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();
    const input = {
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "always" as const,
      localeCookie: { maxAge: 60 },
      localeDetection: { queryParam: "lang" },
    };

    await moduleDefinition.setup(input, nuxt);

    const { locales, defaultLocale, localePrefix, localeCookie, localeDetection } = baked();
    // `pathnames` does not travel in runtime config (routing contract 4.4): it is not here.
    const { pathnames: _, ...shared } = normalizeRoutingOptions(input);
    expect({ locales, defaultLocale, localePrefix, localeCookie, localeDetection }).toEqual(shared);
  });

  describe("cloned aliases and redirects", () => {
    const localizedPages = async (
      pages: NuxtPage[],
      localePrefix: "always" | "as-needed" | "prefix-and-default" = "as-needed",
    ) => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      await moduleDefinition.setup(
        { locales: ["en", "de"], defaultLocale: "en", localePrefix },
        nuxt,
      );
      extendPagesHandler!(pages);
      return pages;
    };

    const byName = (pages: NuxtPage[], name: string) => pages.find((page) => page.name === name);

    it("localizes an array of internal absolute aliases", async () => {
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", alias: ["/old", "/archive"] },
      ]);

      expect(byName(pages, "legacy___de")?.alias).toEqual(["/de/old", "/de/archive"]);
      // The source page keeps its own, unprefixed aliases.
      expect(byName(pages, "legacy")?.alias).toEqual(["/old", "/archive"]);
    });

    it("localizes a single string alias and the root alias", async () => {
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", alias: "/old" },
        { name: "home", path: "/home", alias: "/" },
      ]);

      expect(byName(pages, "legacy___de")?.alias).toBe("/de/old");
      expect(byName(pages, "home___de")?.alias).toBe("/de");
    });

    it("does not double-prefix an alias that already carries a locale prefix", async () => {
      // A hand-written `alias: "/de/already"` would otherwise clone to
      // `/en/de/already`. next strips an existing prefix before adding one.
      const pages = await localizedPages(
        [{ name: "legacy", path: "/legacy", alias: ["/de/already", "/en", "/enter"] }],
        "always",
      );

      expect(byName(pages, "legacy___en")?.alias).toEqual(["/en/already", "/en", "/en/enter"]);
      expect(byName(pages, "legacy___de")?.alias).toEqual(["/de/already", "/de", "/de/enter"]);
    });

    it("leaves an external or protocol-relative alias alone", async () => {
      const pages = await localizedPages([
        {
          name: "legacy",
          path: "/legacy",
          alias: ["https://example.com/old", "//cdn.example.com/old", "/old"],
        },
      ]);

      expect(byName(pages, "legacy___de")?.alias).toEqual([
        "https://example.com/old",
        "//cdn.example.com/old",
        "/de/old",
      ]);
    });

    it("keeps a child alias relative, like the child path", async () => {
      const pages = await localizedPages([
        {
          name: "dashboard",
          path: "/dashboard",
          children: [{ name: "dashboard-settings", path: "settings", alias: "preferences" }],
        },
      ]);

      expect(byName(pages, "dashboard___de")?.children?.[0]?.alias).toBe("preferences");
    });

    it("localizes a string redirect", async () => {
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", redirect: "/new" },
        { name: "root", path: "/root", redirect: "/" },
      ]);

      expect(byName(pages, "legacy___de")?.redirect).toBe("/de/new");
      expect(byName(pages, "root___de")?.redirect).toBe("/de");
    });

    it("does not double-prefix a redirect that already carries a locale prefix", async () => {
      // Same defect class as the alias case, and the same answer: the target is
      // re-prefixed for this locale. Leaving `/en/de/new` behind is what no
      // author can have meant.
      const pages = await localizedPages(
        [
          { name: "legacy", path: "/legacy", redirect: "/de/new" },
          { name: "object", path: "/object", redirect: { path: "/de/new", query: { a: "1" } } },
        ],
        "always",
      );

      expect(byName(pages, "legacy___en")?.redirect).toBe("/en/new");
      expect(byName(pages, "object___en")?.redirect).toEqual({
        path: "/en/new",
        query: { a: "1" },
      });
    });

    it.each(["always", "as-needed", "prefix-and-default"] as const)(
      "keeps the query and fragment of a redirect while re-prefixing its path (%s)",
      async (mode) => {
        const targets = [
          "/de?plan=pro#billing",
          "/de?plan=pro",
          "/de#billing",
          "/?plan=pro",
          "/de/pricing?plan=pro#billing",
          "/pricing#billing",
        ];
        const pages = await localizedPages(
          [
            ...targets.map((redirect, i) => ({ name: `s${i}`, path: `/s${i}`, redirect })),
            { name: "object", path: "/object", redirect: { path: "/de?plan=pro#billing" } },
          ],
          mode,
        );

        for (const locale of ["en", "de"]) {
          const clone = (name: string) => byName(pages, `${name}___${locale}`);
          // as-needed clones only the prefixed locale
          if (!clone("s0")) continue;
          expect(targets.map((_, i) => clone(`s${i}`)?.redirect)).toEqual([
            `/${locale}?plan=pro#billing`,
            `/${locale}?plan=pro`,
            `/${locale}#billing`,
            `/${locale}?plan=pro`,
            `/${locale}/pricing?plan=pro#billing`,
            `/${locale}/pricing#billing`,
          ]);
          expect(clone("object")?.redirect).toEqual({ path: `/${locale}?plan=pro#billing` });
        }
        expect(byName(pages, "s0___de")).toBeDefined();
      },
    );

    it("leaves an external string redirect alone", async () => {
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", redirect: "https://example.com/new" },
      ]);

      expect(byName(pages, "legacy___de")?.redirect).toBe("https://example.com/new");
    });

    it("localizes the path of a route-location redirect and keeps its query and hash", async () => {
      const pages = await localizedPages([
        {
          name: "legacy",
          path: "/legacy",
          redirect: { path: "/new", query: { from: "legacy" }, hash: "#top" },
        },
      ]);

      expect(byName(pages, "legacy___de")?.redirect).toEqual({
        path: "/de/new",
        query: { from: "legacy" },
        hash: "#top",
      });
    });

    it("retargets a name-based redirect at the cloned route of the same locale", async () => {
      // A name-based redirect is the one form that MUST be rewritten: under
      // `localePrefix: "always"` the unprefixed record it names is removed, so
      // leaving the plain name behind would resolve to nothing. The clone's own
      // names carry the `___<locale>` suffix, so the redirect follows them —
      // including a child name.
      const pages = await localizedPages(
        [
          { name: "legacy", path: "/legacy", redirect: { name: "target" } },
          { name: "legacy-child", path: "/legacy-child", redirect: { name: "dashboard-settings" } },
          { name: "target", path: "/target" },
          {
            name: "dashboard",
            path: "/dashboard",
            children: [{ name: "dashboard-settings", path: "settings" }],
          },
        ],
        "always",
      );

      expect(byName(pages, "legacy___de")?.redirect).toEqual({ name: "target___de" });
      expect(byName(pages, "legacy-child___de")?.redirect).toEqual({
        name: "dashboard-settings___de",
      });
    });

    it("leaves a name-based redirect alone when no cloned page defines that name", async () => {
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", redirect: { name: "somewhere-else" } },
      ]);

      expect(byName(pages, "legacy___de")?.redirect).toEqual({ name: "somewhere-else" });
    });

    it("leaves a function redirect alone", async () => {
      // Nuxt types `redirect` as a route location, but vue-router accepts a
      // function at runtime and a user config can carry one; it decides the
      // target itself, so the module must not touch it.
      const redirect = () => "/new";
      const pages = await localizedPages([
        { name: "legacy", path: "/legacy", redirect: redirect as unknown as NuxtPage["redirect"] },
      ]);

      expect(byName(pages, "legacy___de")?.redirect).toBe(redirect);
    });

    it("leaves no unprefixed alias behind under localePrefix always", async () => {
      const pages = await localizedPages(
        [
          { name: "legacy", path: "/legacy", alias: ["/old", "/archive"] },
          { name: "home", path: "/", alias: "/start" },
        ],
        "always",
      );

      const aliases = pages.flatMap((page) =>
        page.alias === undefined ? [] : [page.alias].flat(),
      );

      expect(aliases.length).toBe(6);
      expect(aliases.filter((alias) => /^\/(en|de)(\/|$)/.test(alias))).toEqual(aliases);
    });
  });

  it("keeps relative child paths when cloning localized nested routes", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "as-needed",
      },
      nuxt,
    );

    const pages: NuxtPage[] = [
      {
        name: "dashboard",
        path: "/dashboard",
        children: [
          {
            name: "dashboard-settings",
            path: "settings",
          },
        ],
      },
    ];

    extendPagesHandler!(pages);

    const localizedParent = pages.find((page) => page.name === "dashboard___de");
    expect(localizedParent?.path).toBe("/de/dashboard");
    expect(localizedParent?.children?.[0]?.path).toBe("settings");
    expect(localizedParent?.children?.[0]?.name).toBe("dashboard-settings___de");
  });

  it("keeps only localized routes in always mode", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "always",
      },
      nuxt,
    );

    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about" },
    ];

    extendPagesHandler!(pages);
    const paths = pages.map((page) => page.path);

    expect(paths).toEqual(["/en", "/en/about", "/de", "/de/about"]);
  });

  it("never without a map: the pages stay as they are (only the build checks run)", async () => {
    const moduleDefinition = await importModule();
    const nuxt = createNuxtStub();

    await moduleDefinition.setup(
      {
        locales: ["en", "de"],
        defaultLocale: "en",
        localePrefix: "never",
      },
      nuxt,
    );

    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      { name: "about", path: "/about", children: [{ name: "about-x", path: "x" }] },
    ];
    const before = structuredClone(pages);
    extendPagesHandler!(pages);
    expect(pages).toEqual(before);
  });

  describe("0.8: one settings set, the instance is the module's", () => {
    it("declares its identity and defaults", async () => {
      const { meta, defaults } = await importModule();

      expect(meta.name).toBe("@comvi/nuxt");
      expect(meta.configKey).toBe("comvi");
      // No `locales` or `defaultLocale` default: both are required (fix N2).
      expect(defaults).toEqual({ localePrefix: "as-needed", head: true });
    });

    it("registers the plugin, @comvi/vue's composables, the routing composables, <T>, the Nitro utility and its request-end plugin", async () => {
      const moduleDefinition = await importModule();
      const mockNuxt = createNuxtStub();
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, mockNuxt);

      expect(nuxtKitMocks.addPlugin).toHaveBeenCalledWith({
        src: "/resolved/./runtime/plugin",
        mode: "all",
      });
      expect(nuxtKitMocks.addImports.mock.calls.flat(2)).toEqual([
        { name: "useI18n", from: "/resolved/./runtime/composables/useI18n" },
        { name: "useFormat", from: "/resolved/./runtime/composables/useI18n" },
        { name: "useLocaleHead", from: "/resolved/./runtime/composables/useLocaleHead" },
        { name: "useLocaleParams", from: "/resolved/./runtime/composables/useLocaleParams" },
        { name: "useLocalePath", from: "/resolved/./runtime/composables/useLocalePath" },
        { name: "useLocaleRoute", from: "/resolved/./runtime/composables/useLocaleRoute" },
        { name: "useLocales", from: "/resolved/./runtime/composables/useLocales" },
        {
          name: "useSwitchLocalePath",
          from: "/resolved/./runtime/composables/useSwitchLocalePath",
        },
      ]);
      expect(nuxtKitMocks.addComponent.mock.calls.map(([c]) => c.name)).toEqual([
        "T",
        "NuxtLinkLocale",
      ]);
      expect(nuxtKitMocks.addServerImports).toHaveBeenCalledWith([
        { name: "useTranslation", from: "/resolved/./runtime/server/utils/useTranslation" },
      ]);
      expect(nuxtKitMocks.addServerPlugin).toHaveBeenCalledWith(
        "/resolved/./runtime/server/plugins/comvi",
      );
      expect(nuxtKitMocks.addRouteMiddleware).toHaveBeenCalledWith({
        name: "comvi",
        path: "/resolved/./runtime/middleware/i18n.global",
        global: true,
      });
      // `definePageMeta({ localeParams })`: after the i18n middleware, once the locale is final.
      expect(nuxtKitMocks.addRouteMiddleware).toHaveBeenLastCalledWith({
        name: "comvi-locale-params",
        path: "/resolved/./runtime/middleware/locale-params.global",
        global: true,
      });
      // The module's first middleware goes before the app's own global middleware and before
      // the one Nuxt puts first itself (`validate`, in an `app:resolve` hook of a module Nuxt
      // installs after the app's modules): its hook is registered at `modules:done`.
      const app = {
        middleware: [{ name: "auth", path: "/app/middleware/auth.global.ts", global: true }],
      };
      expect(mockNuxt.hook.mock.calls.some(([name]: [string]) => name === "app:resolve")).toBe(
        false,
      );
      mockNuxt.hook("app:resolve", (a: typeof app) => {
        a.middleware.unshift({ name: "validate", path: "/nuxt/validate", global: true });
      });
      for (const [name, fn] of [...mockNuxt.hook.mock.calls]) if (name === "modules:done") fn();
      for (const [name, fn] of [...mockNuxt.hook.mock.calls]) if (name === "app:resolve") fn(app);
      expect(app.middleware.map((m) => m.name)).toEqual(["comvi-start", "validate", "auth"]);
      expect(app.middleware[0]).toEqual({
        name: "comvi-start",
        path: "/resolved/./runtime/middleware/start.global",
        global: true,
      });
    });

    it("the auto-imported useI18n and useFormat ARE @comvi/vue's", async () => {
      const runtime = await import("../src/runtime/composables/useI18n");
      const vue = await import("@comvi/vue");
      const format = await import("@comvi/vue/format");

      expect(runtime.useI18n).toBe(vue.useI18n);
      expect(runtime.useFormat).toBe(format.useFormat);
    });

    it("requires timeZone, naming the fix", async () => {
      const definition = (await importModule()) as any;
      vi.resetModules();
      const raw = (await import("../src/module")).default as any;

      await expect(
        raw.setup({ locales: ["en"], defaultLocale: "en" }, createNuxtStub()),
      ).rejects.toThrow(
        '[@comvi/nuxt] `comvi.timeZone` is required: the server and the browser must format dates in one zone. Add it to nuxt.config, e.g. `comvi: { timeZone: "UTC" }`.',
      );
      await expect(
        definition.setup(
          { locales: ["en"], defaultLocale: "en", timeZone: "Mars/Olympus" },
          createNuxtStub(),
        ),
      ).rejects.toThrow('[@comvi/nuxt] `comvi.timeZone` "Mars/Olympus" is not a time zone.');
    });

    it("refuses a locale that is not a language tag at build time, by name", async () => {
      const moduleDefinition = await importModule();

      await expect(
        moduleDefinition.setup({ locales: ["en", "en_US"], defaultLocale: "en" }, createNuxtStub()),
      ).rejects.toThrow('[@comvi/nuxt] locale "en_US" is not a BCP 47 language tag.');
      // A code that is not one URL segment fails the shared check first (locale_chars).
      await expect(
        moduleDefinition.setup(
          { locales: ["en", "en_US!"], defaultLocale: "en" },
          createNuxtStub(),
        ),
      ).rejects.toThrow(/`comvi\.locales` \("en_US!"\) must be letters and digits/);
    });

    it.each([
      ["defaultParams", { brand: "Comvi" }, "params of `t()`"],
      ["setup", "./comvi.setup.ts", "the `plugins` and `onError` options of `comvi.i18n.ts`"],
      ["apiKey", "k", "a private server route that reads its key from private `runtimeConfig`"],
      ["ns", ["admin"], "`namespaces`"],
      ["defaultNs", "common", "nothing: the default namespace is `default`"],
      ["icu", true, "nothing: ICU is the core's compiler"],
      ["basicHtmlTags", ["b"], "tag handlers, `components` or slots of `<T>`"],
    ])("a removed 0.7 option `%s` fails setup, naming what to write", async (key, value, use) => {
      const moduleDefinition = await importModule();

      await expect(
        moduleDefinition.setup({ locales: ["en"], [key]: value }, createNuxtStub()),
      ).rejects.toThrow(`[@comvi/nuxt] \`comvi.${key}\` is not an option: use ${use}.`);
    });

    it("writes the translation data into the generated options module, not into runtime config", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      const data = {
        timeZone: "Europe/Kyiv",
        fallbackLocale: "en",
        namespaces: ["common"],
        formats: { number: { money: { style: "currency", currency: "EUR" } } },
        messages: { en: { home: { title: "Hello" } } },
      };
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en", ...data }, nuxt);

      const contents = optionsTemplateContents()!;
      expect(contents).toContain("export const options = () => ({});");
      expect(contents).toContain(`export const config = ${JSON.stringify(data)};`);
      for (const key of Object.keys(data)) expect(baked()).not.toHaveProperty(key);
      // The Nitro build gets the same module under its own name.
      const [[hook, register]] = nuxt.hook.mock.calls.filter(
        ([name]: [string]) => name === "nitro:config",
      );
      expect(hook).toBe("nitro:config");
      const nitroConfig: { virtual?: Record<string, () => string> } = {};
      register(nitroConfig);
      expect(nitroConfig.virtual!["#comvi/options"]!()).toBe(contents);
    });

    it("imports the options file the module found, with a check of its default export", async () => {
      nuxtKitMocks.findPath.mockImplementation(
        async (specifier: string, { cwd }: { cwd: string }) =>
          specifier === "./comvi.i18n" && cwd === ABSENT_SRC_DIR ? "/app/comvi.i18n.ts" : null,
      );
      const moduleDefinition = await importModule();
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, createNuxtStub());

      const contents = optionsTemplateContents()!;
      expect(contents).toContain('import factory from "/app/comvi.i18n.ts";');
      expect(contents).toContain('if (typeof factory !== "function") throw new TypeError(');
      expect(contents).toContain(
        "export const options = (event) => factory(event, { catalogs: {} });",
      );
    });

    it("an explicit i18nModule that does not resolve is a build error", async () => {
      const moduleDefinition = await importModule();

      await expect(
        moduleDefinition.setup(
          { locales: ["en"], defaultLocale: "en", i18nModule: "./nope.ts" },
          createNuxtStub(),
        ),
      ).rejects.toThrow('[@comvi/nuxt] Failed to resolve comvi i18nModule: "./nope.ts".');
    });

    it("names a comvi.i18n file it found but could not resolve", async () => {
      const dir = mkdtempSync(join(tmpdir(), "comvi-nuxt-near-miss-"));
      tempDirs.push(dir);
      writeFileSync(join(dir, "comvi.i18n.cts"), "");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      nuxt.options.srcDir = dir;
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          `Found "${join(dir, "comvi.i18n.cts")}" but could not resolve "./comvi.i18n"`,
        ),
      );
    });
  });

  // The production build is `catalog-prefetch.build.test.ts`; these are the cases its
  // fixture does not have.
  describe("the catalog chunks' hints (build:manifest)", () => {
    it("in dev → registers no build:manifest hook", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      nuxt.options.dev = true;

      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

      expect(nuxt.hook.mock.calls.map(([name]: [string]) => name)).not.toContain("build:manifest");
    });

    it("a .json chunk a page also imports statically → keeps its hints", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);
      const [, onManifest] = nuxt.hook.mock.calls.find(
        ([name]: [string]) => name === "build:manifest",
      );
      const manifest = {
        "entry.js": { file: "a.js", isEntry: true, dynamicImports: ["data.json", "pages/x.vue"] },
        "pages/x.vue": { file: "b.js", isDynamicEntry: true, imports: ["data.json"] },
        "data.json": { file: "c.js", isDynamicEntry: true, prefetch: true, preload: true },
      };

      onManifest(manifest);

      expect(manifest).toEqual({
        "entry.js": { file: "a.js", isEntry: true, dynamicImports: ["data.json", "pages/x.vue"] },
        "pages/x.vue": { file: "b.js", isDynamicEntry: true, imports: ["data.json"] },
        "data.json": { file: "c.js", isDynamicEntry: true, prefetch: true, preload: true },
      });
    });

    it("reads each chunk's static imports once, however many catalogs there are", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);
      const [, onManifest] = nuxt.hook.mock.calls.find(
        ([name]: [string]) => name === "build:manifest",
      );
      // 200 catalogs that nothing imports statically, one page that imports one of them.
      let reads = 0;
      const counted = (chunk: Record<string, unknown>, imports?: string[]) =>
        Object.defineProperty(chunk, "imports", {
          enumerable: true,
          get: () => (reads++, imports),
        });
      const manifest: Record<string, Record<string, unknown>> = {
        "entry.js": counted({ file: "a.js", isEntry: true, dynamicImports: [] }),
        "pages/x.vue": counted({ file: "b.js", isDynamicEntry: true }, ["c0.json"]),
      };
      for (let i = 0; i < 200; i++) {
        manifest[`c${i}.json`] = counted({ file: `c${i}.js`, isDynamicEntry: true });
        (manifest["entry.js"]!.dynamicImports as string[]).push(`c${i}.json`);
      }

      onManifest(manifest);

      expect(reads).toBeLessThanOrEqual(Object.keys(manifest).length);
      expect(manifest["entry.js"]!.dynamicImports).toEqual(["c0.json"]);
      expect(manifest["c0.json"]!.prefetch).toBeUndefined();
      expect(manifest["c1.json"]).toMatchObject({ prefetch: false, preload: false });
      expect(manifest["c199.json"]).toMatchObject({ prefetch: false, preload: false });
    });
  });

  describe("comvi.types", () => {
    it("without it, registers no typegen hook", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);

      expect(nuxt.hook.mock.calls.map(([name]: [string]) => name)).toEqual([
        "build:manifest",
        "nitro:config",
        "modules:done",
        // the transit record of the default locale's prefix (`as-needed`)
        "pages:routerOptions",
      ]);
    });

    it("on a Nuxt too old for it, fails the setup with it and changes nothing without it", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      (nuxt as { _version?: string })._version = "3.12.3";
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en" }, nuxt);
      expect(nuxt.hook.mock.calls.map(([name]: [string]) => name)).toEqual([
        "build:manifest",
        "nitro:config",
        "modules:done",
        // the transit record of the default locale's prefix (`as-needed`)
        "pages:routerOptions",
      ]);

      const old = createNuxtStub();
      (old as { _version?: string })._version = "4.0.0";
      await expect(
        (await importModule()).setup(
          { locales: ["en"], defaultLocale: "en", types: { from: "./i18n/locales" } },
          old,
        ),
      ).rejects.toThrow(
        "[@comvi/nuxt] `comvi.types` needs Nuxt 3.21.11+ or 4.6.0+, and this app has Nuxt 4.0.0.",
      );
    });

    it("hands the option and the module's defaultLocale to the wrapper", async () => {
      const setupTypes = vi.fn();
      vi.doMock("../src/typegen", () => ({ setupTypes }));
      try {
        const moduleDefinition = await importModule();
        const nuxt = createNuxtStub();
        const types = { from: "./i18n/locales" };
        await moduleDefinition.setup({ locales: ["en", "de"], defaultLocale: "de", types }, nuxt);

        expect(setupTypes).toHaveBeenCalledExactlyOnceWith(nuxt, types, "de");
      } finally {
        vi.doUnmock("../src/typegen");
      }
    });

    describe("a name in comvi.namespaces the catalogs do not have fails the setup (COM-209)", () => {
      /** An app root whose `i18n/locales` has `default`, `account` and `admin`. */
      const appWithCatalogs = () => {
        const root = mkdtempSync(join(tmpdir(), "comvi-nuxt-ns-"));
        tempDirs.push(root);
        const dir = join(root, "i18n/locales");
        for (const rel of ["", "account", "admin"]) mkdirSync(join(dir, rel), { recursive: true });
        writeFileSync(join(dir, "en.json"), '{"a":"A"}');
        writeFileSync(join(dir, "account/en.json"), '{"b":"B"}');
        writeFileSync(join(dir, "admin/en.json"), '{"c":"C"}');
        const nuxt = createNuxtStub();
        nuxt.options.rootDir = root;
        nuxt.options.buildDir = join(root, ".nuxt");
        return { root, nuxt };
      };
      const setup = async (nuxt: unknown, extra: Record<string, unknown>) =>
        (await importModule()).setup({ locales: ["en"], defaultLocale: "en", ...extra }, nuxt);

      it("names every unknown name at once, the source it read, what it has and the fix", async () => {
        const { nuxt } = appWithCatalogs();
        await expect(
          setup(nuxt, {
            types: { from: "./i18n/locales" },
            namespaces: ["account", "acount", "admn"],
          }),
        ).rejects.toThrow(
          '[@comvi/nuxt] `comvi.namespaces` names "acount", "admn", which the catalogs in ./i18n/locales (`comvi.types.from`) do not have; they have: account, admin, default. Fix the name in `comvi.namespaces`, or add the namespace\'s catalogs to ./i18n/locales.',
        );
      });

      it("passes every name the catalogs have, `default` too", async () => {
        const { nuxt } = appWithCatalogs();
        await expect(
          setup(nuxt, { types: { from: "./i18n/locales" }, namespaces: ["account", "default"] }),
        ).resolves.toBeUndefined();
      });

      it("a namespace with a catalog for one locale only is a namespace", async () => {
        const { root, nuxt } = appWithCatalogs();
        mkdirSync(join(root, "i18n/locales/shop"));
        writeFileSync(join(root, "i18n/locales/shop/de.json"), '{"d":"D"}');
        await expect(
          setup(nuxt, { types: { from: "./i18n/locales" }, namespaces: ["shop"] }),
        ).resolves.toBeUndefined();
      });

      it("follows a custom fileTemplate", async () => {
        const { root, nuxt } = appWithCatalogs();
        const dir = join(root, "by-locale");
        mkdirSync(join(dir, "en"), { recursive: true });
        writeFileSync(join(dir, "en/shop.json"), '{"s":"S"}');
        const types = { from: "./by-locale", fileTemplate: "{languageTag}/{namespace}.json" };
        await expect(setup(nuxt, { types, namespaces: ["shop"] })).resolves.toBeUndefined();
        await expect(setup(nuxt, { types, namespaces: ["account"] })).rejects.toThrow(
          'names "account", which the catalogs in ./by-locale (`comvi.types.from`) do not have; they have: shop.',
        );
      });

      it("inline comvi.messages provide `default`", async () => {
        const { root, nuxt } = appWithCatalogs();
        const dir = join(root, "shop-only");
        mkdirSync(join(dir, "shop"), { recursive: true });
        writeFileSync(join(dir, "shop/en.json"), '{"s":"S"}');
        const options = { types: { from: "./shop-only" }, namespaces: ["default", "shop"] };
        await expect(
          setup(nuxt, { ...options, messages: { en: { a: "A" } } }),
        ).resolves.toBeUndefined();
        await expect(setup(nuxt, options)).rejects.toThrow('names "default", which');
      });

      it("reads the namespaces of a wire schema file; the fix names `comvi pull`", async () => {
        const { root, nuxt } = appWithCatalogs();
        mkdirSync(join(root, ".comvi"));
        writeFileSync(
          join(root, ".comvi/schema.json"),
          JSON.stringify({ v: 2, sourceLocale: "en", namespaces: { default: {}, shop: {} } }),
        );
        const types = { from: ".comvi/schema.json" };
        await expect(setup(nuxt, { types, namespaces: ["shop"] })).resolves.toBeUndefined();
        await expect(setup(nuxt, { types, namespaces: ["shpo"] })).rejects.toThrow(
          '`comvi.namespaces` names "shpo", which the schema .comvi/schema.json (`comvi.types.from`) does not have; it has: default, shop. Fix the name in `comvi.namespaces`, or update the schema (`comvi pull`) if the namespace is new.',
        );
      });

      it("a source read successfully with no namespaces is an inventory: every name fails", async () => {
        const { root, nuxt } = appWithCatalogs();
        mkdirSync(join(root, ".comvi"));
        writeFileSync(
          join(root, ".comvi/empty.json"),
          JSON.stringify({ v: 2, sourceLocale: "en", namespaces: {} }),
        );
        await expect(
          setup(nuxt, { types: { from: ".comvi/empty.json" }, namespaces: ["shpo"] }),
        ).rejects.toThrow('names "shpo", which the schema .comvi/empty.json');
        mkdirSync(join(root, "empty"));
        await expect(
          setup(nuxt, { types: { from: "./empty" }, namespaces: ["a"] }),
        ).rejects.toThrow(
          'names "a", which the catalogs in ./empty (`comvi.types.from`) do not have; they have: none.',
        );
      });

      it("skips an unreadable or missing source: typegen reports it", async () => {
        const { root, nuxt } = appWithCatalogs();
        writeFileSync(join(root, "broken.json"), "{ not json");
        await expect(
          setup(nuxt, { types: { from: "./broken.json" }, namespaces: ["a"] }),
        ).resolves.toBeUndefined();
        await expect(
          setup(nuxt, { types: { from: "./missing-dir" }, namespaces: ["a"] }),
        ).resolves.toBeUndefined();
      });

      it("checks nothing without a catalog at build time (texts from the CDN only)", async () => {
        await expect(
          setup(createNuxtStub(), { namespaces: ["anything"] }),
        ).resolves.toBeUndefined();
      });
    });

    it("registers its hooks on Nuxt, and an invalid option fails the setup", async () => {
      const moduleDefinition = await importModule();
      const nuxt = createNuxtStub();
      nuxt.options.buildDir = join(ABSENT_ROOT_DIR, ".nuxt");
      const types = { from: "./i18n/locales" };
      await moduleDefinition.setup({ locales: ["en"], defaultLocale: "en", types }, nuxt);
      expect(nuxt.hook.mock.calls.map(([name]: [string]) => name).sort()).toEqual(
        [
          "build:manifest",
          "close",
          "modules:done",
          "nitro:config",
          "nitro:prepare:types",
          "pages:routerOptions",
          "prepare:types",
        ].sort(),
      );

      await expect(
        (await importModule()).setup(
          { locales: ["en"], defaultLocale: "en", types: { from: "" } },
          createNuxtStub(),
        ),
      ).rejects.toThrow("[@comvi/nuxt] `comvi.types.from` must name the catalogs directory");
    });
  });
});
