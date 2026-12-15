/**
 * Every `comvi` options object a README code block shows goes through the module's own setup
 * (lot D2): the option checks (`trailingSlash`, `redirectStatusCode`, unknown keys, `pathnames`
 * by the shared grammar). A layer's snippet sets part of the options: the app's required ones
 * (`locales`, `defaultLocale`, `timeZone`) are filled in under it.
 */
import { PREFIX_AND_DEFAULT } from "./modes";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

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

// The README and the reference it hands to the docs site (REFERENCE.md): every block of both.
const README = ["../README.md", "../REFERENCE.md"]
  .map((file) => readFileSync(resolve(__dirname, file), "utf8"))
  .join("\n");
/** The object literal after `comvi:` in a block (balanced braces). */
function comviOf(code: string): Record<string, unknown> {
  const start = code.indexOf("{", code.indexOf("comvi:"));
  let depth = 0;
  let end = start;
  for (; end < code.length; end++) {
    if (code[end] === "{") depth++;
    if (code[end] === "}" && --depth === 0) break;
  }
  return new Function(`return (${code.slice(start, end + 1)})`)();
}
const blocks = [...README.matchAll(/```(?:ts|js|typescript|javascript)\b([^\n]*)\n([\s\S]*?)```/g)]
  .filter((m) => /\bcomvi:\s*\{/.test(m[2]!))
  .map((m) => ({ title: m[1]!.trim(), comvi: comviOf(m[2]!) }));

// The project the blocks describe: `catalogs: { dir: "./locales" }` reads a real directory.
const root = mkdtempSync(join(tmpdir(), "comvi-nuxt-readme-"));
mkdirSync(join(root, "locales"));
for (const locale of ["en", "uk"])
  writeFileSync(join(root, "locales", `${locale}.json`), '{ "greeting": "Hello, {name}!" }');
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("README comvi snippets build", () => {
  it("covers the D2 options", () => {
    const keys = blocks.flatMap((b) => Object.keys(b.comvi));
    expect(keys).toContain("trailingSlash");
    expect(keys).toContain("redirectStatusCode");
    // lot D1
    for (const key of ["domains", "localePrefixes", "alternateLinks"]) expect(keys).toContain(key);
    expect(blocks.map((b) => b.comvi.localePrefix)).toContain(PREFIX_AND_DEFAULT);
  });

  it.each(blocks)("$title", async ({ comvi }) => {
    const definition = (await import("../src/module")).default as unknown as {
      setup(options: unknown, nuxt: unknown): Promise<void>;
    };
    await expect(
      definition.setup(
        { locales: ["en"], defaultLocale: "en", timeZone: "UTC", ...comvi },
        {
          hook: vi.fn(),
          options: {
            runtimeConfig: { public: {} },
            srcDir: join(root, "app"),
            rootDir: root,
            // A block with `types` sets up the type generator, which writes under the build dir.
            buildDir: join(root, ".nuxt"),
            build: { transpile: [] },
            vite: { optimizeDeps: { include: [] } },
            _layers: [{ cwd: root, config: {} }],
          },
        },
      ),
    ).resolves.toBeUndefined();
  });
});
