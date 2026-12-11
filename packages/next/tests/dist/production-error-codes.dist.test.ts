// @vitest-environment node
/**
 * The README tells apps to match a routing error by `error.code`. The production middleware's
 * own throws (not the validator's: that one is development and build only) carry it too.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");
const BASE = { locales: ["en", "de"], defaultLocale: "en" };
const thrown = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error as Error & { code?: string };
  }
  return undefined;
};

describe("the production middleware's configuration errors carry error.code", () => {
  it("alternateLinks() with no origin and no domains: link_origin", async () => {
    const { createMiddleware, alternateLinks } = await import(path.join(dist, "middleware.js"));
    const error = thrown(() => createMiddleware({ ...BASE, use: [alternateLinks()] }));
    expect(error?.code).toBe("link_origin");
    expect(error?.message).toContain("(link_origin)");
  });
  it("domains without the plugin in the middleware's use: use_missing", async () => {
    const { createMiddleware } = await import(path.join(dist, "middleware.js"));
    const error = thrown(() =>
      createMiddleware({
        ...BASE,
        domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
      }),
    );
    expect(error?.code).toBe("use_missing");
  });
});
