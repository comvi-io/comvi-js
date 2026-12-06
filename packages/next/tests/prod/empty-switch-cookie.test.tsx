/**
 * Production (`__DEV__` false): a locale whose switch URL on the page being left is `""` (an
 * unusable translated value) is no switch target. Landing on that page in that locale is a plain
 * navigation: where the page has no URL in the cookie's locale, the cookie stays. The unprefixed
 * default page (`prefix-and-default`) and its prefixed twin are two visits with the same values.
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
  locales: ["en", "uk", "fr"],
  defaultLocale: "en",
  localePrefix: "prefix-and-default",
  pathnames: { "/blog/[slug]": { fr: false } },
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
  document.cookie = "comvi_locale=fr; Path=/";
});

describe("production: a locale with no switch URL is no switch", () => {
  it('/blog/hello → /en/blog/hello → /uk/blog/hello with uk { slug: "" }: the cookie stays fr', () => {
    const values = { uk: { slug: "" } };
    window.history.replaceState(null, "", "/blog/hello");
    const view = render(page("en", values));
    window.history.pushState(null, "", "/en/blog/hello");
    view.rerender(page("en", values));
    window.history.pushState(null, "", "/uk/blog/hello");
    view.rerender(page("uk", values));
    expect(cookie()).toBe("fr");
    view.unmount();
  });
});
