/**
 * Lot C1-Next item D: translated parameter values (routing contract 5.2). A page renders
 * `<LocaleParams value={{ de: { slug: "hallo" } }} />` to tell the switcher its per-locale
 * values; `useSwitchLocalePath()` (Nuxt's signature: `(locale) => string`, `""` where the
 * page has no URL) builds the switch URL of the CURRENT page with them, merged by parameter
 * name. The values apply only to the page they were given on: they are cleared when the page
 * goes, and ignored on another path. `getAlternates(routing, { locale, href, params })`
 * takes the same map. The SSR render has no values (named limit: the switcher in a layout
 * shows the untranslated slug until hydration), so server and client markup agree.
 */
import React from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { defineRouting, getAlternates } from "../src/index";
import { Link, useSwitchLocalePath } from "../src/navigation";
import { LocaleParams } from "../src/navigationExtras";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: react.forwardRef(function NextLinkStub(
      { href, children, ...rest }: { href: unknown; children?: React.ReactNode },
      ref: React.Ref<HTMLAnchorElement>,
    ) {
      return react.createElement("a", { href: String(href), ...rest, ref }, children);
    }),
  };
});
const nav = vi.hoisted(() => ({ pathname: "/blog/hello" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({}),
}));

const MAP = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]", fr: "/article/[slug]" },
    "/shop/[section]/[item]": { de: "/laden/[section]/[item]" },
    "/about": { de: false },
  },
} satisfies RoutingConfig;

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  nav.pathname = "/blog/hello";
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  expect(warn).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

const wrap =
  (locale: string) =>
  ({ children }: { children: React.ReactNode }) => (
    <I18nProvider payload={payloadFor(locale)} routing={MAP}>
      {children}
    </I18nProvider>
  );

function Switcher() {
  const switchLocalePath = useSwitchLocalePath();
  return (
    <ul>
      {MAP.locales.map((l) => (
        <li key={l} data-testid={l}>
          {switchLocalePath(l)}
        </li>
      ))}
    </ul>
  );
}
const shown = () =>
  Object.fromEntries(MAP.locales.map((l) => [l, screen.getByTestId(l).textContent]));

