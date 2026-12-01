/**
 * The contract matrix's `pathnames` rows, answered by the core alone (design note D.1
 * steps 2, 4, 6, 7), before either adapter runs them: the rows an adapter lot turns on
 * already state what the shared matcher answers. Status, `Location` and locale; the
 * cookie is the adapters' (lot A's rule).
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_COOKIE,
  RESPONSE_CASES,
  POLICY_LOCALES,
} from "@comvi/test-utils/routingPolicyContract";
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
  it("there are such rows: prefixed ones, and unprefixed ones under never", () => {
    expect(rows.length).toBeGreaterThanOrEqual(12);
    for (const row of rows) {
      const prefixed = splitLocalePrefix(row.request.path, POLICY_LOCALES).locale !== undefined;
      expect(prefixed || row.settings.localePrefix === "never", row.why).toBe(true);
    }
    expect(rows.some((row) => row.settings.localePrefix === "never")).toBe(true);
  });

  it.each(rows)("$why", ({ settings, request, expected }) => {
    const map = settings.pathnames!;
    const mode = settings.localePrefix ?? "as-needed";
    // `U` of design note B.1: every locale under `never`, the one unprefixed route table.
    const unprefixed = mode === "never" ? POLICY_LOCALES : undefined;
    validatePathnames(map, POLICY_LOCALES, "@comvi/test", { emptyRest: false, unprefixed });
    const c = compilePathnames(map, false)!;
    const { locale: urlLocale, rest } = splitLocalePrefix(request.path, POLICY_LOCALES);
    // The rows' own selection: the prefix, else the cookie under `never`, else the default.
    const cookie = request.cookies?.[DEFAULT_COOKIE];
    const locale = urlLocale ?? (mode === "never" && cookie ? cookie : "en");
    const r = resolvePath(c, rest, urlLocale ?? locale, unprefixed, locale);
    const routing = { defaultLocale: "en", localePrefix: mode };
    const want = finishUrl(routing, r && r.t === 0 ? pathOf(c, r, locale)! : rest, locale);
    expect({
      status: want === request.path ? 200 : 307,
      location: want === request.path ? null : want,
      locale,
    }).toEqual({ status: expected.status, location: expected.location, locale: expected.locale });
  });
});
