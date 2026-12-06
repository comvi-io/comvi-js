/**
 * `<Link>` with an object href that has an origin renders the decision `urlOf` makes for the
 * same object: a protocol other than `http`/`https` (`javascript:`, `data:`, `mailto`) is no URL,
 * the inert link; an `https` object with an empty pathname is a live external link. Neither
 * prints a development warning (so no diagnostic carries the rejected value).
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link } from "../src/navigation";
import { urlOf } from "../src/routing/utils";
import { defineRouting } from "../src/routing/defineRouting";
import type { HrefObject, RoutingConfig } from "../src/routing/types";

// Next's `<Link>` as it writes `href`: a string as given, an object through its `formatUrl`.
vi.mock("next/link", async () => {
  const react = await import("react");
  const { formatUrl: format } = await import("next/dist/shared/lib/router/utils/format-url.js");
  return {
    default: ({
      href,
      children,
      prefetch: _prefetch,
      ...rest
    }: {
      href: unknown;
      prefetch?: unknown;
      children?: React.ReactNode;
    }) =>
      react.createElement(
        "a",
        { href: typeof href === "string" ? href : format(href as never), ...rest },
        children,
      ),
  };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const MAP: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };
const routing = defineRouting(MAP);
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

const REJECTED: HrefObject[] = [
  { protocol: "javascript:", pathname: "alert(1)" },
  { protocol: "javascript", pathname: "alert(1)" },
  { protocol: "data:", pathname: "text/html,SECRET" },
  { protocol: "data", pathname: "text/html,SECRET" },
  { protocol: "mailto:", pathname: "team@example.org" },
  { protocol: "mailto", pathname: "team@example.org" },
  // a scheme that only begins with "http" or "https" is another scheme
  { protocol: "https-evil:", pathname: "x" },
  { protocol: "httpx", pathname: "x" },
];

describe("<Link> renders urlOf's decision for an object href with an origin", () => {
  it.each(REJECTED)("a non-http(s) protocol is the inert link: %j", (href) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(urlOf(routing, href, "en")).toBe("");
    render(
      <Link href={href} locale="de" data-testid="l" onClick={() => {}}>
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("l");
    expect(a.hasAttribute("href")).toBe(false);
    expect(a.getAttribute("aria-disabled")).toBe("true");
    expect(a.hasAttribute("data-comvi-disabled")).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("an https object with an empty pathname is a live external link, no warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const href: HrefObject = { protocol: "https", host: "example.org", pathname: "" };
    const want = formatUrl(href);
    expect(urlOf(routing, href, "de")).toBe(want);
    render(
      <Link href={href} data-testid="l">
        x
      </Link>,
      { wrapper },
    );
    const a = screen.getByTestId("l");
    expect(a.getAttribute("href")).toBe(want);
    expect(a.hasAttribute("aria-disabled")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});
