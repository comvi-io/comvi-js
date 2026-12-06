/**
 * Lot C1-Next fix round item 5: `<LocaleParams>` binds its values to the page it was given on.
 * In Next it re-renders on every navigation of its segment (a layout or template keeps it
 * mounted): a new pathname without a new `value` drops the values, so they never reach another
 * URL; a new `value` binds to the new page. Paths are compared without the locale prefix (the
 * `as-needed` strip of `/en/…` keeps them). Two on one page: the last mounted wins whole.
 * `usePathname` here is REACTIVE (subscribed), as Next's is.
 */
import React, { useSyncExternalStore } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
};

function Switch() {
  return <span data-testid="de">{useSwitchLocalePath()("de")}</span>;
}
const wrap = (children: React.ReactNode) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("<LocaleParams> binds to its page", () => {
  it("kept mounted (a layout) with the same value across a navigation: the values are dropped", () => {
    act(() => nav.go("/blog/hello"));
    render(
      wrap(
        <>
          <Switch />
          <LocaleParams value={{ de: { slug: "hallo" } }} />
        </>,
      ),
    );
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/hallo");
    act(() => nav.go("/blog/other"));
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/other");
  });

  it("a new value on the new page binds to it", () => {
    act(() => nav.go("/blog/hello"));
    function Page() {
      const slug = useSyncExternalStore(nav.subscribe, nav.get, nav.get).split("/")[2];
      return <LocaleParams value={{ de: { slug: `${slug}-de` } }} />;
    }
    render(
      wrap(
        <>
          <Switch />
          <Page />
        </>,
      ),
    );
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/hello-de");
    act(() => nav.go("/blog/other"));
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/other-de");
  });

  it("the as-needed strip of /en/... keeps the values (paths compared without the prefix)", () => {
    act(() => nav.go("/en/blog/hello"));
    render(
      wrap(
        <>
          <Switch />
          <LocaleParams value={{ de: { slug: "hallo" } }} />
        </>,
      ),
    );
    act(() => nav.go("/blog/hello"));
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/hallo");
  });

  it("two on one page: the last mounted wins whole", () => {
    act(() => nav.go("/blog/hello"));
    render(
      wrap(
        <>
          <Switch />
          <LocaleParams value={{ de: { slug: "first" } }} />
          <LocaleParams value={{ de: { slug: "second" } }} />
        </>,
      ),
    );
    expect(screen.getByTestId("de").textContent).toBe("/de/artikel/second");
  });
});
