/**
 * O10: `<MapCookieRule/>` takes effect only while mounted. Importing its module does nothing; it
 * registers in an effect and unregisters on unmount. The canonical replace is the routed
 * provider's own: no component to mount.
 */
import React from "react";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { MapCookieRule } from "../src/client/MapCookieRule";
import { cookieAfterNavigation, resetCommittedLocale } from "../src/routing/context";
import { defineRouting } from "../src/routing/defineRouting";
import type { RoutingConfig } from "../src/routing/types";
import { withTable } from "./helpers/table";

const ROUTING: RoutingConfig = {
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  pathnames: { "/about": { uk: false } },
};

const tree = (opts: { rule?: boolean }) => (
  <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
    {opts.rule ? <MapCookieRule /> : null}
    <p>page</p>
  </I18nProvider>
);

/** A landed switch to `de` from `/uk-page`… the map's rule keeps a `uk` cookie on `/about`. */
const landed = () =>
  cookieAfterNavigation(
    withTable(defineRouting(ROUTING)) as never,
    "de",
    "en",
    "/en/about",
    "/de/other",
    "uk",
  );

beforeEach(() => {
  resetCommittedLocale();
  window.history.replaceState(null, "", "/en/about");
});

describe("the canonical replace", () => {
  it("is the routed provider's own: nothing mounted → the prefixed default URL is replaced with the public one", async () => {
    const replaced = vi.spyOn(window.history, "replaceState");

    render(tree({}));
    await new Promise((r) => setTimeout(r));

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });
});

describe("<MapCookieRule/>", () => {
  it("imported, not mounted → a landed switch records its locale (no rule)", () => {
    render(tree({}));

    expect(landed()).toBe("en");
  });

  it("mounted → the map's rule decides: no uk URL for /about, the uk cookie stays", () => {
    render(tree({ rule: true }));

    expect(landed()).toBeUndefined();
  });

  it("unmounted → no rule again", () => {
    const view = render(tree({ rule: true }));

    view.unmount();

    expect(landed()).toBe("en");
  });
});
