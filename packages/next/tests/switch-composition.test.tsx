/**
 * Lot C1-Next fix round item 1: `<Link href={switchLocalePath(l)} locale={l}>` (the documented
 * composition) is the inert link where the page has no URL in `l` (`""`): `href=""` WITH an
 * explicit `locale` is "no URL". Without `locale`, `href=""` keeps lot B's pinned meaning.
 * `push`/`replace("", { locale })` call no router and write no cookie.
 */
import React from "react";
import { act, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { I18nProvider } from "../src/client/I18nProvider";
import { Link, useLocalizedRouter, useSwitchLocalePath } from "../src/index";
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
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));

const MAP: RoutingConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/about": { de: false }, "/admin": false },
};
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

function Switcher() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <>
      {["de", "fr"].map((l) => (
        <Link key={l} href={switchLocalePath(l)} locale={l} data-testid={`sw-${l}`}>
          {l}
        </Link>
      ))}
    </>
  );
}

beforeEach(() => {
  for (const f of Object.values(nav.router)) f.mockClear();
  document.cookie = "comvi_locale=en; path=/";
});

describe("<Link href={switchLocalePath(l)} locale={l}>", () => {
  it("a page switched off in de: the de link is inert, fr is a link; a click on de writes nothing", () => {
    nav.pathname = "/about";
    render(<Switcher />, { wrapper });
    const de = screen.getByTestId("sw-de");
    expect(de.hasAttribute("href")).toBe(false);
    expect(de.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("sw-fr").getAttribute("href")).toBe("/fr/about");
    act(() => de.click());
    expect(document.cookie).toContain("comvi_locale=en");
  });

  it("a page outside i18n: every switch link is inert", () => {
    nav.pathname = "/admin";
    render(<Switcher />, { wrapper });
    for (const l of ["de", "fr"])
      expect(screen.getByTestId(`sw-${l}`).getAttribute("aria-disabled")).toBe("true");
  });

  it("href=\"\" without locale keeps lot B's meaning (the current locale's root)", () => {
    render(
      <Link href="" data-testid="plain">
        x
      </Link>,
      { wrapper },
    );
    expect(screen.getByTestId("plain").getAttribute("href")).toBe("/");
  });

  it('push/replace("", { locale }) call no router and write no cookie', () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper }).result.current;
    r.push("", { locale: "de" });
    r.replace("", { locale: "fr" });
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(nav.router.replace).not.toHaveBeenCalled();
    expect(document.cookie).toContain("comvi_locale=en");
  });
});
