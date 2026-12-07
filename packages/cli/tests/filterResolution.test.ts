import { describe, it, expect } from "vitest";
import { parseListFlag, resolveFilter, assertAllReturned } from "../src/utils/filterResolution";
import { TypegenError, ErrorCodes } from "../src/utils/errors";
import { thrownBy } from "./helpers";

describe("parseListFlag", () => {
  it.each([undefined, null, 42, true])("returns undefined for non-string input %s", (input) => {
    expect(parseListFlag(input)).toBeUndefined();
  });

  it("splits on comma and trims", () => {
    expect(parseListFlag("forest, share_experience , partner_modal")).toEqual([
      "forest",
      "share_experience",
      "partner_modal",
    ]);
  });

  // `--locale "$LOCALES"` with an unset CI variable must not mean "every locale":
  // with --empty-dir that clears and rewrites the whole catalog.
  it.each(["", "   ", ", ,, "])("refuses a flag given with no value, %o", (input) => {
    const error = thrownBy(() => parseListFlag(input, "--locale"));
    expect(error.code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(error.message).toContain("--locale");
  });

  it("filters out blank items between real ones", () => {
    expect(parseListFlag("a,,b, ")).toEqual(["a", "b"]);
  });
});

describe("resolveFilter", () => {
  it("CLI value wins over config", () => {
    expect(resolveFilter(["a"], ["b", "c"])).toEqual({ value: ["a"], source: "cli" });
  });

  it("falls back to config when CLI is undefined", () => {
    expect(resolveFilter(undefined, ["b", "c"])).toEqual({
      value: ["b", "c"],
      source: "config",
    });
  });

  it("returns 'all' when neither CLI nor config is set", () => {
    expect(resolveFilter(undefined, undefined)).toEqual({ value: undefined, source: "all" });
  });

  it("CLI override does NOT merge with config", () => {
    // Important contract: CLI replaces, not adds. A user typing
    // `comvi pull --ns forest` after the config was set to ["a","b"]
    // must end up requesting only ["forest"].
    expect(resolveFilter(["forest"], ["a", "b"]).value).toEqual(["forest"]);
  });

  it("CLI value wins even when config is undefined", () => {
    expect(resolveFilter(["a"], undefined)).toEqual({ value: ["a"], source: "cli" });
  });
});

describe("assertAllReturned", () => {
  it("is a no-op when nothing was requested (whole-project pull)", async () => {
    await expect(assertAllReturned("namespaces", undefined, ["a", "b"])).resolves.toBeUndefined();
    await expect(assertAllReturned("namespaces", [], ["a", "b"])).resolves.toBeUndefined();
  });

  it("passes when every requested item came back", async () => {
    await expect(
      assertAllReturned("namespaces", ["forest", "share"], ["forest", "share", "extra"]),
    ).resolves.toBeUndefined();
  });

  it("throws VALIDATION_FAILED listing missing items", async () => {
    const error = await assertAllReturned(
      "namespaces",
      ["forest", "typo_ns"],
      ["forest", "share"],
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(TypegenError);
    expect((error as TypegenError).message).toMatch(/Unknown namespaces: typo_ns/);
    expect((error as TypegenError).message).toMatch(/Available in project: forest, share/);
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it("does the same diff for locales", async () => {
    const error = await assertAllReturned("locales", ["en", "uk", "xx"], ["en", "uk"]).catch(
      (e: unknown) => e,
    );

    expect((error as TypegenError).message).toMatch(/Unknown locales: xx/);
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it("renders '(none)' when project returned an empty list", async () => {
    await expect(assertAllReturned("namespaces", ["forest"], [])).rejects.toThrow(
      /Available in project: \(none\)/,
    );
  });

  it("includes every missing item, not just the first", async () => {
    await expect(assertAllReturned("namespaces", ["a", "b", "c"], [])).rejects.toThrow(
      /Unknown namespaces: a, b, c/,
    );
  });

  it("keeps the typo error, with the returned list, when `available` fails", async () => {
    const available = async (): Promise<string[]> => {
      throw new TypegenError("Access denied to project namespaces", ErrorCodes.API_AUTH_FAILED);
    };
    const error = await assertAllReturned("namespaces", ["nope"], ["default"], available).catch(
      (e: unknown) => e,
    );

    expect((error as TypegenError).message).toBe(
      "Unknown namespaces: nope. Available in project: default.",
    );
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it("lists `available` on a miss, and asks for it only then", async () => {
    let asked = 0;
    const available = async () => (asked++, ["forest", "share"]);
    await assertAllReturned("namespaces", ["forest"], ["forest"], available);
    expect(asked).toBe(0);
    await expect(assertAllReturned("namespaces", ["nope"], [], available)).rejects.toThrow(
      /Available in project: forest, share\./,
    );
  });
});
