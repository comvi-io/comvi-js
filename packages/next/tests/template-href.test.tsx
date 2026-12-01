/**
 * Lot C1-Next item C: template hrefs (routing contract 5.5). An object href whose `pathname`
 * has brackets names a page by its KEY and `params` (decoded values) fill it, each encoded
 * once per segment; its URL goes through the core's `templateRef` + `pageUrl`, so `""` (no
 * URL in that locale) gives the inert link of D.6. `<Link>`, `push`/`replace`/`prefetch`,
 * `getPathname` and `getAlternates` take it. A STRING href stays concrete text: brackets in
 * it are characters, never a template, and it never throws (lot B's switcher blocker).
 */
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { I18nProvider } from "../src/client/I18nProvider";
import {
  createGetPathname,
  defineRouting,
  getAlternates,
  Link,
  useLocalizedRouter,
} from "../src/index";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      { href, children, ...rest }: { href: unknown; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement(
        "a",
        { "data-href": JSON.stringify(href), ...rest, ref },
        children,
      );
    }),
  };
});
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const MAP = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
    "/docs/[...path]": { de: "/doku/[...path]" },
    "/shop/[[...path]]": { de: "/laden/[[...path]]" },
    "/news/[id]": { de: false, fr: "/nouvelles/[id]" },
  },
} satisfies RoutingConfig;
const routing = defineRouting(MAP);
const getPathname = createGetPathname(routing);

beforeEach(() => {
  for (const f of Object.values(router)) f.mockClear();
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("de")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("getPathname with a template href", () => {
  it("fills the key's parameters, encoded once per segment", () => {
    const href = { pathname: "/blog/[slug]", params: { slug: "hello world" } } as const;
    expect(getPathname({ locale: "de", href })).toBe("/de/artikel/hello%20world");
    expect(getPathname({ locale: "en", href })).toBe("/blog/hello%20world");
    expect(
      getPathname({ locale: "fr", href: { pathname: "/blog/[slug]", params: { slug: "a/b%" } } }),
    ).toBe("/fr/article/a%2Fb%25");
  });

  it("a catch-all takes a list; an optional catch-all may be absent", () => {
    expect(
      getPathname({
        locale: "de",
        href: { pathname: "/docs/[...path]", params: { path: ["a", "b c"] } },
      }),
    ).toBe("/de/doku/a/b%20c");
    expect(getPathname({ locale: "de", href: { pathname: "/shop/[[...path]]", params: {} } })).toBe(
      "/de/laden",
    );
  });

  it("query and hash are kept; one trailing slash is kept", () => {
    expect(
      getPathname({
        locale: "de",
        href: {
          pathname: "/blog/[slug]",
          params: { slug: "x" },
          query: { a: ["1", "2"], b: "c d" },
          hash: "top",
        },
      }),
    ).toBe("/de/artikel/x?a=1&a=2&b=c%20d#top");
    expect(
      getPathname({ locale: "de", href: { pathname: "/blog/[slug]/", params: { slug: "x" } } }),
    ).toBe("/de/artikel/x/");
  });

  it('a locale where the page is false: ""', () => {
    expect(
      getPathname({ locale: "de", href: { pathname: "/news/[id]", params: { id: "7" } } }),
    ).toBe("");
  });

  it("errors: not a key (href_template), no map (href_template), a missing or malformed value", () => {
    const code = (f: () => unknown) => {
      try {
        f();
      } catch (error) {
        return (error as { code?: string }).code;
      }
      return "no error";
    };
    expect(
      code(() =>
        getPathname({ locale: "de", href: { pathname: "/nope/[x]", params: { x: "1" } } }),
      ),
    ).toBe("href_template");
    const bare = createGetPathname(defineRouting({ locales: ["en", "de"], defaultLocale: "en" }));
    expect(
      code(() => bare({ locale: "de", href: { pathname: "/blog/[slug]", params: { slug: "x" } } })),
    ).toBe("href_template");
    expect(
      code(() => getPathname({ locale: "de", href: { pathname: "/blog/[slug]" } as never })),
    ).toBe("param_missing");
    expect(
      code(() =>
        getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params: { slug: ".." } } }),
      ),
    ).toBe("param_value");
    expect(
      code(() =>
        getPathname({
          locale: "de",
          href: { pathname: "/blog/[slug]", params: { slug: ["a"] } } as never,
        }),
      ),
    ).toBe("param_kind");
  });

  it("a STRING href with brackets is concrete text and never throws", () => {
    expect(getPathname({ locale: "de", href: "/files/[x]" })).toBe("/de/files/[x]");
    expect(() => getPathname({ locale: "de", href: "/blog/[slug]" })).not.toThrow();
  });
});

describe("getAlternates with a template href", () => {
  it("each locale's URL of the filled page; a locale where it is false left out", () => {
    expect(
      getAlternates(routing, {
        locale: "fr",
        href: { pathname: "/blog/[slug]", params: { slug: "x" } },
      }),
    ).toStrictEqual({
      canonical: "/fr/article/x",
      languages: {
        en: "/blog/x",
        de: "/de/artikel/x",
        fr: "/fr/article/x",
        "x-default": "/blog/x",
      },
    });
    expect(
      getAlternates(routing, {
        locale: "fr",
        href: { pathname: "/news/[id]", params: { id: "7" } },
      }),
    ).toStrictEqual({
      canonical: "/fr/nouvelles/7",
      languages: { en: "/news/7", fr: "/fr/nouvelles/7", "x-default": "/news/7" },
    });
  });
});

describe("<Link> and the router with a template href", () => {
  it("<Link>: the pathname localized, params gone, query kept", () => {
    render(
      <Link
        href={{ pathname: "/blog/[slug]", params: { slug: "x" }, query: { q: "1" } }}
        data-testid="l"
      >
        x
      </Link>,
      { wrapper },
    );
    expect(JSON.parse(screen.getByTestId("l").getAttribute("data-href")!)).toStrictEqual({
      pathname: "/de/artikel/x",
      query: { q: "1" },
    });
  });

  it("<Link locale='fr'>: the switch URL of the filled page", () => {
    render(
      <Link href={{ pathname: "/blog/[slug]", params: { slug: "x" } }} locale="fr" data-testid="l">
        x
      </Link>,
      { wrapper },
    );
    expect(JSON.parse(screen.getByTestId("l").getAttribute("data-href")!)).toStrictEqual({
      pathname: "/fr/article/x",
    });
  });

  it("<Link> to a locale where the page is false: the inert link", () => {
    render(
      <Link href={{ pathname: "/news/[id]", params: { id: "7" } }} data-testid="l">
        x
      </Link>,
      { wrapper },
    );
    expect(screen.getByTestId("l").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("l").hasAttribute("data-href")).toBe(false);
  });

  it("push, replace and prefetch format the URL with its query and hash", () => {
    const r = renderHook(() => useLocalizedRouter(), { wrapper }).result.current;
    const href = {
      pathname: "/blog/[slug]",
      params: { slug: "x" },
      query: { a: "1" },
      hash: "h",
    } as const;
    r.push(href);
    r.replace(href, { locale: "fr" });
    r.prefetch(href);
    expect(router.push).toHaveBeenCalledWith("/de/artikel/x?a=1#h", {});
    expect(router.replace).toHaveBeenCalledWith("/fr/article/x?a=1#h", {});
    expect(router.prefetch).toHaveBeenCalledWith("/de/artikel/x?a=1#h", {});
  });
});
