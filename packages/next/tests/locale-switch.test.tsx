/**
 * An explicit locale switch, end to end through the two halves that have to
 * agree: the navigation hooks (which choose the URL) and the real middleware
 * (which resolves a URL that names no locale from the locale cookie).
 *
 * Under `localePrefix: "as-needed"` the default locale's URL carries no prefix,
 * and under `"never"` no URL does. A switch to such a URL used to be answered
 * from the cookie, which still held the locale being left, and redirected
 * straight back. A switch now (1) navigates to the locale-prefixed URL, which
 * the middleware reads as an explicit choice and redirects to the public one,
 * and (2) writes the cookie in the browser, because Next answers a cached
 * navigation without a request, so the middleware never sees it.
 *
 * `next/navigation` and `next/link` are the framework boundary and are stubbed;
 * `createMiddleware` is the real one, fed the URL the hooks produced and the
 * cookies the document holds at that moment, redirects followed as a browser
 * follows them.
 */

import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, screen, act, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { resetCommittedLocale } from "../src/routing/context";
import { Link, useLocalizedRouter } from "../src/navigation";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";
import type { RoutingConfig } from "../src/routing/types";
import type { MiddlewareConfig } from "../src/middleware/types";

const nextNavigation = vi.hoisted(() => ({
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
  usePathname: () => "/",
  useRouter: () => nextNavigation.router,
}));

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      {
        href,
        prefetch,
        children,
        ...rest
      }: { href: unknown; prefetch?: boolean | null; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement(
        "a",
        {
          "data-testid": "next-link",
          "data-href": JSON.stringify(href),
          "data-prefetch": String(prefetch),
          ...rest,
          ref,
        },
        children,
      );
    }),
  };
});

const AS_NEEDED: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  localePrefix: "as-needed",
};

const readCookies = (): Record<string, string> =>
  Object.fromEntries(
    document.cookie
      .split("; ")
      .filter(Boolean)
      .map((pair) => pair.split("=") as [string, string]),
  );

const expireCookie = (name: string) => {
  document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
};

/**
 * What a browser ends up with after navigating to `href`: the document's
 * cookies ride along, a `Set-Cookie` is stored, and a redirect is followed.
 */
const navigate = (
  routing: MiddlewareConfig,
  href: string,
): { pathname: string; locale: string | null } => {
  const middleware = createMiddleware(routing);
  let url = new URL(href, "http://localhost:3000");
  for (let hop = 0; hop < 5; hop++) {
    const request = new NextRequest(url);
    // `cookie` is a forbidden header under happy-dom, so the cookies go through
    // `NextRequest.cookies.set()` — same note as `middleware.test.ts`.
    for (const [name, value] of Object.entries(readCookies())) {
      request.cookies.set(name, value);
    }
    const response = middleware(request);
    for (const cookie of response.cookies.getAll()) {
      document.cookie = `${cookie.name}=${cookie.value}; Path=/`;
    }
    const location = response.headers.get("location");
    if (!location) {
      return { pathname: url.pathname, locale: response.headers.get("x-comvi-locale") };
    }
    url = new URL(location);
  }
  throw new Error(`redirect loop from ${href}`);
};

const renderRouter = (routing: RoutingConfig, locale: string) => {
  return renderHook(() => useLocalizedRouter(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor(locale)} routing={routing}>
        {children}
      </I18nProvider>
    ),
  });
};

const renderLink = (link: React.ReactNode, routing: RoutingConfig, locale: string) => {
  return render(
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      {link}
    </I18nProvider>,
  );
};

beforeEach(() => {
  for (const method of Object.values(nextNavigation.router)) {
    method.mockClear();
  }
});

afterEach(() => {
  for (const name of Object.keys(readCookies())) {
    expireCookie(name);
  }
});

