/**
 * O10: `<CanonicalPath/>` and `<MapCookieRule/>` take effect only while mounted. Importing
 * their module does nothing; each registers in an effect and unregisters on unmount (two
 * mounted instances: the last one's unmount ends it).
 */
import React from "react";
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { CanonicalPath } from "../src/routing/CanonicalPath";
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

const tree = (opts: { canonical?: number; rule?: boolean }) => (
  <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
    {Array.from({ length: opts.canonical ?? 0 }, (_, i) => (
      <CanonicalPath key={i} />
    ))}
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

describe("<CanonicalPath/>", () => {
  it("imported, not mounted → no replace", () => {
    const replaced = vi.spyOn(window.history, "replaceState");

    render(tree({}));

    expect(replaced).not.toHaveBeenCalled();
  });

  it("mounted → the prefixed default URL is replaced with the public one", () => {
    const replaced = vi.spyOn(window.history, "replaceState");

    render(tree({ canonical: 1 }));

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });

  it("unmounted → a later landing is not replaced", () => {
    const view = render(tree({ canonical: 1 }));
    view.rerender(tree({}));
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");

    view.rerender(
      <I18nProvider payload={payloadFor("de")} routing={ROUTING}>
        <p>page</p>
      </I18nProvider>,
    );
    window.history.replaceState(null, "", "/en/about");
    view.rerender(tree({}));

    expect(replaced.mock.calls.filter((c) => c[2] === "/about")).toEqual([]);
  });

  it("two mounted, one unmounted → still in effect", () => {
    const view = render(tree({ canonical: 2 }));
    view.rerender(tree({ canonical: 1 }));
    const replaced = vi.spyOn(window.history, "replaceState");

    view.rerender(
      <I18nProvider payload={payloadFor("de")} routing={ROUTING}>
        <CanonicalPath />
      </I18nProvider>,
    );
    window.history.replaceState(null, "", "/en/about");
    view.rerender(tree({ canonical: 1 }));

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
