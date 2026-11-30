/**
 * Performance by counting work, not time (routing contract §6): a `pathnames`
 * map is compiled once per object, and a call after that makes no pass over it.
 */
import { describe, expect, it } from "vitest";
import {
  buildLocalizedPath,
  compileCount,
  resolvePathname,
  slugLocale,
  type PathnamesMap,
} from "../src/index";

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

describe("pathnames: compiled once, no pass over the map per call", () => {
  it("1,000 calls of each lookup compile the map once and never read it again", () => {
    const { proxy, reads } = counted({
      "/about": { de: "/ueber-uns", uk: "/про-нас" },
      "/contact": { de: "/kontakt" },
    });
    const before = compileCount.value;
    const options = { defaultLocale: "en", localePrefix: "as-needed" as const, pathnames: proxy };

    buildLocalizedPath("/about", "de", options);
    const afterFirst = { ...reads };

    for (let i = 0; i < 1000; i++) {
      buildLocalizedPath("/about", "de", options);
      buildLocalizedPath("/elsewhere", "uk", options);
      resolvePathname("/ueber-uns", "de", proxy);
      resolvePathname("/kontakt", "uk", proxy);
      slugLocale("/про-нас", proxy);
    }

    expect(compileCount.value - before).toBe(1);
    expect(reads).toEqual(afterFirst);
  });
});
