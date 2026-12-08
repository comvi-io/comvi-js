/**
 * Cold pass 5, L1: a switcher in `[locale]/layout.tsx` keeps the query and the hash of the page
 * it is on after a client navigation too. Next's router renders the new pathname first and
 * writes the URL with `history.pushState` in an insertion effect of that commit (no event), so
 * the switcher's render read the previous page's query. The order is simulated here: a parent
 * that pushes the URL in `useInsertionEffect`, the switcher below it.
 */
import React, { useInsertionEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
