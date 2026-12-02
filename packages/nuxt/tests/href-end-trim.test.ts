/**
 * An href's end is trimmed as a URL parser trims a whole input, never the path before `?` or
 * `#`: `/a/.. ?x=1` is `/a/..%20?x=1` (an ordinary segment), not the root. Both readers.
 */
import { describe, expect, it } from "vitest";
import * as noMap from "../src/runtime/routing/no-map";

const config = { locales: ["en", "de"], defaultLocale: "en", localePrefix: "as-needed" } as const;
const parsed = (url: string) => {
  const u = new URL(url, "https://x.test");
  return u.pathname + u.search + u.hash;
};

describe("the href's end, not the path before ? or #", () => {
  it.each([
    ["/a/.. ?x=1", "/de/a/..%20?x=1"],
    ["/a/.. #h", "/de/a/..%20#h"],
    ["/a/..  ", "/de"],
  ])("%j in de: %s", (href, want) => {
    expect(parsed(noMap.localizeHref(href, "de", config as never))).toBe(want);
  });
});
