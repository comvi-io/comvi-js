/**
 * The 0.8 href contract, production build: the parameter checks are development's (their codes
 * there); production encodes what it is given and writes a best-effort URL, never a throw
 * (0.7 threw the codes in production too). `""` stays "no URL" where the page has none.
 */
import { describe, expect, it } from "vitest";
import { createGetPathname, defineRouting } from "../../src/routing/defineRouting";
import { switchLocalePath } from "../helpers/table";

const routing = defineRouting({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },
});
const getPathname = createGetPathname(routing);

describe("3. a template's invalid params: a best-effort URL, no throw", () => {
  it.each([
    [{ slug: ["a"] }, "/de/artikel/a"],
    [{ slug: "a", extra: "x" }, "/de/artikel/a"],
    [{ slug: ".." }, "/de"],
    [{}, ""],
  ])("params %j -> %j", (params, want) => {
    const url = getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params } as never });

    expect(url).toBe(want);
  });
});

describe("4. <LocaleParams> values that development rejects: the switch writes a URL with them", () => {
  it.each([
    [{ uk: { nope: "x" } }, "/uk/blog/hello"],
    [{ uk: { slug: ["a"] } }, "/uk/blog/a"],
    [{ uk: { slug: "" } }, ""],
  ])("values %j -> %j", (values, want) => {
    const url = switchLocalePath(routing, "/blog/hello", "en", "uk", values as never);

    expect(url).toBe(want);
  });
});
