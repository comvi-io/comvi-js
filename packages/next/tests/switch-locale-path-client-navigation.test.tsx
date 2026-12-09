/**
 * Cold pass 5, L1: a switcher in `[locale]/layout.tsx` keeps the query and the hash of the page
 * it is on after a client navigation too. Next's router renders the new pathname first and
 * writes the URL with `history.pushState` in an insertion effect of that commit (no event), so
 * the switcher's render read the previous page's query. The order is simulated here: a parent
 * that pushes the URL in `useInsertionEffect`, the switcher below it.
 */
import React, { useInsertionEffect } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { useSwitchLocalePath } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";

let pathname = "/products/2";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({}) }));

const ROUTING: RoutingConfig = { locales: ["en", "uk"], defaultLocale: "en" };

function Switch() {
  const sw = useSwitchLocalePath();
  return <span data-testid="s">{`${sw("uk")} ${sw("en")}`}</span>;
}
/** Next's router: renders the new page, then writes its URL in an insertion effect. */
function Router({ url }: { url: string }) {
  useInsertionEffect(() => {
    if (location.pathname + location.search + location.hash !== url)
      history.pushState(null, "", url);
  }, [url]);
  return (
    <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
      <Switch />
    </I18nProvider>
  );
}

afterEach(cleanup);

const go = (rerender: (ui: React.ReactElement) => void, path: string, url: string) =>
  act(() => {
    pathname = path;
    rerender(<Router url={url} />);
  });

describe("useSwitchLocalePath after a client navigation", () => {
  it("drops the query of the page left, and takes the new page's query and hash", () => {
    pathname = "/products/2";
    history.replaceState(null, "", "/products/2?color=red");
    const { rerender } = render(<Router url="/products/2?color=red" />);
    expect(screen.getByTestId("s").textContent).toBe(
      "/uk/products/2?color=red /products/2?color=red",
    );

    go(rerender, "/products", "/products");
    expect(screen.getByTestId("s").textContent).toBe("/uk/products /products");

    go(rerender, "/products/3", "/products/3?size=m#top");
    expect(screen.getByTestId("s").textContent).toBe(
      "/uk/products/3?size=m#top /products/3?size=m#top",
    );
  });
});

/**
 * A link to the same path with another query (`/products` → `/products?sort=price`): Next
 * re-renders no layout, so only an event reaches the switcher. jsdom has no Navigation API:
 * a minimal `navigation` fires `currententrychange` synchronously from `pushState`, as a
 * browser does.
 */
describe("useSwitchLocalePath after a query-only navigation on the same path", () => {
  const push = history.pushState;
  afterEach(() => {
    history.pushState = push;
    delete (globalThis as { navigation?: EventTarget }).navigation;
  });
  function installNavigation() {
    // the API's own member, beside the events an element has too
    const navigation = Object.assign(new EventTarget(), { navigate() {} });
    (globalThis as { navigation?: EventTarget }).navigation = navigation;
    history.pushState = function (...args: Parameters<History["pushState"]>) {
      push.apply(history, args);
      navigation.dispatchEvent(new Event("currententrychange"));
    };
  }
  /** The provider's own updates after its mount land before the navigation. */
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  function Page() {
    return (
      <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
        <Switch />
      </I18nProvider>
    );
  }

  it("with the Navigation API, the switcher takes the new query", async () => {
    installNavigation();
    pathname = "/products";
    history.replaceState(null, "", "/products");
    render(<Page />);
    await settle();

    await act(async () => history.pushState(null, "", "/products?sort=price"));

    expect(screen.getByTestId("s").textContent).toBe(
      "/uk/products?sort=price /products?sort=price",
    );
  });

  it("with the Navigation API, a URL Next writes in an insertion effect re-renders no layout and schedules nothing there", async () => {
    installNavigation();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const page = <Page />; // the layout: the same element, which React does not render again
    function Next({ url }: { url: string }) {
      useInsertionEffect(() => {
        if (location.pathname + location.search !== url) history.pushState(null, "", url);
      }, [url]);
      return page;
    }
    pathname = "/products";
    history.replaceState(null, "", "/products");
    const { rerender } = render(<Next url="/products" />);
    await settle();

    await act(async () => rerender(<Next url="/products?sort=price" />));

    expect(screen.getByTestId("s").textContent).toBe(
      "/uk/products?sort=price /products?sort=price",
    );
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("a window property named navigation that is not the API (an element's id) is ignored", async () => {
    const element = document.createElement("div");
    element.id = "navigation";
    document.body.append(element);
    (globalThis as { navigation?: unknown }).navigation = element; // has addEventListener
    const listen = vi.spyOn(element, "addEventListener");
    pathname = "/products";
    history.replaceState(null, "", "/products");
    render(<Page />);
    await settle();

    await act(async () => history.pushState(null, "", "/products?sort=price"));

    expect(screen.getByTestId("s").textContent).toBe("/uk/products /products");
    expect(listen).not.toHaveBeenCalled();
    element.remove();
  });

  it("without it, the switcher keeps the query it rendered with", async () => {
    pathname = "/products";
    history.replaceState(null, "", "/products");
    render(<Page />);
    await settle();

    await act(async () => history.pushState(null, "", "/products?sort=price"));

    expect(screen.getByTestId("s").textContent).toBe("/uk/products /products");
  });
});
