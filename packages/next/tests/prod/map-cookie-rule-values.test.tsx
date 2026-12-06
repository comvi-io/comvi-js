/**
 * Production (`__DEV__` false): `<LocaleParams>` promises that unusable translated values throw
 * nowhere, the locale just has no switch URL. The map's cookie rule reads the values of the page
 * being left on every landed navigation; a value the core refuses (`""`, `".."`, a name the page
 * does not have) must leave that page's own identity in place, never throw from the provider's
 * effect.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "../helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../../src/routing/Boundary";
import { MapCookieRule } from "../../src/client/MapCookieRule";
import { LocaleParams } from "../../src/routing/LocaleParams";
import { resetCommittedLocale } from "../../src/routing/context";
import type { LocaleParamsValue, RoutingConfig } from "../../src/routing/types";
import { asData } from "../helpers/table";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "../helpers/opt-ins";
withCanonicalPath();

const ROUTING: RoutingConfig = asData({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: { "/about": {}, "/blog/[slug]": { de: "/artikel/[slug]", uk: false } },
});

const page = (locale: string, values?: LocaleParamsValue) => (
  <>
    <MapCookieRule />
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      {values ? <LocaleParams value={values} /> : <p>page</p>}
    </I18nProvider>
  </>
);

const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];

beforeEach(() => {
  resetCommittedLocale();
  document.cookie = "comvi_locale=en; Path=/";
});

describe("production: the cookie rule never throws on the values of the page it leaves", () => {
  it.each([
    ["an empty value (a CMS post with no German slug)", { de: { slug: "" } }],
    ["a dot segment", { de: { slug: ".." } }],
    ["a misspelt parameter name", { de: { slugg: "hallo" } }],
  ])("%s: /en/blog/hello → /de/about lands and records de", (_, values) => {
    window.history.replaceState(null, "", "/en/blog/hello");
    const view = render(page("en", values as LocaleParamsValue));
    window.history.pushState(null, "", "/de/about");
    expect(() => view.rerender(page("de"))).not.toThrow();
    expect(cookie()).toBe("de");
    view.unmount();
  });

  // The post has no uk URL, so landing on it records only as a switch: with the values the
  // page left names /de/artikel/hallo, the same page.
  it("usable values still name the page: /en/blog/hello (de: hallo) → /de/artikel/hallo is a switch", () => {
    document.cookie = "comvi_locale=uk; Path=/";
    window.history.replaceState(null, "", "/en/blog/hello");
    const values = { de: { slug: "hallo" } };
    const view = render(page("en", values));
    window.history.pushState(null, "", "/de/artikel/hallo");
    view.rerender(page("de", values));
    expect(cookie()).toBe("de");
    view.unmount();
  });
});
