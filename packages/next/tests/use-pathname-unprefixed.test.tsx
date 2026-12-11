/**
 * `usePathname()` reads the page as the locale switcher does: under `never` a path of another
 * locale of the shared unprefixed table (`/artikel/hello`, DE's slug, with EN selected) is that
 * page, so `usePathname()` is its canonical path (`/blog/hello`), the page the switcher switches.
 */
import React from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { usePathname, useSwitchLocalePath } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";

const browser = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => browser.pathname,
  useRouter: () => ({}),
}));

const MAP: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "never",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" }, "/about": { de: "/ueber" } },
};
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("usePathname() under never reads the shared unprefixed table", () => {
  it("/artikel/hello with EN selected → /blog/hello", () => {
    browser.pathname = "/artikel/hello";

    const { result } = renderHook(() => usePathname(), { wrapper });

    expect(result.current).toBe("/blog/hello");
  });

  it("/ueber with EN selected → /about, the page the switcher switches", () => {
    browser.pathname = "/ueber";

    const { result } = renderHook(() => [usePathname(), useSwitchLocalePath()("de")], {
      wrapper,
    });

    expect(result.current).toEqual(["/about", "/de/ueber"]);
  });
});
