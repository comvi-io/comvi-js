/**
 * The browser with a domain's own `localePrefix`: the server provider's dest table carries the
 * domain's mode (`Dest.m`; the routing data has no `domains`, so `withComvi()` and the browser
 * ship no domains code), and `<Link>`, the router, `useSwitchLocalePath`, `usePathname` and
 * `<CanonicalPath>` read it through the same core as the server (`prefixAt`).
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { defineRouting } from "../src/routing/defineRouting";
import { Link } from "../src/routing/Link";
import { usePathname, useLocalizedRouter, useSwitchLocalePath } from "../src/routing/hooks";
import { domains } from "../src/routing/domains";
import { destProps } from "../src/server/destProps";
// O10: the canonical replace is opt-in: in effect only while `<CanonicalPath/>` is mounted.
import { CanonicalPath } from "../src/routing/CanonicalPath";

const nav = vi.hoisted(() => ({
  pathname: "/",
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock("next/navigation.js", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));
vi.mock("next/link.js", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      {
        href,
        children,
        prefetch,
        ...rest
      }: { href: string; children?: React.ReactNode; prefetch?: unknown },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement(
        "a",
        { "data-next-link": String(prefetch), href, ...rest, ref },
        children,
      );
    }),
  };
});

const routing = defineRouting({
  locales: ["en", "de", "fr", "it"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns", it: "/chi-siamo" } },
  domains: [
    { domain: "a.test", defaultLocale: "en", locales: ["en", "de"], localePrefix: "always" },
    { domain: "b.test", defaultLocale: "de", locales: ["de"] },
    { domain: "c.test", defaultLocale: "fr", locales: ["fr", "it"], localePrefix: "never" },
  ],
  use: [domains()],
});

function Tree({
  origin,
  locale,
  children,
}: {
  origin: string;
  locale: string;
  children: React.ReactNode;
}) {
  return (
    <I18nProvider payload={payloadFor(locale)} {...destProps(routing, origin)}>
      {children}
    </I18nProvider>
  );
}
const wrapper =
  (origin: string, locale: string) =>
  ({ children }: { children: React.ReactNode }) => (
    <Tree origin={origin} locale={locale}>
      {children}
    </Tree>
  );
const html = (origin: string, locale: string, el: React.ReactNode) =>
  renderToString(
    <Tree origin={origin} locale={locale}>
      {el}
    </Tree>,
  );

beforeEach(() => {
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
  for (const f of Object.values(nav.router)) f.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("the dest table", () => {
  it("carries the destination domain's mode, and only where the domain has one", () => {
    const { routing: data, dest } = destProps(routing, "a.test");
    expect(data).not.toHaveProperty("domains");
    expect(dest!.t).toEqual({
      en: { d: "en", m: "always" },
      de: { d: "en", m: "always" },
      fr: { d: "fr", o: "https://c.test", m: "never" },
      it: { d: "fr", o: "https://c.test", m: "never" },
    });
    expect(destProps(routing, "b.test").dest!.t.de).toEqual({ d: "de" });
  });
});

describe("<Link>", () => {
  it("on an `always` domain its default is prefixed; on a `never` one nothing is", () => {
    expect(html("a.test", "en", <Link href="/about" />)).toContain('href="/en/about"');
    expect(html("c.test", "it", <Link href="/about" />)).toContain('href="/chi-siamo"');
    expect(html("b.test", "de", <Link href="/about" />)).toContain('href="/ueber-uns"');
  });
  it("with `locale`: the named switch, prefixed in the domain's `never` too", () => {
    expect(html("c.test", "fr", <Link href="/about" locale="it" />)).toContain(
      'href="/it/chi-siamo"',
    );
  });
  it("to a `never` domain: absolute, the transit prefix; from it: the destination's mode", () => {
    expect(html("a.test", "en", <Link href="/about" locale="it" />)).toContain(
      'href="https://c.test/it/chi-siamo"',
    );
    expect(html("c.test", "fr", <Link href="/about" locale="en" />)).toContain(
      'href="https://a.test/en/about"',
    );
  });
});

describe("the router, the switcher, usePathname", () => {
  it("push on a `never` domain: unprefixed, the cookie written", () => {
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper: wrapper("c.test", "fr") });
    result.current.push("/about");
    expect(nav.router.push).toHaveBeenCalledWith("/about", {});
  });
  it("useSwitchLocalePath from a `never` domain", () => {
    nav.pathname = "/chi-siamo";
    const { result } = renderHook(() => useSwitchLocalePath(), {
      wrapper: wrapper("c.test", "it"),
    });
    expect(result.current("fr")).toBe("/fr/about");
    expect(result.current("en")).toBe("https://a.test/en/about");
    expect(result.current("de")).toBe("https://b.test/de/ueber-uns");
  });
  it("usePathname: the key from an unprefixed `never` URL and a prefixed `always` one", () => {
    nav.pathname = "/chi-siamo";
    expect(
      renderHook(() => usePathname(), { wrapper: wrapper("c.test", "it") }).result.current,
    ).toBe("/about");
    nav.pathname = "/de/ueber-uns";
    expect(
      renderHook(() => usePathname(), { wrapper: wrapper("a.test", "de") }).result.current,
    ).toBe("/about");
  });
});

describe("<CanonicalPath> keeps the domain's public URL", () => {
  it("on a `never` domain a prefixed URL is replaced with the unprefixed one", () => {
    window.history.replaceState(null, "", "/it/chi-siamo");
    const replaced = vi.spyOn(window.history, "replaceState");

    render(
      <Tree origin="c.test" locale="it">
        <CanonicalPath />
        <p>x</p>
      </Tree>,
    );

    expect(replaced).toHaveBeenCalledWith(null, "", "/chi-siamo");
  });
  it("on an `always` domain its default's prefix stays", () => {
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");

    render(
      <Tree origin="a.test" locale="en">
        <CanonicalPath />
        <p>x</p>
      </Tree>,
    );

    expect(replaced).not.toHaveBeenCalled();
  });
  it("without <CanonicalPath/> mounted, a prefixed URL on a `never` domain stays", () => {
    window.history.replaceState(null, "", "/it/chi-siamo");
    const replaced = vi.spyOn(window.history, "replaceState");

    render(
      <Tree origin="c.test" locale="it">
        <p>x</p>
      </Tree>,
    );

    expect(replaced).not.toHaveBeenCalled();
  });
});
