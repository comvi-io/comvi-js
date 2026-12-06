/**
 * Development: the server hands the routed boundary the hash of the routing it renders with
 * (`h`); the browser compares it with the hash in the module `withComvi()` generated for
 * `next dev`, and warns once when they differ (a stale module: a routing that reads
 * `process.env`, or a change the watcher missed).
 */
import { type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "@comvi/core";
import { handover } from "@comvi/core/ssr";
import type { ServerInstance } from "../src/server/getI18n";

const data = vi.hoisted(() => ({
  module: {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    localeCookie: "comvi_locale",
    h: "generated",
  } as Record<string, unknown>,
}));
vi.mock("@comvi/next/routing-data", () => ({ default: data.module }));

const { I18nProvider } = await import("../src/server/RoutedProvider");
const { RoutedBoundary } = await import("../src/routing/Boundary");

const i18n = createI18n({ locale: "en", timeZone: "UTC" }) as ServerInstance;
const props = (h?: string) => ({
  payload: handover(i18n),
  settings: {},
  ...(h === undefined ? {} : { h }),
});

afterEach(() => vi.resetModules());

describe("the routed provider's staleness check (development)", () => {
  it("the server provider hands the boundary its routing's hash", () => {
    const routing = {
      locales: ["en", "uk"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: "comvi_locale",
      pathnames: {},
      use: [],
    } as never;

    const el = I18nProvider({ i18n, routing, children: "x" }) as ReactElement<{ h?: string }>;

    // the hash withComvi() writes for the same routing (tests/with-comvi-routing.test.ts)
    expect(el.props.h).toBe("tig4ct");
  });

  it("a hash that differs from the generated module's → one warning, naming the restart", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    renderToString(<RoutedBoundary {...props("server")}>x</RoutedBoundary>);
    renderToString(<RoutedBoundary {...props("server")}>x</RoutedBoundary>);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "[@comvi/next] The browser's routing (.comvi/routing.js",
    );
    expect(String(warn.mock.calls[0]?.[0])).toContain("restart next dev");
  });

  it("the same hash → no warning", async () => {
    vi.resetModules();
    const { RoutedBoundary: Fresh } = await import("../src/routing/Boundary");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    renderToString(<Fresh {...props("generated")}>x</Fresh>);

    expect(warn).not.toHaveBeenCalled();
  });

  it("no hash from the server (a production server) → no warning", async () => {
    vi.resetModules();
    const { RoutedBoundary: Fresh } = await import("../src/routing/Boundary");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    renderToString(<Fresh {...props()}>x</Fresh>);

    expect(warn).not.toHaveBeenCalled();
  });
});
