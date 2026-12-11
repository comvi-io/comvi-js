// @vitest-environment node
/**
 * No diagnostic prints a rejected value: an href or URL the routing refuses may carry a token,
 * an address or a message body. The diagnostic names the option and what it must be.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));

const { getAlternates, defineRouting } = await import("../src/index");
const { createRedirect } = await import("../src/routing/redirect");

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });

describe("no diagnostic prints a rejected value", () => {
  it("getAlternates' warning for an href outside the app", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      getAlternates(routing, { locale: "en", href: "//cdn.example/file?token=SECRET" }),
    ).toEqual({});
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).not.toMatch(/SECRET|cdn\.example/);
    warn.mockRestore();
  });

  it("redirect's no_url", () => {
    const { redirect } = createRedirect(routing);
    const error = (() => {
      try {
        redirect({
          href: { protocol: "mailto", pathname: "team@example.org?body=SECRET" } as never,
          locale: "de",
        });
      } catch (e) {
        return e as Error & { code?: string };
      }
    })();
    expect(error?.code).toBe("no_url");
    expect(error?.message).not.toMatch(/SECRET|team@example/);
  });
});
