/**
 * Gates of lot B-Nuxt that walk a list or a graph rather than naming cases:
 *
 * - item 3: no runtime file builds a route name by concatenation; names come from the
 *   module's build-time table (a source gate over every file of the runtime that a page
 *   reaches: composables, components, middleware, utils);
 * - item 5: `useLocaleHead` asks for each locale's URL exactly `locales.length` times;
 * - item 8: the client graph (the files `fw-nuxt-client` measures) does not contain the
 *   validator: bundled with esbuild, unminified, the output has the compiler and not
 *   `validatePathnames`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

let urlOfCalls = 0;
// Every SEO URL of a page (operation 2) is finished by the core's `finishUrl`, whichever helper
// collects them (`pathAlternates` since lot D1): count those.
vi.mock("../src/runtime/_vendor/url", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/runtime/_vendor/url")>();
  return {
    ...original,
    finishUrl: (...args: Parameters<typeof original.finishUrl>) => {
      if (args[3]?.op === 2) urlOfCalls++;
      return original.finishUrl(...args);
    },
  };
});

const RUNTIME = resolve(__dirname, "../src/runtime");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });

/** A string literal or template piece holding the reserved name separator. */
const CONCATENATION = /(["'`])[^"'`\n]*___[^"'`\n]*\1|`[^`]*___[^`]*`/;

describe("route names come from the build-time table (item 3)", () => {
  const scanned = ["composables", "components", "middleware", "utils"].flatMap((d) =>
    files(join(RUNTIME, d)),
  );

  it("walks the files a page reaches", () => {
    expect(scanned.length).toBeGreaterThanOrEqual(10);
  });

  it.each(scanned.map((f) => [f.slice(RUNTIME.length + 1), f]))(
    "%s writes no `___` name",
    (_, file) => {
      const offending = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && CONCATENATION.test(line));
      expect(offending).toEqual([]);
    },
  );
});

describe("useLocaleHead: one URL per locale (item 5)", () => {
  it("calls urlOf exactly locales.length times", async () => {
    const { resetMocks, setMockRoute, mockRuntimeConfig } = await import("./mocks/nuxt-app");
    const { useLocaleHead } = await import("../src/runtime/composables/useLocaleHead");
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = ["en", "de", "uk"];
    setMockRoute({ path: "/de/about", fullPath: "/de/about", params: {} });
    urlOfCalls = 0;
    void useLocaleHead({ origin: "https://x.test" }).value;
    expect(urlOfCalls).toBe(3);
  });
});

describe("the client graph (item 8, fix round D1)", () => {
  /** The files `fw-nuxt-client` measures, with the implementation the template picks. */
  const bundle = async (impl: "no-map" | "with-map") => {
    const { build } = await import("esbuild");
    const entries = [
      "plugin.ts",
      "middleware/i18n.global.ts",
      "composables/useI18n.ts",
      "composables/useLocalePath.ts",
      "composables/useSwitchLocalePath.ts",
      "composables/useLocaleHead.ts",
      "components/T.ts",
      "components/NuxtLinkLocale.ts",
    ];
    const result = await build({
      stdin: {
        contents: entries
          .map((e, i) => `import * as m${i} from "./${e}"; console.log(m${i});`)
          .join("\n"),
        resolveDir: RUNTIME,
        loader: "ts",
      },
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      treeShaking: true,
      // Folds the development tests as a production build does; names stay readable.
      minifySyntax: true,
      external: [
        "#app",
        "#build/comvi.options",
        "#build/comvi.routing",
        "#build/comvi.detection",
        "#build/comvi.pathnames-data",
        "#app/components/nuxt-link",
        "vue",
        "vue-router",
        "h3",
        "@comvi/*",
      ],
      // The module's template: the implementation's exports.
      plugins: [
        {
          name: "comvi-pathnames-template",
          setup(b) {
            b.onResolve({ filter: /^#build\/comvi\.pathnames$/ }, () => ({
              path: "template",
              namespace: "comvi",
            }));
            b.onLoad({ filter: /.*/, namespace: "comvi" }, () => ({
              contents: `export * from ${JSON.stringify(`${RUNTIME}/routing/${impl}.ts`)};`,
              resolveDir: RUNTIME,
              loader: "ts",
            }));
            // Without `comvi.domains` and `comvi.alternateLinks` (lot D1).
            b.onResolve({ filter: /^#build\/comvi\.hosts$/ }, () => ({
              path: `${RUNTIME}/routing/no-hosts.ts`,
            }));
          },
        },
      ],
      define: {
        "import.meta.server": "false",
        "import.meta.client": "true",
        "import.meta.dev": "false",
      },
      logLevel: "silent",
    });
    return result.outputFiles[0]!.text;
  };
  /** Text only development or validation ships: error sentences, work counters, the validator. */
  const DEV_ONLY = [
    "validatePathnames",
    "matches the same URLs",
    "must keep the shape of its key",
    "routingWork.tests++",
    "routingWork.compile++",
  ];

  it("without a map: no matcher, no name table, nothing of development", async () => {
    const out = await bundle("no-map");
    for (const text of [
      "function compilePathnames",
      "function resolvePath",
      "function resolveHref",
      ...DEV_ONLY,
    ])
      expect(out, text).not.toContain(text);
  });

  it("with a map: the matcher, and nothing of development", async () => {
    const out = await bundle("with-map");
    expect(out).toContain("function compilePathnames");
    expect(out).toContain("function resolvePath");
    for (const text of DEV_ONLY) expect(out, text).not.toContain(text);
  });
});
