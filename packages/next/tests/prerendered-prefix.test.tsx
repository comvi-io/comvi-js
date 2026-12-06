/**
 * A prerendered page of a locale with a custom prefix (review R2c B1): on the server Next's
 * `usePathname()` is the INTERNAL path, whose first segment is the locale CODE (`/[locale]`),
 * while the browser has the public one with the prefix. Both must read as the same page, or
 * the static HTML carries wrong switcher hrefs and React reports a hydration mismatch.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { defineRouting } from "../src/routing/defineRouting";
import { usePathname, useSwitchLocalePath } from "../src/routing/hooks";
import { pathWithoutLocale } from "../src/routing/utils";
import { currentPage } from "../src/routing/switch";
import type { RoutingConfig } from "../src/routing/types";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation.js", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({}),
}));

const routing = defineRouting({
  locales: ["en", "en-GB", "de"],
  defaultLocale: "en",
  localePrefixes: { "en-GB": "/uk" },
  pathnames: { "/about": { "en-GB": "/about-us", de: "/ueber-uns" } },
} as RoutingConfig);

function Probe() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <p>
      {usePathname()}|{switchLocalePath("en")}|{switchLocalePath("de")}|{switchLocalePath("en-GB")}
    </p>
  );
}

function serverHtml(pathname: string, locale: string) {
  nav.pathname = pathname;
  return renderToStaticMarkup(
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      <Probe />
    </I18nProvider>,
  );
}

describe("a prerendered page of a custom-prefix locale (R2c B1)", () => {
  it("the internal path (the code) and the public one (the prefix) render the same HTML", () => {
    const internal = serverHtml("/en-GB/about-us", "en-GB");
    const browser = serverHtml("/uk/about-us", "en-GB");
    expect(internal).toBe("<p>/about|/en/about|/de/ueber-uns|/uk/about-us</p>");
    expect(browser).toBe(internal);
  });

  it("the root of the locale, internal and public", () => {
    expect(serverHtml("/en-GB", "en-GB")).toBe(serverHtml("/uk", "en-GB"));
    expect(serverHtml("/en-GB", "en-GB")).toContain("<p>/|/en|/de|/uk</p>");
  });

  it("one helper: the current locale's prefix or its code, never another locale's code", () => {
    expect(pathWithoutLocale(routing, "/en-GB/about-us", "en-GB")).toBe("/about-us");
    expect(pathWithoutLocale(routing, "/uk/about-us", "en-GB")).toBe("/about-us");
    expect(pathWithoutLocale(routing, "/de/ueber-uns", "de")).toBe("/ueber-uns");
    // another locale's code with a custom prefix is no prefix
    expect(pathWithoutLocale(routing, "/en-GB/about-us", "en")).toBe("/en-GB/about-us");
    expect(currentPage(routing, "/en-GB/about-us", "en-GB").ref).toEqual({
      key: "/about",
      captures: {},
    });
  });
});
