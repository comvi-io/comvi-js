/**
 * "A navigation between two locales of the same page" is a switch and records the locale. The
 * page is the same when the destination is what the previous page's own switch gives for the
 * destination's locale: its key and parameters, with the translated parameter values that page
 * registered (`localizedRef`) where it has any. Parameters compare element by element.
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  localizedRef,
  recordsLocale,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const locales = ["en", "de", "uk"];
const map: PathnamesMap = { "/docs/[...path]": { de: false }, "/blog/[slug]": { de: false } };
validatePathnames(map, locales, "@comvi/next", { emptyRest: false });
const c = compilePathnames(map, false)!;
const routing = { locales, defaultLocale: "en", localePrefix: "always" as const };

describe("recordsLocale: the same page", () => {
  it("a rest parameter compares element by element: [a, b] is not [a,b]", () => {
    const two = { key: "/docs/[...path]", captures: { path: ["a", "b"] } };
    const one = { key: "/docs/[...path]", captures: { path: ["a,b"] } };
    expect(recordsLocale(c, routing, two, "uk", "de", { ref: one, locale: "en" })).toBe(false);
    expect(recordsLocale(c, routing, two, "uk", "de", { ref: two, locale: "en" })).toBe(true);
  });

  it("a string never equals a list of one", () => {
    const list = { key: "/docs/[...path]", captures: { path: ["a"] } };
    const text = { key: "/docs/[...path]", captures: { path: "a" } };
    expect(recordsLocale(c, routing, list, "uk", "de", { ref: text, locale: "en" })).toBe(false);
  });

  it("translated values: the previous page's switch target is the same page", () => {
    const hello = { key: "/blog/[slug]", captures: { slug: "hello" } };
    const pryvit = { key: "/blog/[slug]", captures: { slug: "pryvit" } };
    const values = { uk: { slug: "pryvit" } };
    // without the values the slugs differ: another page, and it has no German URL
    expect(recordsLocale(c, routing, pryvit, "uk", "de", { ref: hello, locale: "en" })).toBe(false);
    const switched = localizedRef(c, hello, values, "uk");
    expect(recordsLocale(c, routing, pryvit, "uk", "de", { ref: switched, locale: "en" })).toBe(
      true,
    );
    // a page the switch does not name is not the same page
    const other = { key: "/blog/[slug]", captures: { slug: "inshe" } };
    expect(recordsLocale(c, routing, other, "uk", "de", { ref: switched, locale: "en" })).toBe(
      false,
    );
  });
});
