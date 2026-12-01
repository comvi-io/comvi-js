/**
 * The second review round of the pathnames core (lot B1r2): one block per finding, each
 * seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import { finishUrl, formatUrl, prefixPath, type LocalePrefixMode } from "../src/index";

describe("r2-1. a runtime locale never makes a URL leave the origin or add a dot segment", () => {
  const BASE = "https://app.test/de/page";
  const MODES: LocalePrefixMode[] = ["always", "as-needed", "never"];
  const LOCALES = ["", " ", "/", "//x", "\\", ".", "..", "%2F", "%2e", "\t", "fr+CA"];

  it.each(LOCALES)("locale %j: same origin, the path kept, every mode and operation", (locale) => {
    for (const localePrefix of MODES) {
      const routing = { defaultLocale: "en", localePrefix };
      for (const op of [0, 1, 2] as const) {
        for (const path of ["/docs", "/", "/a/b"]) {
          const url = new URL(finishUrl(routing, path, locale, { op }), BASE);
          expect(url.origin, `${localePrefix} op ${op} ${path}`).toBe("https://app.test");
          // the path survives: the prefix is at most one segment and no dot segment ate it
          expect(url.pathname.endsWith(path === "/" ? "" : path), url.pathname).toBe(true);
        }
      }
      const href = formatUrl(undefined, routing, "/docs", locale);
      expect(new URL(href, BASE).origin).toBe("https://app.test");
      expect(new URL(prefixPath("/docs", locale, "en", localePrefix), BASE).pathname).toMatch(
        /\/docs$/,
      );
    }
  });

  it("pinned: empty, whitespace and dot prefixes add no segment; another unknown code is one encoded segment", () => {
    const always = { defaultLocale: "en", localePrefix: "always" } as const;
    expect(finishUrl(always, "/docs", "")).toBe("/docs");
    expect(finishUrl(always, "/docs", "  ")).toBe("/docs");
    expect(finishUrl(always, "/docs", ".")).toBe("/docs");
    expect(finishUrl(always, "/docs", "..")).toBe("/docs");
    expect(finishUrl(always, "/", "")).toBe("/");
    expect(finishUrl(always, "/docs", "/")).toBe("/%2F/docs");
    expect(finishUrl(always, "/docs", "fr+CA")).toBe("/fr%2BCA/docs");
    expect(finishUrl(always, "/docs", "de")).toBe("/de/docs");
    expect(finishUrl(always, "/", "de")).toBe("/de");
  });
});
