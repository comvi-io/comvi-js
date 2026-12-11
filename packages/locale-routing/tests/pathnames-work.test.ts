/**
 * Performance by counting work, never time (routing contract §6, design note F.2 #2, #19):
 * a map is compiled once per object and grammar; a literal-only map does zero pattern
 * tests and no pass over the map per call; no map compiles nothing.
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  formatUrl,
  resolveHref,
  resolvePath,
  routingWork,
  slugLocale,
  toCanonical,
  type PathnamesMap,
} from "../src/index";
import { toLocalized } from "./helpers/test-only";

/** The map behind a proxy that counts how often it is enumerated and read. */
function counted(map: PathnamesMap) {
  const reads = { enumerations: 0, gets: 0 };
  const proxy = new Proxy(map, {
    ownKeys(target) {
      reads.enumerations++;
      return Reflect.ownKeys(target);
    },
    get(target, key, receiver) {
      reads.gets++;
      return Reflect.get(target, key, receiver);
    },
  });
  return { proxy, reads };
}

const ROUTING = { defaultLocale: "en", localePrefix: "as-needed" } as const;

describe("pathnames: work per call, counted", () => {
  it("a literal-only map: 1,000 mixed calls compile once, test no pattern, never read the map again", () => {
    const { proxy, reads } = counted({
      "/about": { de: "/ueber-uns", uk: "/про-нас" },
      "/contact": { de: "/kontakt" },
    });
    const before = { ...routingWork };
    compilePathnames(proxy, false);
    const afterFirst = { ...reads };

    for (let i = 0; i < 1000; i++) {
      const c = compilePathnames(proxy, false)!;
      formatUrl(c, ROUTING, "/about?x=1", "de");
      formatUrl(c, ROUTING, "/elsewhere", "uk");
      resolvePath(c, "/ueber-uns", "de");
      resolvePath(c, "/kontakt", "uk");
      resolvePath(c, "/missing/deep/path", "de");
      resolveHref(c, "/про-нас");
      toCanonical(c, "/about/", "de");
      toLocalized(c, "/contact", "de");
      slugLocale(c, "/про-нас");
    }

    expect(routingWork.compile - before.compile).toBe(1);
    expect(routingWork.tests - before.tests).toBe(0);
    expect(reads).toEqual(afterFirst);
  });

  it("no map, or an empty one: zero compile calls, the URL still prefixed", () => {
    const before = routingWork.compile;
    for (let i = 0; i < 100; i++) {
      expect(compilePathnames(undefined, false)).toBeUndefined();
      expect(compilePathnames({}, true)).toBeUndefined();
      expect(formatUrl(compilePathnames({}, false), ROUTING, "/about", "de")).toBe("/de/about");
    }
    expect(routingWork.compile).toBe(before);
  });

  it("a map with templates: compiled once per grammar; a call does exactly the tests it needs", () => {
    const map = {
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/docs/[...path]": { de: "/doku/[...path]" },
      "/about": { de: "/ueber-uns" },
    };
    const before = { ...routingWork };
    for (let i = 0; i < 100; i++) {
      compilePathnames(map, false);
      compilePathnames(map, true);
    }
    expect(routingWork.compile - before.compile).toBe(2);
    const c = compilePathnames(map, false)!;
    const tests = routingWork.tests;
    resolvePath(c, "/artikel/x", "de");
    // Exactly two (B1r item 18: a ceiling of 4 let the work double unseen): the locale's
    // ranked list answers at its first pattern (`/artikel/[slug]`), and the fixed point's
    // owner lookup at the first key pattern (`/blog/[slug]`); the public winner is known.
    expect(routingWork.tests - tests).toBe(2);
  });
});
