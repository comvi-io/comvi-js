/**
 * The contract matrix's `pathnames` rows, answered by the core alone (design note D.1
 * steps 2, 4, 6, 7), before either adapter runs them: the rows an adapter lot turns on
 * already state what the shared matcher answers. Status, `Location` and locale; the
 * cookie is the adapters' (lot A's rule).
 */
import { describe, expect, it } from "vitest";
import { RESPONSE_CASES, POLICY_LOCALES } from "@comvi/test-utils/routingPolicyContract";
import {
  compilePathnames,
  finishUrl,
  pathOf,
  resolvePath,
  splitLocalePrefix,
  validatePathnames,
} from "../src/index";

const rows = RESPONSE_CASES.filter((row) => row.settings.pathnames && row.request.path !== "/");

describe("matrix rows with pathnames, through the core", () => {
  it("there are such rows, and every one carries a locale prefix", () => {
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const row of rows)
      expect(splitLocalePrefix(row.request.path, POLICY_LOCALES).locale).toBeDefined();
  });

  it.each(rows)("$why", ({ settings, request, expected }) => {
    const map = settings.pathnames!;
    validatePathnames(map, POLICY_LOCALES, "@comvi/test", { emptyRest: false });
    const c = compilePathnames(map, false)!;
    const { locale, rest } = splitLocalePrefix(request.path, POLICY_LOCALES);
    const r = resolvePath(c, rest, locale!);
    const routing = { defaultLocale: "en", localePrefix: settings.localePrefix ?? "as-needed" };
    const want = finishUrl(routing, r && r.t === 0 ? pathOf(c, r, locale!)! : rest, locale!);
    expect({
      status: want === request.path ? 200 : 307,
      location: want === request.path ? null : want,
      locale,
    }).toEqual({ status: expected.status, location: expected.location, locale: expected.locale });
  });
});
