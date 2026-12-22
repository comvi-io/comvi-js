/**
 * COMVI-282: `<LocaleParams value>` around a switcher. The values are there during the render: in
 * the server HTML and in the hydrating render. They are for the pages that have the parameters it was
 * mounted with: Next keeps a parallel route's old content on screen, and refreshes it, on a page
 * without a file for the slot. `usePathname` here is REACTIVE (subscribed), as Next's is.
 */
import React, { StrictMode, useSyncExternalStore } from "react";
import { act, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { useSwitchLocalePath } from "../src/navigation";
import { LocaleParams } from "../src/navigationExtras";
import type { RoutingConfig } from "../src/routing/types";

const nav = vi.hoisted(() => {
  let pathname = "/blog/hello";
  const listeners = new Set<() => void>();
  return {
    get: () => pathname,
    go: (p: string) => {
      pathname = p;
      for (const l of listeners) l();
    },
    subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => useSyncExternalStore(nav.subscribe, nav.get, nav.get),
  useRouter: () => ({}),
}));

const MAP: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/[slug]/comments/[id]": { de: "/artikel/[slug]/kommentare/[id]" },
    "/docs/[...path]": { de: "/doku/[...path]" },
    "/tag/[tag]": {},
    "/tag/archive/[tag]": {},
    "/shop/[section]/[item]": {},
    "/shop/[section]/[item]/reviews": {},
    "/list/a/[[...list]]": {},
    "/list/b/[[...list]]": {},
    "/about": {},
  },
};
const de = (slug: string) => ({ de: { slug } });
function Switch({ id = "in", to = "de" }: { id?: string; to?: string }) {
  return <span data-testid={id}>{useSwitchLocalePath()(to)}</span>;
}
const wrap = (children: React.ReactNode) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);
const shown = (id: string) => screen.getByTestId(id).textContent;

