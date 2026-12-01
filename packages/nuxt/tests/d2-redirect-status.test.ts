/**
 * Routing contract 5.9 in `@comvi/nuxt` (lot D2): every redirect of the runtime goes through the
 * core's `redirectStatus` (the shared matrix runs each class). A source gate: no runtime file
 * names a redirect status of its own.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import { generateRoutes } from "../src/routes";
import {
  endNavigation,
  fakeInstance,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  setRouterOverride,
  useNuxtApp,
} from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";

const RUNTIME = join(__dirname, "../src/runtime");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "_vendor") return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });

describe("source gate: a redirect status comes only from redirectStatus", () => {
  it("no runtime file writes a status literal, sendRedirect or setResponseStatus", () => {
    const found: string[] = [];
    for (const file of files(RUNTIME)) {
      // Code only: comments may name a status.
      const text = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
      for (const pattern of [
        /redirectCode\s*:\s*\d/,
        /sendRedirect\s*\(/,
        /setResponseStatus\s*\(\s*[^,)]*,\s*30\d/,
        /navigateTo\s*\([^)]*,\s*30\d/,
        /\b30[12378]\b/,
      ])
        if (pattern.test(text)) found.push(`${relative(RUNTIME, file)}: ${pattern}`);
    }
    expect(found).toEqual([]);
  });

  it("exactly one navigateTo( in runtime code, and its redirectCode is the one redirectStatus gives (fix N1)", () => {
    const calls: string[] = [];
    const codes: string[] = [];
    for (const file of files(RUNTIME)) {
      const text = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
      for (const m of text.matchAll(/\bnavigateTo\s*\(/g))
        calls.push(`${relative(RUNTIME, file)}@${m.index}`);
      // Every `redirectCode` is either the binding of redirectStatus(...) or that binding passed on.
      for (const m of text.matchAll(/redirectCode\b[^\n]*/g)) codes.push(m[0]);
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^middleware\/i18n\.global\.ts@/);
    expect(codes.length).toBeGreaterThan(0);
    for (const line of codes)
      expect(line, line).toMatch(
        /^redirectCode = redirectStatus\(|^redirectCode, external: true \} : \{ redirectCode \}\);$/,
      );
  });

  it("the middleware asks redirectStatus", () => {
    const text = readFileSync(join(RUNTIME, "middleware/i18n.global.ts"), "utf8");
    expect(text).toMatch(/redirectStatus\(/);
  });
});

// --- The cookie and the status of a path-locale redirect (the D2 review's decision) ---------
const PAGES: NuxtPage[] = [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
];

/** One request's run on the server; `context` is the request's (Nuxt follows its redirects in it). */
async function serve(url: string, context: Record<string, unknown>, cookie?: string) {
  vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  mockRuntimeConfig.public.comvi.redirectStatusCode = 308;
  const { map, tables } = generateRoutes(
    PAGES.map((p) => ({ ...p })),
    {
      pathnames: { "/about": { de: "/ueber-uns" } },
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
    },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: PAGES.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  setMockI18n(fakeInstance("en"));
  if (cookie) setMockCookie("comvi_locale", cookie);
  (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
    event: { node: { req: { url } }, context },
  };
  const before = getMockCookieWrites("comvi_locale").length;
  const r = router.resolve(url);
  const result = (await middleware({
    name: r.name,
    path: r.path,
    fullPath: url,
    params: {},
    matched: r.matched,
    query: {},
  })) as { path?: string; redirectCode?: number } | undefined;
  if (result === undefined) endNavigation();
  return {
    status: result?.redirectCode ?? 200,
    location: result?.path ?? null,
    cookie: getMockCookieWrites("comvi_locale").slice(before).at(-1) ?? null,
  };
}

describe("5.9: a path-locale redirect that keeps the prefix writes no cookie", () => {
  beforeEach(() => {
    resetMocks();
    mockRuntimeConfig.public.comvi.locales = ["en", "de"];
    setMockRequestHeaders({ "sec-fetch-dest": "document" });
  });
  afterEach(() => setRouterOverride(null));

  it("a client without the cookie (curl, a crawler) gets the configured 308, no Set-Cookie", async () => {
    const context = {};
    expect(await serve("/de/about", context)).toEqual({
      status: 308,
      location: "/de/ueber-uns",
      cookie: null,
    });
    // Nuxt follows the redirect in the same request: that run answers with the 308 response,
    // so it records nothing either.
    expect(await serve("/de/ueber-uns", context)).toEqual({
      status: 200,
      location: null,
      cookie: null,
    });
    // The browser's own request for the Location is a new document load: it records de.
    expect((await serve("/de/ueber-uns", {})).cookie).toBe("de");
  });

  it("a redirect that drops the request's prefix (the named switch) writes it and is 307", async () => {
    expect(await serve("/en/about", {}, "de")).toEqual({
      status: 307,
      location: "/about",
      cookie: "en",
    });
  });
});