describe("explicit switch to the default locale under as-needed", () => {
  it.each(["push", "replace"] as const)(
    "router.%s(href, { locale: defaultLocale }) from de with a de cookie → lands on en at the unprefixed URL",
    (method) => {
      document.cookie = "comvi_locale=de; Path=/";
      const { result } = renderRouter(AS_NEEDED, "de");

      act(() => {
        result.current[method]("/about", { locale: "en" });
      });
      const href = nextNavigation.router[method].mock.calls[0]![0] as string;
      const landed = navigate(AS_NEEDED, href);

      expect(landed).toEqual({ pathname: "/about", locale: "en" });
    },
  );

  it("a clicked <Link locale={defaultLocale}> from de with a de cookie → lands on en at the unprefixed URL", () => {
    document.cookie = "comvi_locale=de; Path=/";
    renderLink(
      <Link href="/about" locale="en">
        English
      </Link>,
      AS_NEEDED,
      "de",
    );

    fireEvent.click(screen.getByTestId("next-link"));
    const href = JSON.parse(screen.getByTestId("next-link").dataset.href!) as string;
    const landed = navigate(AS_NEEDED, href);

    expect(landed).toEqual({ pathname: "/about", locale: "en" });
  });

  it("the root path: router.push('/', { locale: defaultLocale }) from de with a de cookie → lands on en at /", () => {
    document.cookie = "comvi_locale=de; Path=/";
    const { result } = renderRouter(AS_NEEDED, "de");

    act(() => {
      result.current.push("/", { locale: "en" });
    });
    const href = nextNavigation.router.push.mock.calls[0]![0] as string;
    const landed = navigate(AS_NEEDED, href);

    expect(landed).toEqual({ pathname: "/", locale: "en" });
  });

  it("the choice survives: after the switch, a later visit to / stays on en", () => {
    document.cookie = "comvi_locale=de; Path=/";
    const { result } = renderRouter(AS_NEEDED, "de");
    act(() => {
      result.current.push("/about", { locale: "en" });
    });
    navigate(AS_NEEDED, nextNavigation.router.push.mock.calls[0]![0] as string);

    const later = navigate(AS_NEEDED, "/");

    expect(later).toEqual({ pathname: "/", locale: "en" });
  });
});

describe("a switch to the default locale after Next prefetched / (its client cache)", () => {
  // Next's client router cache is keyed by URL: a prefetch of `/` while the cookie says `de`
  // stores the middleware's answer then (`/` → 307 `/de`), and a later navigation to `/` is
  // answered from it without a request. The switch's own href is the prefixed `/en`, never in
  // that cache: the middleware sees it (the cookie already says `en`) and redirects to `/`.
  const page = (locale: string) => (
    <I18nProvider payload={payloadFor(locale)} routing={AS_NEEDED}>
      <Link href="/" locale="en">
        English
      </Link>
    </I18nProvider>
  );

  // the page this test leaves in the address bar is no other test's
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("from /de with / prefetched in German: the switch lands on / in English, and the address bar says /", () => {
    resetCommittedLocale();
    document.cookie = "comvi_locale=de; Path=/";
    const cache = new Map<string, ReturnType<typeof navigate>>();
    const prefetch = (href: string) => cache.set(href, navigate(AS_NEEDED, href));
    const clientNavigate = (href: string) => cache.get(href) ?? navigate(AS_NEEDED, href);
    window.history.replaceState(null, "", "/de");
    // after the first render Next's History API is in place (an own `history.replaceState`)
    vi.spyOn(window.history, "replaceState");
    const view = render(page("de"));
    prefetch("/");
    expect(cache.get("/")).toEqual({ pathname: "/de", locale: "de" });

    fireEvent.click(screen.getByTestId("next-link"));
    const href = JSON.parse(screen.getByTestId("next-link").dataset.href!) as string;
    const landed = clientNavigate(href);
    // Next leaves the URL it was asked for (`/en`) when it answers from its cache; the routed
    // provider puts the public one back once the page renders in English.
    window.history.pushState(null, "", href);
    view.rerender(page(landed.locale!));

    expect(href).toBe("/en");
    expect(landed).toEqual({ pathname: "/", locale: "en" });
    expect(window.location.pathname).toBe("/");
    // the public URL itself would have been answered from the cache, in German
    expect(clientNavigate("/")).toEqual({ pathname: "/de", locale: "de" });
  });
});

describe("the URL a switch navigates to", () => {
  it("router.push(href, { locale: anotherLocale }) under as-needed → the locale-prefixed URL, default locale included", () => {
    const { result } = renderRouter(AS_NEEDED, "de");

    act(() => {
      result.current.push("/about", { locale: "en" });
    });

    expect(nextNavigation.router.push).toHaveBeenCalledWith("/en/about", {});
  });

  it("router.push(href, { locale: currentLocale }) → the public URL, because nothing is being switched", () => {
    const { result } = renderRouter(AS_NEEDED, "en");

    act(() => {
      result.current.push("/about", { locale: "en" });
    });

    expect(nextNavigation.router.push).toHaveBeenCalledWith("/about", {});
  });

  it("<Link locale={currentLocale}> → the public URL", () => {
    renderLink(
      <Link href="/about" locale="en">
        English
      </Link>,
      AS_NEEDED,
      "en",
    );

    expect(JSON.parse(screen.getByTestId("next-link").dataset.href!)).toBe("/about");
  });

  it("<Link locale={anotherLocale}> with a URL object → its pathname is locale-prefixed, its query kept", () => {
    renderLink(
      <Link href={{ pathname: "/about", query: { tab: "team" } }} locale="en">
        English
      </Link>,
      AS_NEEDED,
      "de",
    );

    expect(JSON.parse(screen.getByTestId("next-link").dataset.href!)).toEqual({
      pathname: "/en/about",
      query: { tab: "team" },
    });
  });
});

