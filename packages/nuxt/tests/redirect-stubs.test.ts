/**
 * Nuxt's own records for `routeRules` redirects in the route table of `comvi.pathnames`: for a
 * rule whose path no page answers Nuxt adds a page on its `component-stub`, marked `_sync`, so
 * that a client navigation there finds a record. It is no page of the app: it stands at the
 * rule's path as written, in no locale. (The redirects themselves: `redirect-rules.build.test.ts`.)
 */
import { describe, expect, it } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { generateRoutes, type GenerateState, type RouteOptions } from "../src/routes";

const STUB = "/app/node_modules/nuxt/dist/pages/runtime/component-stub.js";

const stub = (path: string) => ({ _sync: true, path, file: STUB }) as NuxtPage;

const scan = (): NuxtPage[] => [
  { name: "index", path: "/", file: "/app/pages/index.vue" },
  { name: "pricing", path: "/pricing", file: "/app/pages/pricing.vue" },
];

const options = (o: Partial<RouteOptions> = {}): RouteOptions => ({
  pathnames: { "/pricing": { de: "/preise" } },
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  ...o,
});

const APP_PATHS = {
  "as-needed": ["/", "/pricing", "/de", "/de/preise"],
  always: ["/en", "/en/pricing", "/de", "/de/preise"],
  "prefix-and-default": ["/en", "/en/pricing", "/", "/pricing", "/de", "/de/preise"],
  never: ["/", "/pricing", "/preise"],
} as const;

describe("a redirect stub beside comvi.pathnames", () => {
  it.each([
    ["under a locale's prefix", "/de/pricing"],
    ["unprefixed", "/old-pricing"],
    ["at another locale's path of a page", "/preise"],
    ["with a wildcard", "/archive/:pathMatch(.*)"],
    ["at the root wildcard", "/:pathMatch(.*)"],
  ])("a stub %s (%s) → one record as Nuxt wrote it, no locale variants", (_, path) => {
    const pages = [...scan(), stub(path)];

    generateRoutes(pages, options(), {});

    expect(pages.filter((page) => page.file === STUB)).toEqual([stub(path)]);
    expect(pages.filter((page) => page.file !== STUB).map((page) => page.path)).toEqual(
      APP_PATHS["as-needed"],
    );
  });

  it.each(Object.keys(APP_PATHS) as (keyof typeof APP_PATHS)[])(
    "localePrefix %s → the stub keeps its path, the pages their table",
    (localePrefix) => {
      const pages = [...scan(), stub("/de/pricing")];

      generateRoutes(pages, options({ localePrefix }), {});

      expect(pages.map((page) => page.path)).toEqual([...APP_PATHS[localePrefix], "/de/pricing"]);
    },
  );

  it("a stub that overlaps the map → not listed in the effective map", () => {
    const { map } = generateRoutes([...scan(), stub("/:pathMatch(.*)")], options(), {});

    expect(map).toEqual({ "/pricing": { de: "/preise" } });
  });

  it("a second pass over the generated table → the stub once, the same table", () => {
    const state: GenerateState = {};
    const pages = [...scan(), stub("/de/pricing")];
    generateRoutes(pages, options(), state);

    generateRoutes(pages, options(), state);

    expect(pages.map((page) => page.path)).toEqual([...APP_PATHS["as-needed"], "/de/pricing"]);
  });

  it("a page of the app under a locale's prefix, beside a stub → the build error, naming the page", () => {
    const page = { name: "de-pricing", path: "/de/pricing", file: "/app/pages/de/pricing.vue" };

    expect(() => generateRoutes([...scan(), stub("/de/old"), page], options(), {})).toThrow(
      expect.objectContaining({
        code: "prefix_page",
        message: expect.stringContaining('The path "/de/pricing" of `pages/de/pricing.vue` is'),
      }),
    );
  });

  it("a page of the app in a file named like the stub, without a name → a page like any other", () => {
    const page = {
      path: "/runtime/component-stub",
      file: "/app/pages/runtime/component-stub.vue",
      children: [
        {
          name: "runtime-component-stub",
          path: "",
          file: "/app/pages/runtime/component-stub/index.vue",
        },
      ],
    };
    const pages = [...scan(), page];

    generateRoutes(pages, options(), {});

    expect(pages.filter((p) => p.file === page.file).map((p) => p.path)).toEqual([
      "/runtime/component-stub",
      "/de/runtime/component-stub",
    ]);
  });
});
