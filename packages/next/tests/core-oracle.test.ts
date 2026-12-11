/**
 * The oracle of the browser's routing core (`src/routing/core.ts`) and of the href contract on
 * top of it (`urlOf`, `linkHref`, `switchLocalePath`), development build: per category,
 * generated maps, routings and inputs, each function asked of the core (on the engine's own
 * `browserTable`, as `withComvi()` writes it) and of the shared engine, the answers (an error by
 * its code and message) required equal. Each category also asserts what its cases reached, so a
 * generator that stopped producing a case shows up red. The production build's run is
 * `tests/prod/core-oracle.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as E from "@comvi/locale-routing";
import {
  FIXED,
  LOCALES,
  compareCore,
  compareHrefs,
  compareSwitch,
  randomMaps,
  rng,
  shapes,
  tally,
  type Corrupt,
  type Map_,
  type Modes,
  type Shape,
  type Tally,
} from "./helpers/oracle";

function check(maps: Map_[], s: Shape[], seed: number, corrupt?: Corrupt, modes?: Modes): Tally {
  const random = rng(seed);
  const t = tally();
  for (const map of maps) {
    // the core reads only validated maps, as the engine does
    E.validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false });
    compareCore(t, map, s, random, false, corrupt, modes);
    compareHrefs(
      t,
      map,
      s.filter(() => random() < 0.5),
      random,
      false,
      corrupt,
      modes,
    );
    compareSwitch(t, map, random, false, corrupt, modes);
  }
  return t;
}

// development warnings are not answers
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const differing = (t: Tally) =>
  Object.fromEntries(Object.entries(t.differ).map(([k, v]) => [k, v]));

describe("the routing core and the href contract answer as the engine (development)", () => {
  it.each([
    [
      "prefix modes × trailingSlash",
      [FIXED[0]!, ...randomMaps(1, 6)],
      shapes({}),
      11,
      ["t0via1", "t0via2", "url", "url:none"],
    ],
    [
      "custom prefixes",
      [FIXED[1]!, ...randomMaps(6, 4)],
      shapes({ localePrefixes: { de: "/deutsch", fr: "/fr-fr" } }, [
        "always",
        "as-needed",
        "prefix-and-default",
      ]),
      12,
      ["t0via1", "url", "url:none"],
    ],
    [
      "prefix-and-default: both URLs of the default",
      [FIXED[2]!, ...randomMaps(2, 4)],
      shapes({}, ["prefix-and-default"]),
      13,
      ["t0via1", "t2", "url"],
    ],
    [
      "[x], [...x], [[...x]]: ranks, captures and the tails",
      [FIXED[3]!, FIXED[8]!, FIXED[9]!, ...randomMaps(3, 8)],
      shapes({}),
      14,
      [
        "t0via1",
        "t0via2",
        "error:param_missing",
        "error:param_kind",
        "error:param_value",
        "error:href_template",
      ],
    ],
    [
      "displaced keys: a key that is another page's value in a locale",
      [FIXED[4]!, FIXED[5]!, FIXED[6]!, FIXED[10]!],
      shapes({}),
      15,
      ["t0via1", "t0via2", "t0via3", "url:none"],
    ],
    [
      "`false` pages (outside i18n) and `false` locales",
      [FIXED[7]!, ...randomMaps(4, 6)],
      shapes({}),
      16,
      ["t1", "t2", "url", "url:none", "error:param_unknown"],
    ],
  ] as const)(
    "%s",
    (_name, maps, s, seed, reached) => {
      const t = check([...maps] as Map_[], [...s] as Shape[], seed);

      expect(differing(t)).toEqual({});
      expect(Object.keys(t.equal).sort()).toEqual(CATEGORIES);
      for (const r of reached) expect([...t.reach]).toContain(r);
    },
    240_000,
  );

  it("domains: destinations, the basePath in `o`, the shared unprefixed table", () => {
    const unprefixed = ["en", "de", "fr"];
    const maps = [FIXED[0]!, ...randomMaps(5, 6, unprefixed)];
    const t = tally();
    const random = rng(17);
    for (const map of maps) compareCore(t, map, shapes({}, ["never", "as-needed"]), random, false);

    expect(differing(t)).toEqual({});
    for (const r of ["t0via1", "t0via3", "url"]) expect([...t.reach]).toContain(r);
  }, 240_000);

  it("domains with their own prefix modes: destinations carrying `m`, in every mode", () => {
    const t = check(
      [FIXED[0]!, FIXED[2]!, FIXED[7]!, ...randomMaps(7, 4)],
      shapes({}),
      18,
      undefined,
      {},
    );

    expect(differing(t)).toEqual({});
    expect(Object.keys(t.equal).sort()).toEqual(CATEGORIES);
  }, 240_000);
});

/** Every category of the run: a missing one is a generator that stopped producing it. */
const CATEGORIES = [
  "<Link href={switchLocalePath(l)} locale={l}>: as it is",
  "a concrete path of a key",
  "a concrete path of a key <Link>",
  "a key, a query and a hash",
  "a key, a query and a hash <Link>",
  "a key, one trailing slash",
  "a key, one trailing slash <Link>",
  "a path off the map",
  "a path off the map <Link>",
  "a string written //host: no URL",
  "a string written //host: no URL <Link>",
  "an object with an origin (http): as written",
  "an object with an origin (http): as written <Link>",
  "an unclean path: cleaned and prefixed as written",
  "an unclean path: cleaned and prefixed as written <Link>",
  "external, relative, ?/#: as written",
  "external, relative, ?/#: as written <Link>",
  'no URL ("")',
  'no URL ("") <Link>',
  "localizedRef",
  "pageUrl",
  "recordsLocale",
  "resolvePath",
  "switchLocalePath",
  "templateRef",
  "toCanonical",
  "usableValues",
  "{ pathname: key, params }",
  "{ pathname: key, params } <Link>",
  "{ pathname: key, params, query, hash }",
  "{ pathname: key, params, query, hash } <Link>",
  "{ pathname: key, query, hash }",
  "{ pathname: key, query, hash } <Link>",
].sort();

describe("the oracle sees a wrong table", () => {
  it("a seeded build-time bug (the keys' pattern ranking reversed) turns the comparison red", () => {
    const reverse: Corrupt = (t) => {
      if (t.X && t.X[""]!.length > 1) t.X[""] = [...t.X[""]!].reverse();
    };

    const t = check([FIXED[3]!, FIXED[8]!, FIXED[9]!], shapes({}, ["as-needed"]), 14, reverse);

    expect(Object.keys(t.differ)).toEqual(
      expect.arrayContaining(["resolvePath", "toCanonical", "switchLocalePath"]),
    );
  }, 240_000);

  it("a seeded browser bug (the domain's own mode dropped from the destination) turns it red", () => {
    const t = check([FIXED[0]!, FIXED[7]!], shapes({}, ["as-needed"]), 18, undefined, {
      bug: ({ m: _m, ...dest }) => dest,
    });

    expect(Object.keys(t.differ)).toEqual(
      expect.arrayContaining(["pageUrl", "a key, a query and a hash <Link>", "switchLocalePath"]),
    );
  }, 240_000);
});
