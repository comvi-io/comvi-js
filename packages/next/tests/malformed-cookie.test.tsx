/**
 * An unreadable locale cookie (`%`, a cut percent-encoding) is no cookie: the routing provider
 * and the middleware never throw on it.
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { MapCookieRule } from "../src/client/MapCookieRule";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { resetCommittedLocale } from "../src/routing/context";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

const ROUTING: RoutingConfig = {
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: { "/about": { uk: false }, "/contact": {}, "/blog/[slug]": { de: false } },
};

const page = (locale: string) => (
  <>
    <MapCookieRule />
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      <p>page</p>
    </I18nProvider>
  </>
);

const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];
const setCookie = (value: string) => {
  document.cookie = `comvi_locale=${value}; Path=/`;
};

/** A document load, then client navigations: the provider re-renders on the same root. */
function visit(first: string, locale: string) {
  window.history.replaceState(null, "", first);
  const view = render(page(locale));
  return (path: string, next: string) => {
    window.history.pushState(null, "", path);
    view.rerender(page(next));
  };
}

beforeEach(() => {
  resetCommittedLocale();
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
});

describe("an unreadable cookie is no cookie", () => {
  it.each(["%", "%E0%A4%A"])(
    "comvi_locale=%s: the provider renders and records the switch",
    (raw) => {
      setCookie(raw);
      const go = visit("/en/about", "en");
      expect(() => go("/de/about", "de")).not.toThrow();
      expect(cookie()).toBe("de");
    },
  );

  it.each(["%", "%E0%A4%A"])(
    "comvi_locale=%s: the middleware answers as without a cookie",
    (raw) => {
      const at = (cookieHeader?: string) => {
        const headers: Record<string, string> = {
          "sec-fetch-dest": "document",
          "accept-language": "de",
        };
        if (cookieHeader) headers.cookie = cookieHeader;
        const response = createMiddleware(ROUTING)(new NextRequest("https://a.test/", { headers }));
        return [response.status, response.headers.get("location")];
      };
      expect(at(`comvi_locale=${raw}`)).toEqual(at());
    },
  );
});
