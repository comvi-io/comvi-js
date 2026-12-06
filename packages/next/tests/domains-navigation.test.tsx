/**
 * Routing contract 5.4 in `@comvi/next`'s URL producers (lot D1-Next C): `<Link>`, the router,
 * `useSwitchLocalePath`, `getPathname`, `getAlternates` and `createRedirect` stay on the
 * current domain when it serves the locale (a relative URL, prefixed by THAT domain's default),
 * else go to the locale's home with an absolute URL (a named switch keeps its prefix); SEO URLs
 * are always on the home. The browser learns the request's domain from the server provider,
 * which hands it a table of destinations (data: no domains code, no host read in the browser),
 * so the server render and the hydrating render give the same hrefs. A link to another domain
 * is a plain `<a>` (no prefetch, a full navigation), and neither it nor `push` writes the
 * cookie: the destination's middleware does.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { Link } from "../src/routing/Link";
import { useLocalizedRouter, useSwitchLocalePath } from "../src/routing/hooks";
import { domains } from "../src/routing/domains";
import { destProps } from "../src/server/destProps";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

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

const DOMAINS = [
  { domain: "a.test", defaultLocale: "en", locales: ["en", "de"] },
  { domain: "b.test", defaultLocale: "de", locales: ["de"] },
  { domain: "c.test:8080", defaultLocale: "fr", locales: ["fr"] },
] as const;
const routing = defineRouting({
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" } },
  domains: DOMAINS,
  use: [domains()],
});

/** The server provider's props on `origin` (what the middleware hands it), then the browser's tree. */
function Tree({
  origin,
  locale,
  children,
}: {
  origin: string;
  locale: string;
  children: React.ReactNode;
}) {
  const props = destProps(routing, origin);
  return (
    <I18nProvider payload={payloadFor(locale)} {...props}>
      {children}
    </I18nProvider>
  );
}

const cookie = () => document.cookie;
beforeEach(() => {
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
  for (const f of Object.values(nav.router)) f.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("5.4: the server provider hands the browser data only", () => {
  it("the routing without its functions and the domains, and a table of destinations", () => {
    const props = destProps(routing, "b.test");
    expect(JSON.parse(JSON.stringify(props))).toEqual(props);
    expect(props.routing).not.toHaveProperty("use");
    expect(props.routing).not.toHaveProperty("domains");
    expect(props.dest!.t.de).toEqual({ d: "de" });
    expect(props.dest!.t.en).toEqual({ d: "en", o: "https://a.test" });
    expect(props.dest!.t.en).toEqual({ d: "en", o: "https://a.test" });
  });

  it("an unknown or missing origin is as without domains; no domains, no table", () => {
    expect(destProps(routing, "").dest!.t.fr).toEqual({ d: "en" });
    const plain = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
    expect(destProps(plain, "a.test").dest).toBeUndefined();
  });
});

describe("5.4: <Link>", () => {
  const html = (origin: string, locale: string, el: React.ReactNode) =>
    renderToString(
      <Tree origin={origin} locale={locale}>
        {el}
      </Tree>,
    );

  it("a locale this domain serves: relative, prefixed by this domain's default", () => {
    expect(html("a.test", "en", <Link href="/about" locale="de" />)).toContain(
      'href="/de/ueber-uns"',
    );
    expect(html("b.test", "de", <Link href="/about" />)).toContain('href="/ueber-uns"');
  });

  it("a locale of another domain: absolute on its home, a plain <a>, the switch prefixed", () => {
    const fr = html("a.test", "en", <Link href="/about" locale="fr" />);
    expect(fr).toContain('href="https://c.test:8080/fr/about"');
    expect(fr).not.toContain("data-next-link");
    const en = html("b.test", "de", <Link href="/about" locale="en" />);
    expect(en).toContain('href="https://a.test/en/about"');
  });

  it("an unknown host is as without domains", () => {
    expect(html("", "en", <Link href="/about" locale="fr" />)).toContain('href="/fr/about"');
  });

  it("the server render and the hydrating render agree (no mismatch)", async () => {
    const el = (
      <Tree origin="a.test" locale="en">
        <Link href="/about" locale="fr">
          fr
        </Link>
        <Link href="/about" locale="de">
          de
        </Link>
      </Tree>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(el);
    const errors = vi.spyOn(console, "error");
    await act(async () => {
      hydrateRoot(container, el, { onRecoverableError: (e) => console.error(e) });
    });
    expect(errors).not.toHaveBeenCalled();
    expect(container.innerHTML).toContain('href="https://c.test:8080/fr/about"');
  });

  it("a link to another domain carries no Next-only prop onto the DOM", () => {
    const html = renderToString(
      <Tree origin="a.test" locale="en">
        <Link
          href="/about"
          locale="fr"
          {...({ as: "/x", unstable_dynamicOnHover: true, replace: true, scroll: false } as object)}
        >
          fr
        </Link>
      </Tree>,
    );
    const tag = /<a [^>]*>/.exec(html)![0];
    expect(tag).toContain('href="https://c.test:8080/fr/about"');
    expect(tag).not.toMatch(/\s(as|unstable_dynamicOnHover|replace|scroll)=/i);
  });

  it("clicking a link to another domain writes no cookie", () => {
    const { getByText } = render(
      <Tree origin="a.test" locale="en">
        <Link href="/about" locale="fr">
          fr
        </Link>
      </Tree>,
    );
    const a = getByText("fr");
    a.addEventListener("click", (e) => e.preventDefault());
    a.click();
    expect(cookie()).not.toContain("comvi_locale=fr");
  });
});

describe("5.4: the router", () => {
  const wrapper =
    (origin: string, locale: string) =>
    ({ children }: { children: React.ReactNode }) => (
      <Tree origin={origin} locale={locale}>
        {children}
      </Tree>
    );

  it("push to another domain: a full navigation, no router call, no cookie", () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const replace = vi.spyOn(window.location, "replace").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), {
      wrapper: wrapper("a.test", "en"),
    });
    result.current.push("/about", { locale: "fr" });
    result.current.replace("/about", { locale: "fr" });
    result.current.prefetch("/about", { locale: "fr" });
    expect(assign).toHaveBeenCalledWith("https://c.test:8080/fr/about");
    expect(replace).toHaveBeenCalledWith("https://c.test:8080/fr/about");
    expect(assign).toHaveBeenCalledTimes(1);
    expect(nav.router.push).not.toHaveBeenCalled();
    expect(nav.router.replace).not.toHaveBeenCalled();
    expect(nav.router.prefetch).not.toHaveBeenCalled();
    expect(cookie()).not.toContain("comvi_locale=fr");
  });

  it("push on this domain: the router, relative, the cookie written", () => {
    const { result } = renderHook(() => useLocalizedRouter(), {
      wrapper: wrapper("a.test", "en"),
    });
    result.current.push("/about", { locale: "de" });
    expect(nav.router.push).toHaveBeenCalledWith("/de/ueber-uns", {});
    expect(cookie()).toContain("comvi_locale=de");
  });
});

