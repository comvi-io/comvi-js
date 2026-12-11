// @vitest-environment node
/**
 * An object href is `{ pathname, query, hash }` (the 0.8 link contract): the query goes in
 * `query`, where its values are kept as given (a trailing space included). A `?` in `pathname`
 * is path text, percent-encoded as Next encodes it (0.7 read it as the start of a query).
 */
import { describe, expect, it } from "vitest";
import { createGetPathname, defineRouting } from "../src/index";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const getPathname = createGetPathname(routing);
const q = (url: string) => new URLSearchParams(url.slice(url.indexOf("?") + 1));

describe("object href: the query is the object's query", () => {
  it('{ pathname: "/search", query: { q: "red ", page: 2 } } keeps "red "', () => {
    const url = getPathname({
      locale: "de",
      href: { pathname: "/search", query: { q: "red ", page: 2 } },
    });

    expect(url.startsWith("/de/search?")).toBe(true);
    expect(q(url).get("q")).toBe("red ");
    expect(q(url).get("page")).toBe("2");
  });

  it("with a hash after it too", () => {
    const url = getPathname({
      locale: "de",
      href: { pathname: "/search", query: { q: "red " }, hash: "top" },
    });

    expect(url).toMatch(/#top$/);
    expect(q(url.split("#")[0]!).get("q")).toBe("red ");
  });

  it("0.8: a ? in pathname is path text, encoded; the path's trailing space is trimmed", () => {
    const url = getPathname({ locale: "de", href: { pathname: "/search?q=red " } });

    expect(url).toBe("/de/search%3Fq=red");
  });
});
