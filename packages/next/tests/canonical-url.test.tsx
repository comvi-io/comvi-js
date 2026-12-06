/**
 * The address bar after a locale switch.
 *
 * A switch navigates to the locale-prefixed URL, which the middleware redirects
 * to the public one (`/en/about` → `/about` under `as-needed`). Next 16 answers
 * a REPEATED switch from its client cache and keeps the URL that was asked
 * for, so the page was right and the address bar said `/en/about`. The routing
 * provider puts the public URL back, as the middleware would have.
 *
 * The provider reads the browser's own URL, never `next/navigation`: the client
 * entry has to import in plain Node ESM, where that specifier does not resolve
 * (`tests/dist/native-esm-rich-text.dist.test.ts`). It looks again whenever the
 * locale it renders in changes, which is what a switch is.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { resetCommittedLocale } from "../src/routing/context";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

const ROUTING: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };

const renderAt = (url: string, locale: string, routing?: RoutingConfig) => {
  window.history.replaceState(null, "", url);
  const replaced = vi.spyOn(window.history, "replaceState");
  render(
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      <p>page</p>
    </I18nProvider>,
  );
  return replaced;
};

describe("the routing provider keeps the public URL in the address bar", () => {
  it("as-needed, the default locale's prefixed URL → replaced with the unprefixed one, query and hash kept", () => {
    const replaced = renderAt("/en/about?tab=team#top", "en", ROUTING);

    expect(replaced).toHaveBeenCalledTimes(1);
    expect(replaced).toHaveBeenCalledWith(null, "", "/about?tab=team#top");
  });

  it("as-needed, the default locale's prefixed root → replaced with /", () => {
    const replaced = renderAt("/en", "en", ROUTING);

    expect(replaced).toHaveBeenCalledWith(null, "", "/");
  });

  it("never, any locale's prefixed URL → replaced with the unprefixed one", () => {
    const replaced = renderAt("/de/about", "de", { ...ROUTING, localePrefix: "never" });

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });

  it.each([
    ["as-needed, another locale's prefixed URL", "/de/about", "de", ROUTING],
    ["as-needed, an unprefixed URL", "/about", "en", ROUTING],
    [
      "always, the default locale's prefixed URL",
      "/en/about",
      "en",
      { ...ROUTING, localePrefix: "always" },
    ],
    ["a path that only starts with a locale's letters", "/enter", "en", ROUTING],
  ] as const)("%s → left alone", (_name, url, locale, routing) => {
    const replaced = renderAt(url, locale, routing);

    expect(replaced).not.toHaveBeenCalled();
  });

  it("a switch that arrives as a new locale on the same provider → the URL it landed on is put right", () => {
    window.history.replaceState(null, "", "/de/about");
    const tree = (locale: string) => (
      <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
        <p>page</p>
      </I18nProvider>
    );
    const { rerender } = render(tree("de"));
    // What Next 16 leaves in the address bar for a repeated switch to `en`.
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");

    rerender(tree("en"));

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });
});

describe("the routing provider records a landed navigation to a prefixed URL (2.4)", () => {
  const clearCookie = () => {
    document.cookie = "comvi_locale=; Path=/; Max-Age=0";
  };
  const tree = (locale: string) => (
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      <p>page</p>
    </I18nProvider>
  );

  beforeEach(() => {
    resetCommittedLocale();
    clearCookie();
  });

  it("the [locale] segment remounts the provider on a locale change: the write still happens", () => {
    window.history.replaceState(null, "", "/uk/about");
    const first = render(tree("uk"));
    first.unmount();

    window.history.replaceState(null, "", "/de/about");
    render(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("the first page of a document and a same-locale render write nothing", () => {
    window.history.replaceState(null, "", "/de/about");
    const { rerender } = render(tree("de"));
    rerender(tree("de"));

    expect(document.cookie).not.toMatch(/comvi_locale=[a-z]/);
  });

  it("basePath /shop: /shop/de/about is read without the base and records de", () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
    window.history.replaceState(null, "", "/shop/about");
    const first = render(tree("en"));
    first.unmount();
    window.history.replaceState(null, "", "/shop/de/about");
    render(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("basePath /en (the default locale's code): /en/about is the app's /about, not a prefix to clean", () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/en");
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(tree("en"));

    expect(replaced).not.toHaveBeenCalled();
  });

  it("basePath /shop: the default locale's prefix is cleaned and the base is kept once", () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
    window.history.replaceState(null, "", "/shop/en/about?x=1");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(tree("en"));

    expect(replaced).toHaveBeenCalledWith(null, "", "/shop/about?x=1");
  });

  it("a plain link /about → /de/about: the new locale is written in the browser", () => {
    clearCookie();
    window.history.replaceState(null, "", "/about");
    const { rerender } = render(tree("en"));
    expect(document.cookie).not.toMatch(/comvi_locale=[a-z]/);

    window.history.replaceState(null, "", "/de/about");
    rerender(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("a plain link /de/about → /about: an unprefixed URL records nothing", () => {
    clearCookie();
    document.cookie = "comvi_locale=de; Path=/";
    window.history.replaceState(null, "", "/de/about");
    const { rerender } = render(tree("de"));

    window.history.replaceState(null, "", "/about");
    rerender(tree("en"));

    expect(document.cookie).toContain("comvi_locale=de");
  });
});
