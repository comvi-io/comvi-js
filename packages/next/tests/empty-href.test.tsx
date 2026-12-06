/**
 * Lot D2 fix round S5: `""` means "no URL" everywhere, so a path function's answer cannot turn
 * into the home page when it is passed on. `getPathname({ href: "" })` is `""`; an object href
 * whose `pathname` is `""` behaves as `""`: the inert link, no router call, `redirect` throws
 * `no_url`. The root is written `"/"`.
 */
import React from "react";
import { render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, useLocalizedRouter } from "../src/navigation";
import { switchLocalePath } from "../src/routing/switch";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children, ...rest }: { href: unknown; children?: React.ReactNode }) =>
      react.createElement("a", { href: String(href), ...rest }, children),
  };
});
const nav = vi.hoisted(() => ({
  pathname: "/about",
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() },
  redirect: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
  redirect: nav.redirect,
}));
const { createRedirect } = await import("../src/routing/redirect");

const MAP: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: { "/about": { de: false } },
};
const routing = defineRouting(MAP);
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

beforeEach(() => {
  for (const f of Object.values(nav.router)) f.mockClear();
  nav.redirect.mockClear();
});

describe('"" is "no URL"', () => {
  const getPathname = createGetPathname(routing);

  it('getPathname: "" and { pathname: "" } give "", the root is "/"', () => {
    expect(getPathname({ locale: "de", href: "" })).toBe("");
    expect(getPathname({ locale: "de", href: { pathname: "" } })).toBe("");
    expect(getPathname({ locale: "de", href: "/" })).toBe("/de");
  });

  it('a switch path\'s "" passed on stays "", never the home page', () => {
    const none = switchLocalePath(routing, "/en/about", "en", "de");
    expect(none).toBe("");
    expect(getPathname({ locale: "de", href: none })).toBe("");
  });

  it('getAlternates of "" lists nothing', () => {
    expect(getAlternates(routing, { locale: "de", href: "" })).toEqual({});
  });

  it('<Link href={{ pathname: "" }}> is the inert link', () => {
    render(
      <Link href={{ pathname: "" }} data-testid="empty">
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("empty");
    expect(a.hasAttribute("href")).toBe(false);
    expect(a.getAttribute("aria-disabled")).toBe("true");
  });

  it('push/replace/prefetch({ pathname: "" }) make no router call', () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper }).result.current;
    r.push({ pathname: "" });
    r.replace({ pathname: "" }, { locale: "de" });
    r.prefetch({ pathname: "" });
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(nav.router.replace).not.toHaveBeenCalled();
    expect(nav.router.prefetch).not.toHaveBeenCalled();
  });

  it('redirect({ href: { pathname: "" } }) throws no_url', () => {
    const { redirect } = createRedirect(routing);
    expect(() => redirect({ href: { pathname: "" }, locale: "de" })).toThrow(
      expect.objectContaining({ code: "no_url" }),
    );
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});
