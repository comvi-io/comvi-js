// @vitest-environment node
/**
 * Routing contract 5.4, the server side of the links (lot D1-Next C): with domains the server
 * `<I18nProvider routing>` reads the request's domain from the middleware's request header and
 * hands the browser's provider a table of destinations (data); without domains it reads no
 * header (no dynamic read for an app that does not use them). The routing it hands over never
 * carries `use` (functions a Client Component cannot receive).
 */
import { Fragment, Suspense, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "@comvi/core";
import type { ServerInstance } from "../src/server/getI18n";

const reads = vi.hoisted(() => ({ n: 0, origin: "b.test" as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => {
    reads.n++;
    return new Headers(reads.origin === null ? {} : { "x-comvi-domain": reads.origin });
  },
}));

const { I18nProvider } = await import("../src/server/I18nProvider");
const { I18nProvider: Boundary } = await import("../src/client/I18nProvider");
const { defineRouting } = await import("../src/routing/defineRouting");
const { MapCookieRule } = await import("../src/client/MapCookieRule");
const { domains } = await import("../src/routing/domains");

const i18n = createI18n({ locale: "de", timeZone: "UTC" }) as ServerInstance;
// de on both domains: the domain does not follow from the locale, the provider reads the request
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
] as const;

type El = ReactElement<Record<string, unknown>>;
/** With a map the provider renders the cookie rule's client reference beside the boundary. */
const bare = (el: El): El =>
  el.type === Fragment ? ([] as El[]).concat(el.props.children as El[]).at(-1)! : el;
const unwrap = async (el: El): Promise<El> =>
  bare(el).type === Boundary
    ? bare(el)
    : ((await (bare(el).type as (p: unknown) => Promise<El>)(bare(el).props)) as El);

describe("the server provider with domains", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    domains: DOMAINS,
    use: [domains()],
  });

  it("reads the request's domain and hands over the destinations, the routing as data", async () => {
    reads.n = 0;
    const el = await unwrap(I18nProvider({ i18n, routing, children: "x" }) as El);
    expect(reads.n).toBe(1);
    expect(el.type).toBe(Boundary);
    const props = el.props as { routing: object; dest: { t: Record<string, unknown> } };
    expect(props.routing).not.toHaveProperty("use");
    expect(props.dest.t.de).toEqual({ d: "de" });
    expect(props.dest.t.en).toEqual({ d: "en", o: "https://a.test" });
  });

  it("no header (a page rendered without the middleware): as without domains", async () => {
    reads.origin = null;
    const el = await unwrap(I18nProvider({ i18n, routing, children: "x" }) as El);
    expect((el.props.dest as { t: Record<string, unknown> }).t.de).toEqual({ d: "en" });
    reads.origin = "b.test";
  });
});

describe("the server provider when every locale has exactly one domain (fix round 5)", () => {
  const routing = defineRouting({
    locales: ["en", "de", "fr"],
    defaultLocale: "en",
    domains: [
      { domain: "a.test", defaultLocale: "en", locales: ["en", "fr"] },
      { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    ],
    use: [domains()],
  });

  it("reads no header (the page can stay static): the domain follows from the page's locale", () => {
    reads.n = 0;
    for (const [locale, home] of [
      ["en", "a.test"],
      ["fr", "a.test"],
      ["de", "b.test"],
    ] as const) {
      const el = I18nProvider({
        i18n: createI18n({ locale, timeZone: "UTC" }) as ServerInstance,
        routing,
        children: "x",
      }) as El;
      expect(el.type).toBe(Boundary);
      const t = (el.props.dest as { t: Record<string, unknown> }).t;
      // the page's own domain: its locales relative, the other's absolute
      expect(JSON.stringify(t)).toContain(
        home === "a.test"
          ? '"de":{"d":"de","o":"https://b.test"}'
          : '"en":{"d":"en","o":"https://a.test"}',
      );
    }
    expect(reads.n).toBe(0);
  });
});

describe("the server provider without domains", () => {
  it("reads no header and passes no table", () => {
    reads.n = 0;
    const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
    const el = I18nProvider({ i18n, routing, children: "x" }) as El;
    expect(el.type).toBe(Boundary);
    expect(el.props.dest).toBeUndefined();
    expect(reads.n).toBe(0);
  });
});

describe("the cookie rule's client reference: only for a routing with a map", () => {
  const rendered = (routing: ReturnType<typeof defineRouting>) => {
    const el = I18nProvider({ i18n, routing, children: "x" }) as El;
    const kids = el.type === Fragment ? ([] as El[]).concat(el.props.children as El[]) : [el];
    return kids.map((k) => k.type);
  };
  it("a map with pages: the rule, inside its own <Suspense>, beside the boundary", () => {
    const routing = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      pathnames: { "/about": { de: "/ueber" } },
    });
    expect(rendered(routing)).toEqual([Suspense, Boundary]);
    // The rule reads `usePathname()`: under Cache Components a page without
    // `generateStaticParams` fails `next build` unless that read is inside a `<Suspense>`.
    const el = I18nProvider({ i18n, routing, children: "x" }) as El;
    const hole = ([] as El[]).concat(el.props.children as El[])[0]!;
    expect(hole.props.fallback).toBeUndefined();
    expect((hole.props.children as El).type).toBe(MapCookieRule);
  });
  it("no map, or an empty one: the boundary alone (the browser loads none of the matcher)", () => {
    expect(rendered(defineRouting({ locales: ["en", "de"], defaultLocale: "en" }))).toEqual([
      Boundary,
    ]);
    expect(
      rendered(defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames: {} })),
    ).toEqual([Boundary]);
  });
});