describe("the switch records the choice in the cookie before any request", () => {
  // Next answers a navigation it has cached without a request: the middleware
  // never runs, so its own cookie write cannot be what records the choice.
  it("router.push(href, { locale: 'en' }) with a de cookie → the cookie already says en", () => {
    document.cookie = "comvi_locale=de; Path=/";
    const { result } = renderRouter(AS_NEEDED, "de");

    act(() => {
      result.current.push("/about", { locale: "en" });
    });

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });

  it("a clicked <Link locale='en'> with a de cookie → the cookie already says en", () => {
    document.cookie = "comvi_locale=de; Path=/";
    renderLink(
      <Link href="/about" locale="en">
        English
      </Link>,
      AS_NEEDED,
      "de",
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });
});

describe("a named navigation that does not reach a page of this app writes nothing", () => {
  // (`//cdn.example.com/a` has no URL at all: the href rule, `href-origin-rule.test.tsx`)
  it.each(["https://example.de/about", "#team", "?tab=1"])("<Link href=%j locale='de'>", (href) => {
    document.cookie = "comvi_locale=en; Path=/";
    renderLink(
      <Link href={href} locale="de">
        Deutsch
      </Link>,
      AS_NEEDED,
      "en",
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });

  it.each([{ hash: "details" }, { query: { tab: 2 } }, { search: "?tab=2" }])(
    "<Link href={%j} locale='de'>: a pathless object stays on this page, as its string does",
    (href) => {
      document.cookie = "comvi_locale=en; Path=/";
      renderLink(
        <Link href={href} locale="de">
          Deutsch
        </Link>,
        AS_NEEDED,
        "en",
      );

      fireEvent.click(screen.getByTestId("next-link"));

      expect(readCookies()).toEqual({ comvi_locale: "en" });
    },
  );

  it.each([{ hash: "details" }, { query: { tab: 2 } }])(
    "push, replace and prefetch(%j, { locale: 'de' }) from untyped code (Href requires `pathname`)",
    (object) => {
      const href = object as never;
      document.cookie = "comvi_locale=en; Path=/";
      const { result } = renderRouter(AS_NEEDED, "en");

      act(() => {
        result.current.push(href, { locale: "de" });
        result.current.replace(href, { locale: "de" });
        result.current.prefetch(href, { locale: "de" });
      });

      expect(readCookies()).toEqual({ comvi_locale: "en" });
    },
  );

  it.each(["#top", "?tab=1", "https://example.de/"])("push(%j, { locale: 'de' })", (href) => {
    document.cookie = "comvi_locale=en; Path=/";
    const { result } = renderRouter(AS_NEEDED, "en");

    act(() => {
      result.current.push(href, { locale: "de" });
    });

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });

  it("an external UrlObject", () => {
    document.cookie = "comvi_locale=en; Path=/";
    renderLink(
      <Link href={{ protocol: "https:", host: "example.de", pathname: "/a" }} locale="de">
        Deutsch
      </Link>,
      AS_NEEDED,
      "en",
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });
});

describe("the href rule, its three classes side by side (README: The <Link> contract)", () => {
  // [href, what <Link locale='de'> hands to Next ("inert": no URL at all)]
  const CLASSES: [string, string | object, unknown][] = [
    ["an explicit external URL goes as written", "https://example.de/a", "https://example.de/a"],
    [
      "an explicit external object goes as written",
      { protocol: "https:", host: "example.de", pathname: "/a" },
      { protocol: "https:", host: "example.de", pathname: "/a" },
    ],
    ["an off-origin href has no URL", "//evil.example/a", "inert"],
    ["an off-origin object has no URL", { host: "evil.example", pathname: "/a" }, "inert"],
    ["a pathless hash stays on this page", "#details", "#details"],
    ["a pathless hash object stays on this page", { hash: "details" }, { hash: "details" }],
    ["a pathless query stays on this page", "?tab=2", "?tab=2"],
    ["a pathless query object stays on this page", { query: { tab: 2 } }, { query: { tab: 2 } }],
  ];

  it.each(CLASSES)("%s, and none of them writes the locale cookie", (_, href, handed) => {
    document.cookie = "comvi_locale=en; Path=/";
    const { container } = renderLink(
      <Link href={href as string} locale="de">
        Deutsch
      </Link>,
      AS_NEEDED,
      "en",
    );
    const a = container.querySelector("a")!;
    if (handed === "inert") expect(a.getAttribute("aria-disabled")).toBe("true");
    else expect(JSON.parse(a.getAttribute("data-href")!)).toEqual(handed);

    fireEvent.click(a);

    expect(readCookies()).toEqual({ comvi_locale: "en" });
  });

  it("the control: a path of this app is localized and the click records its locale", () => {
    document.cookie = "comvi_locale=en; Path=/";
    renderLink(
      <Link href="/about" locale="de">
        Deutsch
      </Link>,
      AS_NEEDED,
      "en",
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });
});

describe("one cookie policy for the browser and the middleware", () => {
  it("Secure as configured outside development, whatever the page's protocol", async () => {
    const { writeLocaleCookie } = await import("../src/routing/localeSwitch");
    const set = vi.spyOn(document, "cookie", "set");
    writeLocaleCookie(defineRouting({ locales: ["en", "de"], defaultLocale: "en" }), "de");
    expect(set.mock.calls.at(-1)![0]).toMatch(/; Secure$/);

    vi.stubEnv("NODE_ENV", "development");
    writeLocaleCookie(defineRouting({ locales: ["en", "de"], defaultLocale: "en" }), "de");
    expect(set.mock.calls.at(-1)![0]).not.toMatch(/Secure/);
    // SameSite=None keeps Secure in development too: a browser drops it otherwise.
    writeLocaleCookie(
      defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        localeCookie: { sameSite: "none" },
      }),
      "de",
    );
    expect(set.mock.calls.at(-1)![0]).toMatch(/; SameSite=None.*; Secure$/);
  });
});

describe("explicit switch under never without pathnames, where no URL names a locale", () => {
  const NEVER: RoutingConfig = { ...AS_NEEDED, localePrefix: "never" };

  it("router.push(href, { locale: 'de' }) from en with an en cookie → lands on de at the unprefixed URL", () => {
    document.cookie = "comvi_locale=en; Path=/";
    const { result } = renderRouter(NEVER, "en");

    act(() => {
      result.current.push("/about", { locale: "de" });
    });
    const href = nextNavigation.router.push.mock.calls[0]![0] as string;
    const landed = navigate(NEVER, href);

    expect(landed).toEqual({ pathname: "/about", locale: "de" });
  });
});

describe("visits that are not a switch behave as before", () => {
  it("a first visit to / with no cookie and a German browser → detection sends it to /de", () => {
    const request = new NextRequest("http://localhost:3000/", {
      headers: { "accept-language": "de-DE,de;q=0.9" },
    });

    const response = createMiddleware(AS_NEEDED)(request);

    expect(response.headers.get("location")).toBe("http://localhost:3000/de");
  });

  it("a direct visit to an unprefixed URL with a de cookie → the default locale's page (redirectOn: root)", () => {
    document.cookie = "comvi_locale=de; Path=/";

    const landed = navigate(AS_NEEDED, "/about");

    expect(landed).toEqual({ pathname: "/about", locale: "en" });
  });

  it('the same visit with redirectOn: "all" → redirected to the cookie\'s locale', () => {
    document.cookie = "comvi_locale=de; Path=/";

    const landed = navigate({ ...AS_NEEDED, localeDetection: { redirectOn: "all" } }, "/about");

    expect(landed).toEqual({ pathname: "/de/about", locale: "de" });
  });
});

describe("what names no locale leaves the cookie alone", () => {
  it("router.push(href) without a locale → the stored preference is untouched", () => {
    document.cookie = "comvi_locale=de; Path=/";
    const { result } = renderRouter(AS_NEEDED, "en");

    act(() => {
      result.current.push("/about");
    });

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });

  it("router.prefetch(href, { locale }) → the stored preference is untouched", () => {
    document.cookie = "comvi_locale=de; Path=/";
    const { result } = renderRouter(AS_NEEDED, "de");

    act(() => {
      result.current.prefetch("/about", { locale: "en" });
    });

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });

  it("a clicked <Link> without a locale → the stored preference is untouched", () => {
    document.cookie = "comvi_locale=de; Path=/";
    renderLink(<Link href="/about">About</Link>, AS_NEEDED, "en");

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });

  it("a <Link locale> whose own onClick prevents the navigation → the stored preference is untouched", () => {
    document.cookie = "comvi_locale=de; Path=/";
    renderLink(
      <Link href="/about" locale="en" onClick={(event) => event.preventDefault()}>
        English
      </Link>,
      AS_NEEDED,
      "de",
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });

  it("a locale outside routing.locales → nothing is written", () => {
    const { result } = renderRouter(AS_NEEDED, "de");

    act(() => {
      result.current.push("/about", { locale: "xx" });
    });

    expect(readCookies()).toEqual({});
  });
});

describe("the cookie the switch writes is the one the middleware reads", () => {
  it("localeCookie: a custom name → that cookie is written, comvi_locale is not", () => {
    const routing: RoutingConfig = { ...AS_NEEDED, localeCookie: "MY_LOCALE" };
    const { result } = renderRouter(routing, "de");

    act(() => {
      result.current.push("/about", { locale: "en" });
    });

    expect(readCookies()).toEqual({ MY_LOCALE: "en" });
  });

  it("localeCookie: false → the switch writes no cookie at all", () => {
    const routing: RoutingConfig = { ...AS_NEEDED, localeCookie: false };
    const { result } = renderRouter(routing, "de");

    act(() => {
      result.current.push("/about", { locale: "en" });
    });

    expect(readCookies()).toEqual({});
  });
});

describe("<Link> to another locale is not prefetched", () => {
  // A prefetch is a real request through the middleware: it would overwrite the
  // cookie with the link's locale, and cache the redirect the OLD cookie caused
  // for the very URL the click then navigates to.
  it("<Link locale> naming another locale → prefetch is off", () => {
    renderLink(
      <Link href="/about" locale="en">
        English
      </Link>,
      AS_NEEDED,
      "de",
    );

    expect(screen.getByTestId("next-link").dataset.prefetch).toBe("false");
  });

  it("<Link locale> naming the current locale → prefetch is left to Next", () => {
    renderLink(
      <Link href="/about" locale="de">
        Deutsch
      </Link>,
      AS_NEEDED,
      "de",
    );

    expect(screen.getByTestId("next-link").dataset.prefetch).toBe("undefined");
  });
});

describe("a switch through the hooks without a routing config", () => {
  // The manual setup: `<I18nProvider>` with no `routing` prop. The middleware
  // no longer records the client-router fetch a switch makes, so the switch
  // records itself, in the cookie the middleware reads by default.
  const renderBareRouter = (locale: string) => {
    return renderHook(() => useLocalizedRouter(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <I18nProvider payload={payloadFor(locale)}>{children}</I18nProvider>
      ),
    });
  };

  it("router.push(href, { locale: 'de' }) → comvi_locale records de", () => {
    document.cookie = "comvi_locale=en; Path=/";
    const { result } = renderBareRouter("en");

    act(() => {
      result.current.push("/about", { locale: "de" });
    });

    expect(nextNavigation.router.push).toHaveBeenCalledWith("/de/about", {});
    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });

  it("a clicked <Link locale='de'> → comvi_locale records de", () => {
    document.cookie = "comvi_locale=en; Path=/";
    render(
      <I18nProvider payload={payloadFor("en")}>
        <Link href="/about" locale="de">
          Deutsch
        </Link>
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("next-link"));

    expect(readCookies()).toEqual({ comvi_locale: "de" });
  });
});

describe("the routing defineRouting returns carries the cookie the middleware writes", () => {
  const switchThrough = (localeCookie: RoutingConfig["localeCookie"]) => {
    const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en", localeCookie });
    const { result } = renderRouter(routing, "de");
    act(() => {
      result.current.push("/about", { locale: "en" });
    });
  };

  it("localeCookie: 'MY_LOCALE' → the switch writes MY_LOCALE, not comvi_locale", () => {
    switchThrough("MY_LOCALE");
    expect(readCookies()).toEqual({ MY_LOCALE: "en" });
  });

  it("localeCookie: false → the switch writes no cookie", () => {
    switchThrough(false);
    expect(readCookies()).toEqual({});
  });

  it("localeCookie: { name: 'NEXT_LOCALE' } (an app migrating from next-intl) → the switch writes NEXT_LOCALE", () => {
    switchThrough({ name: "NEXT_LOCALE" });
    expect(readCookies()).toEqual({ NEXT_LOCALE: "en" });
  });
});
