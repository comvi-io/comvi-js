/**
 * `useLocalizedRouter().prefetch()` of an object href whose protocol is not http(s) does
 * nothing, and the development warning gives the real reason (the protocol), never "another
 * page's URL", and never prints the value (it may be `javascript:` or `data:` text).
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { useLocalizedRouter } from "../src/navigation";
import type { RoutingConfig } from "../src/routing/types";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const MAP: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);

describe("prefetch() of an object href whose protocol is not http(s)", () => {
  it("does nothing; development warns the real reason once, without the value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    result.current.prefetch({ protocol: "javascript:", pathname: "alert('SECRET')" });
    expect(router.prefetch).not.toHaveBeenCalled();
    const said = warn.mock.calls.map((c) => String(c[0]));
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("COMVI_OFF_ORIGIN_HREF");
    expect(said[0]).not.toContain("SECRET");
  });
});
