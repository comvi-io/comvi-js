// @vitest-environment node
/**
 * Routing contract 5.4, the server side of the links (lot D1-Next C): with domains the server
 * `<I18nProvider routing>` reads the request's domain from the middleware's request header and
 * hands the browser's provider a table of destinations (data); without domains it reads no
 * header (no dynamic read for an app that does not use them). The routing it hands over never
 * carries `use` (functions a Client Component cannot receive).
 */
import { type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "@comvi/core";
import type { ServerInstance } from "../src/server/getI18n";

const reads = vi.hoisted(() => ({ n: 0, origin: "https://b.test" as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => {
    reads.n++;
    return new Headers(reads.origin === null ? {} : { "x-comvi-origin": reads.origin });
  },
}));

const { I18nProvider } = await import("../src/server/I18nProvider");
const { I18nProvider: Boundary } = await import("../src/client/I18nProvider");
const { defineRouting } = await import("../src/routing/defineRouting");
const { domains } = await import("../src/routing/domains");

const i18n = createI18n({ locale: "de", timeZone: "UTC" }) as ServerInstance;
const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
] as const;

type El = ReactElement<Record<string, unknown>>;
const unwrap = async (el: El): Promise<El> =>
  el.type === Boundary ? el : ((await (el.type as (p: unknown) => Promise<El>)(el.props)) as El);

describe("the server provider with domains", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    domains: DOMAINS,
    use: [domains],
  });

  it("reads the request's domain and hands over the destinations, the routing as data", async () => {
    reads.n = 0;
    const el = await unwrap(I18nProvider({ i18n, routing, children: "x" }) as El);
    expect(reads.n).toBe(1);
    expect(el.type).toBe(Boundary);
    const props = el.props as { routing: object; dest: { t: Record<string, unknown[]> } };
    expect(props.routing).not.toHaveProperty("use");
    expect(props.dest.t.de![0]).toEqual({ d: "de" });
    expect(props.dest.t.en![0]).toEqual({ d: "en", o: "https://a.test" });
  });

  it("no header (a page rendered without the middleware): as without domains", async () => {
    reads.origin = null;
    const el = await unwrap(I18nProvider({ i18n, routing, children: "x" }) as El);
    expect((el.props.dest as { t: Record<string, unknown[]> }).t.de![0]).toEqual({ d: "en" });
    reads.origin = "https://b.test";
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
