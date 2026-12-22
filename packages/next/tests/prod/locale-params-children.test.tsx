/**
 * Production (`__DEV__` false): `<LocaleParams>` with `children` still knows the page's parameters,
 * so content Next keeps for another page does not give it its values.
 */
import React, { useSyncExternalStore } from "react";
import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { payloadFor } from "../helpers/payload";
import { asData } from "../helpers/table";

import { RoutedProvider as I18nProvider } from "../../src/routing/Boundary";
import { useSwitchLocalePath } from "../../src/navigation";
import { LocaleParams } from "../../src/navigationExtras";
import type { RoutingConfig } from "../../src/routing/types";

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

const MAP: RoutingConfig = asData({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/[slug]/comments/[id]": { de: "/artikel/[slug]/kommentare/[id]" },
    "/about": {},
  },
});
const de = (slug: string) => ({ de: { slug } });
function Switch({ id = "in" }: { id?: string }) {
  return <span data-testid={id}>{useSwitchLocalePath()("de")}</span>;
}
const wrap = (children: React.ReactNode) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);
const shown = (id: string) => screen.getByTestId(id).textContent;

it("a kept one drops its values on another page and has them again on its own", () => {
  render(
    wrap(
      <LocaleParams value={de("hallo")}>
        <Switch />
      </LocaleParams>,
    ),
  );
  expect(shown("in")).toBe("/de/artikel/hallo");
  act(() => nav.go("/blog/other"));
  expect(shown("in")).toBe("/de/artikel/other");
  act(() => nav.go("/blog/hello"));
  expect(shown("in")).toBe("/de/artikel/hallo");
});

it("one that gets `children` later has the values of the page it was mounted on", () => {
  const { rerender } = render(wrap(<LocaleParams value={de("hallo")} />));
  rerender(
    wrap(
      <LocaleParams value={de("hallo")}>
        <Switch />
      </LocaleParams>,
    ),
  );
  expect(shown("in")).toBe("/de/artikel/hallo");
});
