/**
 * A navigation that names its locale records it in the cookie when it goes to a page of this
 * app, judged on the DESTINATION, after normalisation: `/..//catalog` is the local path
 * `/de/catalog`, so the switch records `de`. An origin-less href a browser reads as `//host`
 * (`{ pathname: "//catalog" }`, `\\catalog`, a string written `//host`) leaves the site: no
 * URL (the href rule), no navigation and no cookie.
 */
import React from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link, useLocalizedRouter } from "../src/navigation";
import type { Href, RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  const { formatUrl } = await import("next/dist/shared/lib/router/utils/format-url.js");
  return {
    default: ({
      href,
      children,
      prefetch: _prefetch,
      ...rest
    }: {
      href: unknown;
      prefetch?: unknown;
      children?: React.ReactNode;
    }) =>
      react.createElement(
        "a",
        {
          href: typeof href === "string" ? href : formatUrl(href as never),
          ...rest,
          onClick: (e: { preventDefault(): void }) => {
            (rest as { onClick?: (e: unknown) => void }).onClick?.(e);
            e.preventDefault();
          },
        },
        children,
      ),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const ROUTING: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
    {children}
  </I18nProvider>
);
const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];

beforeEach(() => {
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
});

const LOCAL: [string, Href][] = [
  ["an object whose pathname is /..//catalog", { pathname: "/..//catalog" }],
  ["a string /x/..//catalog", "/x/..//catalog"],
];
const OFF: [string, Href][] = [
  ["an object whose pathname is //catalog", { pathname: "//catalog" }],
  ["a string of two backslashes", "\\\\catalog"],
  ["a string with a leading space", " //catalog"],
  ["a string written //host", "//cdn.example.com/x"],
];

describe("the switch's cookie follows the normalised destination", () => {
  it.each(LOCAL)("<Link locale>: %s → /de/catalog, records de", (_, href) => {
    render(
      <Link href={href} locale="de" data-testid="l">
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("l");

    fireEvent.click(a);

    expect(a.getAttribute("href")).toBe("/de/catalog");
    expect(cookie()).toBe("de");
  });

  it.each(LOCAL)("push(href, { locale }): %s → /de/catalog, records de", (_, href) => {
    router.push.mockClear();
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });

    result.current.push(href, { locale: "de" });

    expect(router.push.mock.calls[0]?.[0]).toBe("/de/catalog");
    expect(cookie()).toBe("de");
  });

  it.each(OFF)("%s leaves the site: no URL, no navigation, no cookie", (_, href) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    router.push.mockClear();
    render(
      <Link href={href} locale="de" data-testid="l">
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("l");
    fireEvent.click(a);
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    result.current.push(href, { locale: "de" });

    expect(a.hasAttribute("href")).toBe(false);
    expect(router.push).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(cookie()).toBe(undefined);
    assign.mockRestore();
  });
});
