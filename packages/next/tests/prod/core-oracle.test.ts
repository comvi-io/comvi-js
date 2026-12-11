/**
 * The oracle of the browser's routing core and the href contract, production build: on every
 * input the engine accepts, the core (on the engine's `browserTable`) answers as the engine.
 * Production checks no parameter (a best-effort URL where the engine throws), so those inputs
 * are left out here; `tests/core-oracle.test.ts` holds the development build to the engine's
 * codes and messages on every input.
 */
import { describe, expect, it } from "vitest";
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
} from "../helpers/oracle";

describe("the routing core and the href contract answer as the engine (production)", () => {
  it("every category, on the fixed maps and random ones", () => {
    const random = rng(21);
    const t = tally();
    for (const map of [...FIXED, ...randomMaps(7, 6)]) {
      E.validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false });
      compareCore(t, map, shapes({}), random, true);
      compareHrefs(
        t,
        map,
        shapes({}).filter(() => random() < 0.4),
        random,
        true,
      );
      compareSwitch(t, map, random, true);
    }

    expect(t.differ).toEqual({});
    expect(Object.keys(t.equal).length).toBe(32); // + "a string written //host: no URL" (and <Link>)
    for (const r of ["t0via1", "t0via2", "t0via3", "t1", "t2", "url", "url:none"])
      expect([...t.reach]).toContain(r);
  }, 240_000);
});
