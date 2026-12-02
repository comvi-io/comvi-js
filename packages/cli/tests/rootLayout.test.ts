/**
 * `strandedRootFiles` (release review R3, mutants t01, t03, t05): only a ROOT `<locale>.json`
 * under the DEFAULT file layout, of a locale in scope, is a 0.7 root file.
 */
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { strandedRootFiles } from "../src/core/rootLayout";
import { DEFAULT_FILE_TEMPLATE } from "../src/defaults";

const ROOT = resolve("/app/src/locales");
const file = (locale: string, rel: string) => ({
  namespace: "default",
  locale,
  filePath: join(ROOT, rel),
});
const sync = (files: ReturnType<typeof file>[]) =>
  ({ listCatalogFiles: async () => files }) as never;
const api = () => ({
  fetchNamespaces: vi.fn(async () => [{ namespace: "common", isDefault: true }] as never),
});
const options = { translationsPath: ROOT, fileTemplate: DEFAULT_FILE_TEMPLATE };

describe("strandedRootFiles", () => {
  it("control: a root en.json under the default layout, the project without `default`", async () => {
    const found = await strandedRootFiles(sync([file("en", "en.json")]), api(), options);
    expect(found?.files).toEqual([{ locale: "en", file: "en.json" }]);
    expect(found?.flagged).toBe("common");
  });

  it("a custom fileTemplate: no refusal, and the platform is not asked (t01)", async () => {
    const a = api();
    const found = await strandedRootFiles(sync([file("en", "en.json")]), a, {
      ...options,
      fileTemplate: "{languageTag}/{namespace}.json",
    });
    expect(found).toBeUndefined();
    expect(a.fetchNamespaces).not.toHaveBeenCalled();
  });

  it("a `default` catalog in a subfolder is not a root file (t03)", async () => {
    const a = api();
    expect(
      await strandedRootFiles(sync([file("en", "default/en.json")]), a, options),
    ).toBeUndefined();
    expect(a.fetchNamespaces).not.toHaveBeenCalled();
  });

  it("a root file of a locale not asked for is out of scope (t05)", async () => {
    const a = api();
    expect(
      await strandedRootFiles(sync([file("en", "en.json")]), a, { ...options, locales: ["de"] }),
    ).toBeUndefined();
    expect(a.fetchNamespaces).not.toHaveBeenCalled();
  });
});
