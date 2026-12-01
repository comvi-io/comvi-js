/**
 * Lot D1-Nuxt in the module (build time): the route table without a map (design note C.1 through
 * `extendPages`), the module keys of 5.4, 5.6 and 5.9 and their build errors, the runtime
 * templates the keys select.
 */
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
  const hooks = new Map<string, Hook>();
  return {
    hooks,
    nuxt: {
      hook: (name: string, fn: Hook) => void hooks.set(name, fn),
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

describe("5.11 without a map: every locale cloned, the default's records kept (C.1)", () => {
  it("prefix_and_default", async () => {
    await setup({ localePrefix: "prefix_and_default" });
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