describe("useSwitchLocalePath", () => {
  it("without values: the current page in each locale; a switch is prefixed, the current locale is its public URL", () => {
    render(<Switcher />, { wrapper: wrap("en") });
    expect(shown()).toStrictEqual({
      en: "/blog/hello",
      de: "/de/artikel/hello",
      fr: "/fr/article/hello",
    });
  });

  it("reads the current URL in the current locale", () => {
    nav.pathname = "/de/artikel/hallo";
    render(<Switcher />, { wrapper: wrap("de") });
    expect(shown()).toStrictEqual({
      en: "/en/blog/hallo",
      de: "/de/artikel/hallo",
      fr: "/fr/article/hallo",
    });
  });

  it('"" for a locale where the page is false, without a warning', () => {
    nav.pathname = "/about";
    render(<Switcher />, { wrapper: wrap("en") });
    expect(shown()).toStrictEqual({ en: "/about", de: "", fr: "/fr/about" });
  });

  it("<LocaleParams> in the page: the translated value per locale, merged by name", () => {
    nav.pathname = "/shop/books/hello";
    render(
      <>
        <Switcher />
        <LocaleParams
          value={{ de: { item: "hallo" }, fr: { section: "livres", item: "bonjour" } }}
        />
      </>,
      { wrapper: wrap("en") },
    );
    expect(shown()).toStrictEqual({
      en: "/shop/books/hello",
      de: "/de/laden/books/hallo",
      fr: "/fr/shop/livres/bonjour",
    });
  });

  it("<LocaleParams> under <StrictMode> (Next's App Router in development): the values stay", () => {
    nav.pathname = "/shop/books/hello";
    // Around the provider, as the App Router puts it around the whole app
    const Provider = wrap("en");
    render(
      <React.StrictMode>
        <Provider>
          <Switcher />
          <LocaleParams
            value={{ de: { item: "hallo" }, fr: { section: "livres", item: "bonjour" } }}
          />
        </Provider>
      </React.StrictMode>,
    );
    expect(shown()).toStrictEqual({
      en: "/shop/books/hello",
      de: "/de/laden/books/hallo",
      fr: "/fr/shop/livres/bonjour",
    });
  });

  it("<LocaleParams> in an <Activity> hidden, then visible again: the values come back", () => {
    nav.pathname = "/shop/books/hello";
    const ui = (mode: "visible" | "hidden") => (
      <>
        <Switcher />
        <React.Activity mode={mode}>
          <LocaleParams value={{ de: { item: "hallo" } }} />
        </React.Activity>
      </>
    );
    const { rerender } = render(ui("visible"), { wrapper: wrap("en") });
    expect(shown().de).toBe("/de/laden/books/hallo");
    act(() => rerender(ui("hidden")));
    expect(shown().de).toBe("/de/laden/books/hello");
    act(() => rerender(ui("visible")));
    expect(shown().de).toBe("/de/laden/books/hallo");
  });

  it("values are dropped when the page goes", () => {
    const Page = ({ withParams }: { withParams: boolean }) => (
      <>
        <Switcher />
        {withParams && <LocaleParams value={{ de: { slug: "hallo" } }} />}
      </>
    );
    const { rerender } = render(<Page withParams />, { wrapper: wrap("en") });
    expect(shown().de).toBe("/de/artikel/hallo");
    rerender(<Page withParams={false} />);
    expect(shown().de).toBe("/de/artikel/hello");
  });

  it("values given on one URL are never applied on another (before the new page gives its own)", () => {
    // The page's <LocaleParams> does not render again (memoized): its entry stays the one for
    // /blog/hello while the switcher is already on /blog/other.
    const Params = React.memo(() => <LocaleParams value={{ de: { slug: "hallo" } }} />);
    const { rerender } = render(
      <>
        <Switcher key="s" />
        <Params />
      </>,
      { wrapper: wrap("en") },
    );
    expect(shown().de).toBe("/de/artikel/hallo");
    nav.pathname = "/blog/other";
    rerender(
      <>
        <Switcher key="s" />
        <Params />
      </>,
    );
    expect(shown().de).toBe("/de/artikel/other");
  });

  it("SSR: the server render has no values, and hydration renders the same markup first", () => {
    const ui = (
      <>
        <Switcher />
        <LocaleParams value={{ de: { slug: "hallo" } }} />
      </>
    );
    const Wrapper = wrap("en");
    const html = renderToString(<Wrapper>{ui}</Wrapper>);
    expect(html).toContain("/de/artikel/hello");
    expect(html).not.toContain("hallo");
  });

  it("with <Link locale>: the switch URL, the cookie written on click", () => {
    nav.pathname = "/blog/hello";
    function LinkSwitcher() {
      const href = useSwitchLocalePath()("de");
      return (
        <Link href={href} locale="de" data-testid="sw">
          de
        </Link>
      );
    }
    render(
      <>
        <LinkSwitcher />
        <LocaleParams value={{ de: { slug: "hallo" } }} />
      </>,
      { wrapper: wrap("en") },
    );
    const a = screen.getByTestId("sw");
    expect(a.getAttribute("href")).toBe("/de/artikel/hallo");
    act(() => a.click());
    expect(document.cookie).toContain("comvi_locale=de");
  });

  it('no URL (""): the documented switcher renders no link for that locale', () => {
    nav.pathname = "/about";
    function LinkSwitcher() {
      const switchLocalePath = useSwitchLocalePath();
      return (
        <>
          {MAP.locales.map((l) => {
            const href = switchLocalePath(l);
            return href ? (
              <Link key={l} href={href} locale={l} data-testid={`sw-${l}`}>
                {l}
              </Link>
            ) : null;
          })}
        </>
      );
    }
    render(<LinkSwitcher />, { wrapper: wrap("en") });
    expect(screen.queryByTestId("sw-de")).toBeNull();
    expect(screen.getByTestId("sw-fr").getAttribute("href")).toBe("/fr/about");
  });
});

describe("getAlternates with params", () => {
  it("a name the page's key does not have is an error (param_unknown); undefined keeps the value", () => {
    const routing = defineRouting(MAP);
    let code: string | undefined;
    try {
      getAlternates(routing, { locale: "de", href: "/blog/hello", params: { de: { slugg: "x" } } });
    } catch (error) {
      code = (error as { code?: string }).code;
    }
    expect(code).toBe("param_unknown");
    expect(
      getAlternates(routing, {
        locale: "de",
        href: "/blog/hello",
        params: { de: { slug: undefined } },
      }).canonical,
    ).toBe("/de/artikel/hello");
  });

  it("each locale's own slug in hreflang and canonical", () => {
    expect(
      getAlternates(defineRouting(MAP), {
        locale: "de",
        href: "/blog/hello",
        params: { de: { slug: "hallo" }, fr: { slug: "bonjour" } },
      }),
    ).toStrictEqual({
      canonical: "/de/artikel/hallo",
      languages: {
        en: "/blog/hello",
        de: "/de/artikel/hallo",
        fr: "/fr/article/bonjour",
        "x-default": "/blog/hello",
      },
    });
  });
});
