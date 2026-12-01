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
vi.mock("../src/runtime/_vendor/locale-routing", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/runtime/_vendor/locale-routing")>();
  return {
    ...original,
    collectAlternates: (
      locales: readonly string[],
      defaultLocale: string,
      locale: string,
      langs: boolean,
      urlOf: (l: string) => string | undefined,
    ) =>
      original.collectAlternates(locales, defaultLocale, locale, langs, (l) => {
        urlOfCalls++;
        return urlOf(l);
      }),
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
    void useLocaleHead({ baseUrl: "https://x.test" }).value;
    expect(urlOfCalls).toBe(3);
  });
});

describe("the client graph has no validator (item 8)", () => {
  it("bundles the client files with the compiler and without validatePathnames", async () => {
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
      external: ["#app", "#build/*", "#components", "vue", "vue-router", "h3", "@comvi/*"],
      define: {
        "import.meta.server": "false",
        "import.meta.client": "true",
        "import.meta.dev": "false",
      },
      logLevel: "silent",
    });
    const out = result.outputFiles[0]!.text;
    expect(out).toContain("function compilePathnames");
    expect(out).toContain("function resolvePath");
    expect(out).not.toContain("validatePathnames");
  });
});
