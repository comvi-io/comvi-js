/**
 * Production (`__DEV__` false): the translated values the cookie rule reads are those the page
 * being left gave on THIS visit. Values a page gave on an earlier visit are stale: a revisit
 * without `<LocaleParams>` followed by a plain link to its former Ukrainian slug is not a switch.
 */
import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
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
  pathnames: { "/contact": {}, "/blog/[slug]": { de: false } },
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
  document.cookie = "comvi_locale=de; Path=/";
});

function visit(first: string, locale: string, values?: LocaleParamsValue) {
  window.history.replaceState(null, "", first);
  const view = render(page(locale, values));
  return {
    go(path: string, next: string, nextValues?: LocaleParamsValue) {
      window.history.pushState(null, "", path);
      view.rerender(page(next, nextValues));
    },
    view,
  };
}

it("values of an earlier visit: /en/blog/hello (uk: pryvit) → /en/contact → /en/blog/hello (none) → /uk/blog/pryvit keeps de", () => {
  const { go, view } = visit("/en/blog/hello", "en", { uk: { slug: "pryvit" } });
  go("/en/contact", "en");
  go("/en/blog/hello", "en");
  go("/uk/blog/pryvit", "uk");
  expect(cookie()).toBe("de");
  view.unmount();
});

it("values of this visit: /en/blog/hello (uk: pryvit) → /uk/blog/pryvit is a switch, uk", () => {
  const { go, view } = visit("/en/blog/hello", "en", { uk: { slug: "pryvit" } });
  go("/uk/blog/pryvit", "uk", { uk: { slug: "pryvit" } });
  expect(cookie()).toBe("uk");
  view.unmount();
});
