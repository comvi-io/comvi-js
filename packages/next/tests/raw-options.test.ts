/**
 * `defineRouting` checks the options as the app wrote them, before its defaults: an accidental
 * `null` is refused, never read as "unset" (which would commit the API to accepting it).
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";

const code = (run: () => unknown) => {
  try {
    run();
    return "accepted";
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
};

describe("defineRouting: the raw options, before defaults", () => {
  it.each(["localeCookie", "localePrefix", "pathnames"])("%s: null is refused", (key) => {
    expect(
      code(() =>
        defineRouting({ locales: ["en", "de"], defaultLocale: "en", [key]: null } as never),
      ),
    ).not.toBe("accepted");
  });
  it("the same options unset are accepted", () => {
    expect(code(() => defineRouting({ locales: ["en", "de"], defaultLocale: "en" }))).toBe(
      "accepted",
    );
  });
});
