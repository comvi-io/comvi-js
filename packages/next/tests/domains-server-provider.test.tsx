// @vitest-environment node
/**
 * Routing contract 5.4, the server side of the links (lot D1-Next C): with domains the server
 * `<I18nProvider routing>` reads the request's domain from the middleware's request header and
 * hands the browser's provider a table of destinations (data); without domains it reads no
 * header (no dynamic read for an app that does not use them). It hands over no routing at all:
 * the browser reads the module `withComvi()` generates.
 */
import { type ReactElement } from "react";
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

const { I18nProvider } = await import("../src/server/RoutedProvider");
const { RoutedBoundary: Boundary } = await import("../src/routing/Boundary");
const { defineRouting } = await import("../src/routing/defineRouting");
const { domains } = await import("../src/routing/domains");

const i18n = createI18n({ locale: "de", timeZone: "UTC" }) as ServerInstance;
// de on both domains: the domain does not follow from the locale, the provider reads the request
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
] as const;

type El = ReactElement<Record<string, unknown>>;
/** The provider's element: the boundary (O10: no cookie rule of its own beside it). */
const bare = (el: El): El => el;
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

  it("reads the request's domain and hands over the destinations, no routing", async () => {
    reads.n = 0;
    const el = await unwrap(I18nProvider({ i18n, routing, children: "x" }) as El);
    expect(reads.n).toBe(1);
    expect(el.type).toBe(Boundary);
    const props = el.props as { routing?: object; dest: { t: Record<string, unknown> } };
    expect(props.routing).toBeUndefined();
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

describe("the cookie rule is opt-in (O10): the provider renders the boundary alone", () => {
  it("with a map or without one: no cookie rule of its own (the app renders <MapCookieRule/>)", () => {
    const maps: (Record<string, Record<string, string>> | undefined)[] = [
      { "/about": { de: "/ueber" } },
      {},
      undefined,
    ];
    for (const pathnames of maps) {
      const el = I18nProvider({
        i18n,
        routing: defineRouting({ locales: ["en", "de"], defaultLocale: "en", pathnames }),
        children: "x",
      }) as El;
      expect(el.type).toBe(Boundary);
    }
  });
});
