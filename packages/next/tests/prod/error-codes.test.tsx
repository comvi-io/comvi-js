/**
 * O6: in production (`__DEV__` false) a routing client error is its code, never the
 * development sentence: `router.push(href, "en")` (0.7's signature) throws `router_options`.
 */
import React from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "../helpers/payload";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const { RoutedProvider: I18nProvider } = await import("../../src/routing/Boundary");
const { useLocalizedRouter } = await import("../../src/navigation");

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("de")} routing={{ locales: ["en", "de"], defaultLocale: "en" }}>
    {children}
  </I18nProvider>
);

describe("production routing errors are codes", () => {
  it.each(["push", "replace", "prefetch"] as const)("router.%s(href, locale)", (method) => {
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });
    const call = () =>
      (result.current[method] as (href: string, locale: string) => void)("/about", "en");
    expect(call).toThrow(`[@comvi/next] router.${method} (router_options).`);
    expect(call).not.toThrow(/signature|locale: "en"/);
  });
});
