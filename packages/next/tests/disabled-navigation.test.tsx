/**
 * Lot C1-Next item B: `false` in navigation and alternates (routing contract 5.3, the
 * critic's revision-10 bullets; design note D.6).
 *
 * - A locale where the page is `false`: `getPathname` gives `""`, `<Link locale>` is the inert
 *   link, `push`/`replace`/`prefetch` call no router and write no cookie, `getAlternates`
 *   leaves the locale out (`{}` in that locale) — all WITHOUT a warning: `false` is the
 *   app's own configuration, not a mistake.
 * - A page outside i18n (`"/admin": false`): every link to it is its key path, never
 *   prefixed, in every mode and locale (a switch too); it has no alternates (`{}`);
 *   `usePathname` on it is its own path.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting, getAlternates } from "../src/index";
import { Link, useLocalizedRouter, usePathname } from "../src/navigation";
import type { LocalePrefixMode, RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      {
        href,
        prefetch,
        children,
        ...rest
      }: { href: unknown; prefetch?: unknown; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement(
        "a",
        {
          "data-next-link": "",
          "data-prefetch": JSON.stringify(prefetch ?? null),
          href: typeof href === "string" ? href : JSON.stringify(href),
          ...rest,
          ref,
        },
        children,
      );
    }),
  };
});
const nav = vi.hoisted(() => ({
  pathname: "/about" as string,
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));

const MAP = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: {
    "/about": { de: false, fr: "/a-propos" },
    "/admin": false,
    "/tools/[...path]": false,
  },
} satisfies RoutingConfig;

/** The map in another mode; under `never` without `/about` (`unprefixed_false`). */
const with_ = (localePrefix: LocalePrefixMode): RoutingConfig => {
  const { "/about": about, ...rest } = MAP.pathnames;
  return {
    ...MAP,
    localePrefix,
    pathnames: localePrefix === "never" ? rest : { ...rest, "/about": about },
  };
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  for (const f of Object.values(nav.router)) f.mockClear();
  document.cookie = "comvi_locale=en; path=/";
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  // `false` is configuration: no path function, link or navigation warns about it.
  expect(warn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

const wrap =
  (locale: string, routing: RoutingConfig = MAP) =>
  ({ children }: { children: React.ReactNode }) => (
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      {children}
    </I18nProvider>
  );

describe("a locale where the page is false", () => {
  it("0.8: another locale's slug is no key: prefixed as written, with the development warning", () => {
    const getPathname = createGetPathname(defineRouting(MAP));

    expect(getPathname({ locale: "de", href: "/a-propos" })).toBe("/de/a-propos");
    expect(warn.mock.calls.flat().join("\n")).toContain('"/a-propos" is the "fr" path');
    warn.mockClear();
  });

  it('getPathname: "" for de, the URL elsewhere', () => {
    const getPathname = createGetPathname(defineRouting(MAP));
    expect(getPathname({ locale: "de", href: "/about" })).toBe("");
    expect(getPathname({ locale: "fr", href: "/about" })).toBe("/fr/a-propos");
    expect(getPathname({ locale: "en", href: "/about?x=1" })).toBe("/about?x=1");
  });

  it("getAlternates leaves de out; in de itself {}", () => {
    const routing = defineRouting(MAP);
    expect(getAlternates(routing, { locale: "fr", href: "/about" })).toStrictEqual({
      canonical: "/fr/a-propos",
      languages: { en: "/about", fr: "/fr/a-propos", "x-default": "/about" },
    });
    expect(getAlternates(routing, { locale: "de", href: "/about" })).toStrictEqual({});
  });

  it('<Link href="/about" locale="de">: the inert link, no warning, a click writes nothing', () => {
    const onClick = vi.fn();
    render(
      <Link href="/about" locale="de" data-testid="sw" onClick={onClick}>
        Deutsch
      </Link>,
      { wrapper: wrap("fr") },
    );
    const a = screen.getByTestId("sw");
    expect(a.hasAttribute("href")).toBe(false);
    expect(a.getAttribute("aria-disabled")).toBe("true");
    expect(a.getAttribute("role")).toBe("link");
    act(() => a.click());
    expect(onClick).not.toHaveBeenCalled();
    expect(document.cookie).toContain("comvi_locale=en");
  });

  it("<Link href='/about'> rendered in de (the current locale): inert too", () => {
    render(
      <Link href="/about" data-testid="in-de">
        About
      </Link>,
      { wrapper: wrap("de") },
    );
    expect(screen.getByTestId("in-de").hasAttribute("href")).toBe(false);
  });

  it("push, replace and prefetch to de: no router call, no cookie, no warning", () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper: wrap("fr") }).result.current;
    r.push("/about", { locale: "de" });
    r.replace("/about", { locale: "de" });
    r.prefetch("/about", { locale: "de" });
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(nav.router.replace).not.toHaveBeenCalled();
    expect(nav.router.prefetch).not.toHaveBeenCalled();
    expect(document.cookie).toContain("comvi_locale=en");
  });

  it("push to fr still navigates", () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper: wrap("en") }).result.current;
    r.push("/about", { locale: "fr" });
    expect(nav.router.push).toHaveBeenCalledWith("/fr/a-propos", {});
  });
});

