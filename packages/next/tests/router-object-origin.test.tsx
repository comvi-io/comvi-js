/**
 * `useLocalizedRouter()` and `<Link>` with an object href that has an origin.
 * - `push()`/`replace()` of an object whose protocol is not http(s) do nothing, and the
 *   development warning gives that reason, never "another page's URL", and never prints the
 *   value (it may be `javascript:` or `data:` text).
 * - An origin named by `hostname` is an origin as one named by `host`: `{ hostname }` and
 *   `{ host }` render the same element and navigate the same way; without a protocol neither
 *   is an explicit origin (no URL).
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link, useLocalizedRouter } from "../src/navigation";
import type { HrefObject, RoutingConfig } from "../src/routing/types";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";

vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: unknown; children?: React.ReactNode }) =>
      react.createElement("a", { "data-next-link": JSON.stringify(href) }, children),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const MAP: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("push() and replace() of an object href whose protocol is not http(s)", () => {
  it("do nothing; development warns the real reason once, without the value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const replace = vi.spyOn(window.location, "replace").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    result.current.push({ protocol: "data:", pathname: "text/html,SECRET" });
    result.current.replace({ protocol: "javascript:", pathname: "alert('SECRET')" });
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    const said = warn.mock.calls.map((c) => String(c[0]));
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("COMVI_OFF_ORIGIN_HREF");
    expect(said[0]).not.toContain("SECRET");
  });
});

describe("an origin named by hostname is an origin, as one named by host", () => {
  const byHost: HrefObject = { protocol: "https", host: "example.org", pathname: "/x" };
  const byHostname: HrefObject = { protocol: "https", hostname: "example.org", pathname: "/x" };
  const bare: HrefObject = { hostname: "example.org", pathname: "/x" };
  const bareHost: HrefObject = { host: "example.org", pathname: "/x" };

  it.each([["with a protocol", byHost, byHostname]])(
    "<Link> hands { hostname } to Next as it hands { host }: one URL (%s)",
    (_, host, hostname) => {
      const given = (href: HrefObject) => {
        const { unmount } = render(<Link href={href}>x</Link>, { wrapper });
        const value = JSON.parse(screen.getByText("x").dataset.nextLink!) as HrefObject;
        unmount();
        return value;
      };

      const one = given(host);
      const other = given(hostname);

      expect(other).toEqual(hostname);
      expect(formatUrl(other)).toBe(formatUrl(one));
    },
  );

  // Without a protocol, either is protocol-relative: no explicit origin (the href rule)
  it("without a protocol, { hostname } and { host } alike: no URL, push() does nothing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    result.current.push(bareHost);
    result.current.push(bare);
    expect(assign).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});
