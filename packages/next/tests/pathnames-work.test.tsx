/**
 * Lot B-Next item 8: counted work (routing contract §6: work, never time), read from the
 * core's `routingWork` counters (development builds only; the tests run the dev build).
 *
 * - no `pathnames`: zero compiles, per request and on the client;
 * - a literal-only map: zero pattern tests;
 * - a map is compiled once per `Routing` object: in the Edge module, on the server and in
 *   the browser (the routing provider rebuilds its routing; the map object is kept).
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { NextRequest } from "next/server";
import { routingWork } from "@comvi/locale-routing";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, useLocalizedRouter, usePathname, useSwitchLocalePath } from "../src/navigation";
import { LocaleParams } from "../src/navigationExtras";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: string; children?: React.ReactNode }) =>
      react.createElement("a", { href }, children),
  };
});
const nav = vi.hoisted(() => ({ pathname: "/de/artikel/x" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    prefetch: () => {},
    back: () => {},
    forward: () => {},
    refresh: () => {},
  }),
}));

const LOCALES = ["en", "de", "fr"] as const;
const LITERAL = () => ({
  "/about": { de: "/ueber-uns", fr: "/a-propos" },
  "/contact": { de: "/kontakt" },
});
const PATTERNS = () => ({
  ...LITERAL(),
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/docs/[...path]": { de: "/doku/[...path]" },
});
const config = (pathnames?: RoutingConfig["pathnames"]): RoutingConfig => ({
  locales: [...LOCALES],
  defaultLocale: "en",
  ...(pathnames && { pathnames }),
});

const PATHS = [
  "/de/ueber-uns",
  "/de/about",
  "/about",
  "/de/a-propos",
  "/de/kontakt",
  "/fr/help",
  "/de/artikel/x",
  "/de/blog/x",
  "/de/doku/a/b",
  "/",
];

/** `n` mixed middleware requests. */
function requests(config: RoutingConfig, n: number) {
  const middleware = createMiddleware(config);
  for (let i = 0; i < n; i++)
    middleware(new NextRequest(`https://example.com${PATHS[i % PATHS.length]}`));
}

/** `n` mixed server calls: getPathname and getAlternates. */
function serverCalls(config: RoutingConfig, n: number) {
  const routing = defineRouting(config);
  const getPathname = createGetPathname(routing);
  for (let i = 0; i < n; i++) {
    const href = PATHS[i % PATHS.length]!.replace(/^\/(de|fr)/, "") || "/";
    getPathname({ locale: LOCALES[i % 3]!, href });
    getAlternates(routing, { locale: "de", href });
  }
}

/** Lot C1 D: a locale switcher (every locale's switch URL of the current page). */
function Switcher() {
  const switchLocalePath = useSwitchLocalePath();
  return <>{LOCALES.map((l) => switchLocalePath(l)).join(" ")}</>;
}

/** The client: a provider rendered and re-rendered with a NEW routing object each time (same map). */
function clientRenders(config: RoutingConfig, n: number) {
  const tree = (c: RoutingConfig) => (
    <I18nProvider payload={payloadFor("de")} routing={{ ...c }}>
      <Link href="/about">a</Link>
      <Link href="/blog/x">b</Link>
      <Link href="/docs/a/b" locale="fr">
        c
      </Link>
      <Switcher />
      {/* Values only where the page has the parameter (fix round item 2: else param_unknown). */}
      <LocaleParams
        value={c.pathnames && "/blog/[slug]" in c.pathnames ? { fr: { slug: "y" } } : {}}
      />
    </I18nProvider>
  );
  const { rerender, unmount } = render(tree(config));
  for (let i = 1; i < n; i++) rerender(tree(config));
  const { result } = renderHook(() => [usePathname(), useLocalizedRouter()] as const, {
    wrapper: ({ children }) => (
      <I18nProvider payload={payloadFor("de")} routing={config}>
        {children}
      </I18nProvider>
    ),
  });
  for (let i = 0; i < n; i++) result.current[1].push(PATHS[i % PATHS.length]!);
  unmount();
}

const delta = (run: () => void) => {
  const before = { ...routingWork };
  run();
  return { compile: routingWork.compile - before.compile, tests: routingWork.tests - before.tests };
};

describe("no pathnames: zero compiles", () => {
  it.each([
    ["the Edge middleware, 1,000 requests", (c: RoutingConfig) => requests(c, 1000)],
    ["the server helpers, 500 calls each", (c: RoutingConfig) => serverCalls(c, 500)],
    ["the browser, 20 renders and 100 pushes", (c: RoutingConfig) => clientRenders(c, 20)],
  ])("%s", (_name, run) => {
    expect(delta(() => run(config()))).toEqual({ compile: 0, tests: 0 });
    expect(delta(() => run(config({})))).toEqual({ compile: 0, tests: 0 });
  });
});

describe("a literal-only map: zero pattern tests, one compile", () => {
  it.each([
    ["the Edge middleware, 1,000 requests", (c: RoutingConfig) => requests(c, 1000)],
    ["the server helpers, 500 calls each", (c: RoutingConfig) => serverCalls(c, 500)],
    ["the browser, 20 renders and 100 pushes", (c: RoutingConfig) => clientRenders(c, 20)],
  ])("%s", (_name, run) => {
    expect(delta(() => run(config(LITERAL())))).toEqual({ compile: 1, tests: 0 });
  });
});

describe("a map with patterns: compiled once per map object", () => {
  it.each([
    ["the Edge middleware, 1,000 requests", (c: RoutingConfig) => requests(c, 1000)],
    ["the server helpers, 500 calls each", (c: RoutingConfig) => serverCalls(c, 500)],
    [
      "the browser, 20 renders with a new routing object each, and 100 pushes",
      (c: RoutingConfig) => clientRenders(c, 20),
    ],
  ])("%s", (_name, run) => {
    expect(delta(() => run(config(PATTERNS()))).compile).toBe(1);
  });

  // Probe F.1 #7 (`.omc/research/lotBN-probes/`): Next hands the routing provider a NEW
  // `pathnames` object after a locale switch (the `[locale]` layout renders again and its
  // props are deserialized again). The provider keeps the first map with the same content.
  it("the browser, 20 renders each with a new map object of the same content: one compile", () => {
    const tree = () => (
      // A map no other test of this file has (the provider remembers the last one).
      <I18nProvider payload={payloadFor("de")} routing={config({ ...PATTERNS(), "/only/[x]": {} })}>
        <Link href="/blog/x">b</Link>
      </I18nProvider>
    );
    expect(
      delta(() => {
        const { rerender, unmount } = render(tree());
        for (let i = 1; i < 20; i++) rerender(tree());
        unmount();
      }).compile,
    ).toBe(1);
  });

  it("two middlewares and the server helpers over the same routing object: one compile", () => {
    expect(
      delta(() => {
        const routing = defineRouting(config(PATTERNS()));
        requests(routing, 10);
        requests({ ...routing }, 10);
        serverCalls(routing, 10);
      }).compile,
    ).toBe(1);
  });
});
