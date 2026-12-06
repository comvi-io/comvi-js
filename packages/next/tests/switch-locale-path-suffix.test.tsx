/**
 * Lot C1-Next fix round item 11: `useSwitchLocalePath` keeps the current URL's query and hash,
 * as our Nuxt adapter does (`packages/nuxt/src/runtime/composables/useSwitchLocalePath.ts:59`,
 * `route.fullPath`) and @nuxtjs/i18n does (10.7.0 `dist/runtime/routing/routing.js:42-61`,
 * `query` and `hash` of the route). Next has no server-side value of the hash, and
 * `useSearchParams` would force a Suspense boundary on every static page: the suffix is read
 * from the browser's URL after hydration (the server render has none, so hydration matches).
 */
import React from "react";
import { renderToString } from "react-dom/server";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { useSwitchLocalePath } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";
// O10: the canonical replace is opt-in: `<CanonicalPath/>` mounted for every test.
import { withCanonicalPath } from "./helpers/opt-ins";
withCanonicalPath();

vi.mock("next/navigation", () => ({ usePathname: () => "/about", useRouter: () => ({}) }));

const MAP: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" } },
};
function Switch() {
  const sw = useSwitchLocalePath();
  return <span data-testid="s">{`${sw("de")} ${sw("en")}`}</span>;
}
const ui = (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    <Switch />
  </I18nProvider>
);

describe("useSwitchLocalePath keeps the query and the hash", () => {
  it("in the browser: /de/ueber-uns?q=1#top and /about?q=1#top", () => {
    window.history.replaceState(null, "", "/about?q=1#top");
    render(ui);
    expect(screen.getByTestId("s").textContent).toBe("/de/ueber-uns?q=1#top /about?q=1#top");
  });

  it("the server render has no suffix (no hash on the server; hydration matches)", () => {
    expect(renderToString(ui)).toContain("/de/ueber-uns /about");
  });
});