describe("a page outside i18n", () => {
  for (const mode of ["as-needed", "always", "never"] as const) {
    it(`getPathname: its key path in every locale, never prefixed (${mode})`, () => {
      const getPathname = createGetPathname(defineRouting(with_(mode)));
      for (const locale of MAP.locales) {
        expect(getPathname({ locale, href: "/admin" })).toBe("/admin");
        expect(getPathname({ locale, href: "/tools/a/b?x=1" })).toBe("/tools/a/b?x=1");
      }
      // 0.8: a written locale prefix is a localized URL, handed over as written (a warning).
      expect(getPathname({ locale: "de", href: "/de/admin" })).toBe("/de/admin");
      warn.mockClear();
    });

    it(`getAlternates: {} in every locale (${mode})`, () => {
      const routing = defineRouting(with_(mode));
      for (const locale of MAP.locales) {
        expect(getAlternates(routing, { locale, href: "/admin" })).toStrictEqual({});
        expect(getAlternates(routing, { locale, href: "/tools/x" })).toStrictEqual({});
      }
    });
  }

  it("<Link href='/admin'> in de is /admin (always); a switch to fr is inert (the page is in no locale)", () => {
    const routing = with_("always");
    render(
      <>
        <Link href="/admin" data-testid="a">
          a
        </Link>
        <Link href="/admin" locale="fr" data-testid="b">
          b
        </Link>
        <Link href={{ pathname: "/admin", query: { q: "1" } }} data-testid="c">
          c
        </Link>
      </>,
      { wrapper: wrap("de", routing) },
    );
    expect(screen.getByTestId("a").getAttribute("href")).toBe("/admin");
    expect(screen.getByTestId("b").hasAttribute("href")).toBe(false);
    expect(screen.getByTestId("b").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("c").getAttribute("href")).toContain('"pathname":"/admin"');
  });

  it("push in de: the unprefixed key path; a push naming another locale does nothing", () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper: wrap("de", with_("always")) })
      .result.current;
    r.push("/admin");
    r.push("/admin", { locale: "fr" });
    expect(nav.router.push.mock.calls.map((c) => c[0])).toStrictEqual(["/admin"]);
    expect(document.cookie).toContain("comvi_locale=en");
  });

  it("usePathname on /admin is /admin, on /fr/a-propos /about", () => {
    nav.pathname = "/admin";
    expect(renderHook(() => usePathname(), { wrapper: wrap("en") }).result.current).toBe("/admin");
    nav.pathname = "/fr/a-propos";
    expect(renderHook(() => usePathname(), { wrapper: wrap("fr") }).result.current).toBe("/about");
  });
});