describe("5.4: useSwitchLocalePath", () => {
  it("to a locale of another domain: absolute and prefixed (the destination drops and records)", () => {
    nav.pathname = "/ueber-uns";
    const { result } = renderHook(() => useSwitchLocalePath(), {
      wrapper: ({ children }) => (
        <Tree origin="b.test" locale="de">
          {children}
        </Tree>
      ),
    });
    expect(result.current("en")).toBe("https://a.test/en/about");
    expect(result.current("de")).toBe("/ueber-uns");
  });
});

describe("5.4: the server helpers", () => {
  it("getPathname takes the current domain; without it, as without domains", () => {
    const getPathname = createGetPathname(routing);
    // a navigation URL (op 0): on fr's home, where fr is the default, so unprefixed
    expect(getPathname({ locale: "fr", href: "/about", domain: "a.test" })).toBe(
      "https://c.test:8080/about",
    );
    expect(getPathname({ locale: "de", href: "/about", domain: "b.test" })).toBe("/ueber-uns");
    expect(getPathname({ locale: "de", href: "/about", domain: "a.test" })).toBe("/de/ueber-uns");
  });

  it("without a known domain the helpers give the locale's HOME, absolute (always correct)", () => {
    const getPathname = createGetPathname(routing);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(getPathname({ locale: "fr", href: "/about" })).toBe("https://c.test:8080/about");
    expect(getPathname({ locale: "en", href: "/about" })).toBe("https://a.test/about");
    expect(getPathname({ locale: "de", href: "/about" })).toBe("https://b.test/ueber-uns");
    expect(warn).not.toHaveBeenCalled();
    // an unknown host is no domain, and a development build says so once
    expect(getPathname({ locale: "de", href: "/about", domain: "evil.test" })).toBe(
      "https://b.test/ueber-uns",
    );
    getPathname({ locale: "en", href: "/about", domain: "evil.test" });
    expect(warn).toHaveBeenCalledTimes(1);
    // the rejected host is not printed
    expect(String(warn.mock.calls[0]![0])).toContain("is not a configured domain");
    expect(String(warn.mock.calls[0]![0])).not.toContain("evil.test");
  });

  it("getAlternates: every locale on its home, absolute; x-default the top default's home", () => {
    expect(getAlternates(routing, { locale: "de", href: "/about" })).toEqual({
      canonical: "https://b.test/ueber-uns",
      languages: {
        en: "https://a.test/about",
        de: "https://b.test/ueber-uns",
        fr: "https://c.test:8080/about",
        "x-default": "https://a.test/about",
      },
    });
  });

  it("under never with domains, hreflang stays (one URL per locale's home)", () => {
    const never = defineRouting({
      locales: ["en", "de", "fr"],
      defaultLocale: "en",
      localePrefix: "never",
      domains: DOMAINS,
      use: [domains()],
    });
    expect(getAlternates(never, { locale: "en", href: "/x" }).languages).toEqual({
      en: "https://a.test/x",
      de: "https://b.test/x",
      fr: "https://c.test:8080/x",
      "x-default": "https://a.test/x",
    });
  });
});

describe("5.4: the routing provider keeps the public URL on its domain", () => {
  it("on b.test the default's prefixed URL /de/ueber-uns is replaced with /ueber-uns", () => {
    window.history.replaceState(null, "", "/de/ueber-uns");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(
      <Tree origin="b.test" locale="de">
        <p>x</p>
      </Tree>,
    );
    expect(replaced).toHaveBeenCalledWith(null, "", "/ueber-uns");
  });

  it("on a.test /de/ueber-uns stays (de is not a.test's default)", () => {
    window.history.replaceState(null, "", "/de/ueber-uns");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(
      <Tree origin="a.test" locale="de">
        <p>x</p>
      </Tree>,
    );
    expect(replaced).not.toHaveBeenCalled();
  });
});

// The routing passed through the provider type-checks as the config it came from.
void ((): RoutingConfig => routing);
