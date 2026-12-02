// @vitest-environment node
/**
 * An object href is one URL: only the end of the WHOLE final href is trimmed (as a URL parser
 * trims its input), so a pathname's own trailing characters before an appended `query`,
 * `search` or `hash` are part of the URL.
 */
import { describe, expect, it } from "vitest";
import { createGetPathname, defineRouting } from "../src/index";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const getPathname = createGetPathname(routing);
const q = (url: string) => new URLSearchParams(url.slice(url.indexOf("?") + 1));

describe("object href: only the end of the whole href is trimmed", () => {
  it('{ pathname: "/search?q=red ", query: { page: 2 } } keeps "red "', () => {
    const url = getPathname({
      locale: "de",
      href: { pathname: "/search?q=red ", query: { page: 2 } },
    });
    expect(url.startsWith("/de/search?")).toBe(true);
    expect(q(url).get("q")).toBe("red ");
    expect(q(url).get("page")).toBe("2");
  });

  it("with a hash after it too", () => {
    const url = getPathname({ locale: "de", href: { pathname: "/search?q=red ", hash: "top" } });
    expect(url).toMatch(/#top$/);
    expect(q(url.split("#")[0]!).get("q")).toBe("red ");
  });

  it("at the end of the whole href the run is trimmed", () => {
    expect(getPathname({ locale: "de", href: { pathname: "/search?q=red " } })).toBe(
      "/de/search?q=red",
    );
  });
});
