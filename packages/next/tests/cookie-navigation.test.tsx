/**
 * The browser's record of a landed client navigation, driven through the routing provider and
 * the map's cookie rule as an app renders them (`<MapCookieRule>` beside `<I18nProvider>`),
 * over several navigations: the previous page is the page actually being left, a page with
 * translated parameter values is one page in every locale, and an unreadable cookie is no cookie.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { MapCookieRule } from "../src/client/MapCookieRule";
import { LocaleParams } from "../src/routing/LocaleParams";
import { resetCommittedLocale } from "../src/routing/context";
import type { LocaleParamsValue, RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

const ROUTING: RoutingConfig = {
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: { "/about": { uk: false }, "/contact": {}, "/blog/[slug]": { de: false } },
};

const page = (locale: string, values?: LocaleParamsValue) => (
  <>
    <MapCookieRule />
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      {values ? <LocaleParams value={values} /> : <p>page</p>}
    </I18nProvider>
  </>
);

const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];
const setCookie = (value: string) => {
  document.cookie = `comvi_locale=${value}; Path=/`;
};

/** A document load, then client navigations: the provider re-renders on the same root. */
function visit(first: string, locale: string, values?: LocaleParamsValue) {
  window.history.replaceState(null, "", first);
  const view = render(page(locale, values));
  return (path: string, next: string, nextValues?: LocaleParamsValue) => {
    window.history.pushState(null, "", path);
    view.rerender(page(next, nextValues));
  };
}

beforeEach(() => {
  resetCommittedLocale();
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
});

describe("the previous page is the page being left", () => {
  it("/de/about → soft /de/contact → plain link /en/about: /about has no uk URL, uk is kept", () => {
    setCookie("uk");
    const go = visit("/de/about", "de");
    go("/de/contact", "de");
    go("/en/about", "en");
    expect(cookie()).toBe("uk");
  });

  it("/de/contact → soft /de/about → plain link /en/about: the same page in another locale, en", () => {
    setCookie("uk");
    const go = visit("/de/contact", "de");
    go("/de/about", "de");
    go("/en/about", "en");
    expect(cookie()).toBe("en");
  });
});

describe("translated parameter values: one page in every locale", () => {
  it("the switch from /en/blog/hello (values uk: pryvit) to /uk/blog/pryvit records uk", () => {
    setCookie("de");
    const values = { uk: { slug: "pryvit" } };
    const go = visit("/en/blog/hello", "en", values);
    go("/uk/blog/pryvit", "uk", values);
    expect(cookie()).toBe("uk");
  });

  it("a plain link to another post in uk keeps de (the page has no German URL)", () => {
    setCookie("de");
    const go = visit("/en/blog/hello", "en", { uk: { slug: "pryvit" } });
    go("/uk/blog/inshe", "uk");
    expect(cookie()).toBe("de");
  });
});
