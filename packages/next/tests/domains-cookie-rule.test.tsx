/**
 * With domains the browser's cookie rule and the middleware's must decide alike: both read the
 * cookie locale's URL at ITS destination (the domain that serves it, where it may be the
 * unprefixed default) and resolve the page with the same unprefixed locales. Here the page
 * `/[section]/info` with section "en" has no `de` URL: `de` is b.test's unprefixed default, so
 * its path `/en/info` would read as the `en` prefix. Landing on `/fr/en/info` keeps the `de`
 * cookie in both: a document load (the middleware, `domains-middleware.test.ts`) and a client
 * navigation (the browser, here).
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { I18nProvider } from "../src/client/I18nProvider";
import { MapCookieRule } from "../src/client/MapCookieRule";
import { resetCommittedLocale } from "../src/routing/context";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";
import { destProps } from "../src/server/destProps";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

const CONFIG: RoutingConfig = {
  locales: ["en", "fr", "de"],
  defaultLocale: "en",
  pathnames: { "/[section]/info": {} },
  domains: [
    { domain: "a.test", defaultLocale: "en", locales: ["en", "fr"] },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  ],
  use: [domains()],
};
const routing = defineRouting(CONFIG);

const page = (locale: string) => (
  <>
    <MapCookieRule />
    <I18nProvider payload={payloadFor(locale)} {...destProps(routing, "a.test")}>
      <p>page</p>
    </I18nProvider>
  </>
);

beforeEach(() => {
  resetCommittedLocale();
  document.cookie = "comvi_locale=de; Path=/";
});

describe("domains: the browser's cookie rule agrees with the middleware's", () => {
  it("a client navigation a.test/ → /fr/en/info with cookie de: the browser keeps de", () => {
    window.history.replaceState(null, "", "/");
    const view = render(page("en"));
    window.history.pushState(null, "", "/fr/en/info");
    view.rerender(page("fr"));
    expect(/(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1]).toBe("de");
    view.unmount();
  });
});