describe("<LocaleParams value> around a switcher", () => {
  afterEach(() => {
    act(() => nav.go("/blog/hello"));
    vi.restoreAllMocks();
  });

  it("the server HTML has the translated slug, and it hydrates without a mismatch", async () => {
    const tree = wrap(
      <LocaleParams value={de("hallo")}>
        <Switch />
      </LocaleParams>,
    );
    const html = renderToString(tree);
    expect(html).toContain("/de/artikel/hallo");
    const error = vi.spyOn(console, "error");
    const recovered = vi.fn();
    const box = document.body.appendChild(document.createElement("div"));
    box.innerHTML = html;
    const root = hydrateRoot(box, tree, { onRecoverableError: recovered });
    await act(async () => {});
    expect(box.textContent).toBe("/de/artikel/hallo");
    expect(recovered).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    act(() => root.unmount());
    box.remove();
  });

  it("a switcher outside it gets the values after hydration, as without children", () => {
    const tree = wrap(
      <>
        <Switch id="out" />
        <LocaleParams value={de("hallo")}>
          <Switch />
        </LocaleParams>
      </>,
    );
    expect(renderToString(tree)).toMatch(/"out"[^>]*>\/de\/artikel\/hello</);
    render(<StrictMode>{tree}</StrictMode>);
    expect(shown("out")).toBe("/de/artikel/hallo");
    expect(shown("in")).toBe("/de/artikel/hallo");
  });

  it("kept on another page: its values are not used there, new ones of a refresh included; back, they are", () => {
    const tree = (slug: string) =>
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de(slug)}>
            <Switch />
          </LocaleParams>
        </>,
      );
    const { rerender } = render(tree("hallo"));
    act(() => nav.go("/blog/other"));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/other", "/de/artikel/other"]);
    // router.refresh() renders the kept slot again, with its own page's new data
    rerender(tree("hallo-2"));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/other", "/de/artikel/other"]);
    // a page without that parameter: no development error for values that are not its own
    act(() => nav.go("/about"));
    expect([shown("in"), shown("out")]).toEqual(["/de/about", "/de/about"]);
    act(() => nav.go("/blog/hello"));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/hallo-2", "/de/artikel/hallo-2"]);
  });

  it("away and back with the same value: a switcher outside has the values again", () => {
    render(
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de("hallo")}>
            <Switch />
          </LocaleParams>
        </>,
      ),
    );
    act(() => nav.go("/blog/other"));
    expect(shown("out")).toBe("/de/artikel/other");
    act(() => nav.go("/blog/hello"));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/hallo", "/de/artikel/hallo"]);
  });

  it("in a layout of the page's segment: the pages under it keep the values, whichever came first", () => {
    for (const urls of [
      ["/blog/hello", "/blog/hello/comments/5"],
      ["/blog/hello/comments/5", "/blog/hello"],
    ]) {
      act(() => nav.go(urls[0]!));
      const { unmount } = render(
        wrap(
          <>
            <Switch id="out" />
            <LocaleParams value={de("hallo")}>
              <Switch />
            </LocaleParams>
          </>,
        ),
      );
      for (const url of urls) {
        act(() => nav.go(url));
        const want = url
          .replace("/blog/hello", "/de/artikel/hallo")
          .replace("comments", "kommentare");
        expect([shown("in"), shown("out")]).toEqual([want, want]);
      }
      unmount();
    }
  });

  it("values that come later, and a locale added to them, reach the switchers", () => {
    const tree = (value: Record<string, { slug: string }> | undefined) =>
      wrap(
        <>
          <Switch id="out" />
          <Switch id="en" to="en" />
          <LocaleParams value={value}>
            <Switch />
          </LocaleParams>
        </>,
      );
    const { rerender } = render(tree(undefined));
    expect(shown("in")).toBe("/de/artikel/hello");
    rerender(tree(de("hallo")));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/hallo", "/de/artikel/hallo"]);
    expect(shown("en")).toBe("/blog/hello");
    rerender(tree({ en: { slug: "hello-en" }, de: { slug: "hallo" } }));
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/hallo", "/de/artikel/hallo"]);
    expect(shown("en")).toBe("/blog/hello-en");
  });

  it("a kept one leaves the values the page on screen gave", () => {
    const tree = (page: React.ReactNode) =>
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de("hallo")}>
            <Switch />
          </LocaleParams>
          {page}
        </>,
      );
    const { rerender } = render(tree(null));
    act(() => nav.go("/blog/other"));
    rerender(tree(<LocaleParams value={de("andere")} />));
    // The kept one's own switcher has no values of its own here: the page's reach it.
    expect([shown("in"), shown("out")]).toEqual(["/de/artikel/andere", "/de/artikel/andere"]);
  });

  /** A layout of the segment around a switcher, and a page under it. */
  const nested = (value: Record<string, { slug: string }> | undefined, page: React.ReactNode) =>
    wrap(
      <>
        <Switch id="out" />
        <LocaleParams value={value}>
          <Switch />
          {page}
        </LocaleParams>
      </>,
    );
  const comment = <LocaleParams value={{ de: { slug: "hallo", id: "fuenf" } }} />;

  it("a page mounted later gives the switchers outside its values, a kept layout does not take them back", () => {
    const { rerender } = render(nested(de("hallo"), null));
    act(() => {
      nav.go("/blog/hello/comments/5");
      rerender(nested(de("hallo"), comment));
    });
    expect(shown("in")).toBe("/de/artikel/hallo/kommentare/5");
    expect(shown("out")).toBe("/de/artikel/hallo/kommentare/fuenf");
    // The page goes: the layout's values are the switchers' again.
    act(() => {
      nav.go("/blog/hello");
      rerender(nested(de("hallo"), null));
    });
    expect(shown("out")).toBe("/de/artikel/hallo");
  });

  it("without a value it leaves the page's own, inside and outside", () => {
    act(() => nav.go("/blog/hello/comments/5"));
    const { rerender, unmount } = render(nested(undefined, comment));
    const want = "/de/artikel/hallo/kommentare/fuenf";
    expect([shown("in"), shown("out")]).toEqual([want, want]);
    rerender(nested(de("hallo"), comment));
    expect(shown("in")).toBe("/de/artikel/hallo/kommentare/5");
    unmount();
  });

  it("the older of two goes, or loses its value: the newer one's values stay", () => {
    const two = (older: React.ReactNode) =>
      wrap(
        <>
          <Switch id="out" />
          {older}
          <LocaleParams key="new" value={de("neu")}>
            x
          </LocaleParams>
        </>,
      );
    const old = (value?: Record<string, { slug: string }>) => (
      <LocaleParams key="old" value={value}>
        y
      </LocaleParams>
    );
    for (const later of [null, old(undefined)]) {
      const { rerender, unmount } = render(two(old(de("alt"))));
      expect(shown("out")).toBe("/de/artikel/neu");
      rerender(two(later));
      expect(shown("out")).toBe("/de/artikel/neu");
      unmount();
    }
  });

  it("a hard load and a client navigation agree: the page's values, not its layout's", () => {
    act(() => nav.go("/blog/hello/comments/5"));
    for (const strict of [false, true]) {
      const tree = nested(de("hallo"), comment);
      const { unmount } = render(strict ? <StrictMode>{tree}</StrictMode> : tree);
      expect(shown("out")).toBe("/de/artikel/hallo/kommentare/fuenf");
      unmount();
    }
  });

  it("a layout refreshed with a new value does not take the page's place", () => {
    act(() => nav.go("/blog/hello/comments/5"));
    const { rerender, unmount } = render(nested(de("hallo"), comment));
    rerender(nested({ en: { slug: "hello" }, de: { slug: "hallo" } }, comment));
    expect(shown("out")).toBe("/de/artikel/hallo/kommentare/fuenf");
    unmount();
  });

  it("one around the switcher without values leaves the outer one's, in the server HTML too", () => {
    for (const value of [undefined, null, {}, { de: {} }, { de: { slug: undefined } }]) {
      const tree = wrap(
        <LocaleParams value={de("hallo")}>
          <LocaleParams value={value}>
            <Switch />
          </LocaleParams>
        </LocaleParams>,
      );
      expect(renderToString(tree)).toContain("/de/artikel/hallo");
      const { unmount } = render(tree);
      expect(shown("in")).toBe("/de/artikel/hallo");
      unmount();
    }
  });

  it("`children` given as `undefined` is still around: no value, nothing given", () => {
    render(
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de("hallo")} />
          <LocaleParams value={null}>{undefined}</LocaleParams>
        </>,
      ),
    );
    expect(shown("out")).toBe("/de/artikel/hallo");
  });

  it("`null` without `children`, what a Server Component's `{undefined}` arrives as, gives nothing", () => {
    // React's client drops a prop that is `undefined`
    const props = { value: null } as unknown as { value: { de: { slug: string } } };
    render(
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de("hallo")} />
          <LocaleParams {...props} />
        </>,
      ),
    );
    expect(shown("out")).toBe("/de/artikel/hallo");
  });

  it("hidden and shown again (`<Activity>`), it keeps its place", () => {
    const tree = (alt: React.ReactNode, mode: "visible" | "hidden") =>
      wrap(
        <>
          <Switch id="out" />
          <React.Activity mode={mode}>{alt}</React.Activity>
          <LocaleParams value={de("neu")}>y</LocaleParams>
        </>,
      );
    for (const alt of [
      <LocaleParams value={de("alt")}>x</LocaleParams>,
      <LocaleParams value={de("alt")} />,
    ]) {
      const { rerender, unmount } = render(tree(alt, "visible"));
      for (const mode of ["visible", "hidden", "visible"] as const) {
        rerender(tree(alt, mode));
        expect(shown("out")).toBe("/de/artikel/neu");
      }
      unmount();
    }
  });

  it("without `children`, left behind and hidden: shown again it gives its values, as before", () => {
    const tree = (mode: "visible" | "hidden") =>
      wrap(
        <>
          <Switch id="out" />
          <React.Activity mode={mode}>
            <LocaleParams value={de("hallo")} />
          </React.Activity>
        </>,
      );
    const { rerender } = render(tree("visible"));
    act(() => nav.go("/blog/other"));
    rerender(tree("hidden"));
    act(() => nav.go("/blog/hello"));
    expect(shown("out")).toBe("/de/artikel/hello");
    rerender(tree("visible"));
    expect(shown("out")).toBe("/de/artikel/hallo");
  });

  it("without `children`: a new value takes the switchers, as before", () => {
    const tree = (a: string) =>
      wrap(
        <>
          <Switch id="out" />
          <LocaleParams value={de(a)} />
          <LocaleParams value={de("neu")} />
        </>,
      );
    const { rerender } = render(tree("alt"));
    expect(shown("out")).toBe("/de/artikel/neu");
    rerender(tree("aktuell"));
    expect(shown("out")).toBe("/de/artikel/aktuell");
  });

  it("without `children`, left behind: a layout that gets values later does not bring them back", () => {
    const seite = <LocaleParams value={de("seite")} />;
    const { rerender } = render(nested(undefined, seite));
    expect(shown("out")).toBe("/de/artikel/seite");
    act(() => nav.go("/blog/hello/comments/5"));
    rerender(nested(de("hallo"), seite));
    expect(shown("out")).toBe("/de/artikel/hallo/kommentare/5");
  });

  it("the same parameter on another page, or under another section, is another page's", () => {
    const at = (from: string, to: string, value: Record<string, string | string[]>) => {
      act(() => nav.go(from));
      const { unmount } = render(
        wrap(
          <LocaleParams value={{ de: value }}>
            <Switch />
          </LocaleParams>,
        ),
      );
      act(() => nav.go(to));
      const url = shown("in");
      unmount();
      return url;
    };
    expect(at("/tag/hello", "/tag/archive/hello", { tag: "hallo" })).toBe("/de/tag/archive/hello");
    expect(at("/shop/books/item", "/shop/games/item", { item: "ding" })).toBe(
      "/de/shop/games/item",
    );
    expect(at("/shop/books/item", "/shop/books/item/reviews", { item: "ding" })).toBe(
      "/de/shop/books/ding/reviews",
    );
    expect(at("/list/a", "/list/b", { list: ["eins"] })).toBe("/de/list/b");
  });

  it("a list parameter: the same list is the same page", () => {
    act(() => nav.go("/docs/a/b"));
    const { unmount } = render(
      wrap(
        <LocaleParams value={{ de: { path: ["x", "y"] } }}>
          <Switch />
        </LocaleParams>,
      ),
    );
    expect(shown("in")).toBe("/de/doku/x/y");
    act(() => nav.go("/docs/a/c"));
    expect(shown("in")).toBe("/de/doku/a/c");
    act(() => nav.go("/docs/a/b"));
    expect(shown("in")).toBe("/de/doku/x/y");
    unmount();
  });

  it("`null` or `undefined` keeps the slug on screen", () => {
    for (const value of [null, undefined]) {
      const { unmount } = render(
        wrap(
          <LocaleParams value={value}>
            <Switch />
          </LocaleParams>,
        ),
      );
      expect(shown("in")).toBe("/de/artikel/hello");
      unmount();
    }
  });

  it("development: a name the page does not have is an error where it is given", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        wrap(
          <LocaleParams value={{ de: { slgu: "x" } }}>
            <Switch />
          </LocaleParams>,
        ),
      ),
    ).toThrow(/slgu/);
  });
});
