/**
 * Performance by counting work, not time (routing contract §6): a `pathnames`
 * map is compiled once per object, and a call after that makes no pass over it.
 */
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  prefixPath,
  resolvePath,
  routingWork,
  slugLocale,
  toLocalized,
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
    const before = { ...routingWork };
    const url = (href: string, locale: string) =>
      prefixPath(
        toLocalized(compilePathnames(proxy, false), href, locale),
        locale,
        "en",
        "as-needed",
      );

    url("/about", "de");
    const afterFirst = { ...reads };

    for (let i = 0; i < 1000; i++) {
      const c = compilePathnames(proxy, false)!;
      url("/about", "de");
      url("/elsewhere", "uk");
      resolvePath(c, "/ueber-uns", "de");
      resolvePath(c, "/kontakt", "uk");
      slugLocale(c, "/про-нас");
    }

    expect(routingWork.compile - before.compile).toBe(1);
    expect(reads).toEqual(afterFirst);
  });
});
