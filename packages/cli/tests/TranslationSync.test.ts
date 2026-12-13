import { existsSync, mkdtempSync, promises as fs, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, relative } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranslationSync } from "../src/core/TranslationSync";
import { DEFAULT_FILE_TEMPLATE } from "../src/defaults";
import { ErrorCodes, TypegenError } from "../src/utils/errors";
import { makeTempDir, rejectionOf, removeTempDirs } from "./helpers";

/**
 * A directory listing is unordered — the OS decides. Reversing it makes the
 * order a test can rely on, so the sorted output the dry run prints is a claim
 * about the code and not about the filesystem it happened to run on.
 */
function stubReversedDirectoryListing(): void {
  const readdir = fs.readdir.bind(fs);
  vi.spyOn(fs, "readdir").mockImplementation((async (path: string, options: unknown) =>
    (
      (await readdir(path, options as never)) as unknown[]
    ).reverse()) as unknown as typeof fs.readdir);
}

/** Whether the temp directory's file system folds case (macOS and Windows defaults). */
function caseInsensitiveFs(): boolean {
  const probe = mkdtempSync(join(tmpdir(), "comvi-case-"));
  try {
    writeFileSync(join(probe, "a"), "");
    return existsSync(join(probe, "A"));
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
}

describe("TranslationSync", () => {
  afterEach(removeTempDirs);

  it("counts changed existing keys once as updates and conflicts", () => {
    const sync = new TranslationSync({
      translationsPath: "src/locales",
      fileTemplate: "{languageTag}/{namespace}.json",
      format: "json",
    });

    const diff = sync.compareTranslations(
      {
        en: {
          common: {
            added: "Added locally",
            changed: "Local",
          },
        },
      },
      {
        en: {
          common: {
            changed: "Remote",
            removed: "Remote only",
          },
        },
      },
    );

    expect(diff).toEqual({
      created: 1,
      updated: 1,
      conflicts: 1,
      deleted: 1,
    });
  });

  it("reads locale tags with digits and underscores from template paths", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.mkdir(join(dir, "de-DE-1996"), { recursive: true });
    await fs.writeFile(join(dir, "de-DE-1996", "common.json"), '{"hello":"Hallo"}\n');
    await fs.mkdir(join(dir, "zh_Hans"), { recursive: true });
    await fs.writeFile(join(dir, "zh_Hans", "common.json"), '{"hello":"Ni hao"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "{languageTag}/{namespace}.json",
      format: "json",
    });

    const result = await sync.readTranslations();

    expect([...result.locales].sort()).toEqual(["de-DE-1996", "zh_Hans"]);
    expect(result.translations["de-DE-1996"].common.hello).toBe("Hallo");
    expect(result.translations.zh_Hans.common.hello).toBe("Ni hao");
  });

  it("writes default namespace files at the locale root with the default layout", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.writeTranslations(
      {
        locales: ["en"],
        namespaces: ["common", "admin"],
        translations: {
          en: {
            common: { hello: "Hello" },
            admin: { dashboard: "Dashboard" },
          },
        },
      },
      { defaultNamespace: "common" },
    );

    expect(result.filesWritten).toBe(2);
    await expect(fs.readFile(join(dir, "en.json"), "utf-8")).resolves.toContain('"hello": "Hello"');
    await expect(fs.readFile(join(dir, "admin", "en.json"), "utf-8")).resolves.toContain(
      '"dashboard": "Dashboard"',
    );
  });

  it("reads default namespace files from the locale root with the default layout", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.writeFile(join(dir, "en.json"), '{"hello":"Hello"}\n');
    await fs.mkdir(join(dir, "admin"), { recursive: true });
    await fs.writeFile(join(dir, "admin", "en.json"), '{"dashboard":"Dashboard"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.readTranslations({ defaultNamespace: "common" });

    expect(result.locales).toEqual(["en"]);
    expect([...result.namespaces].sort()).toEqual(["admin", "common"]);
    expect(result.translations).toEqual({
      en: {
        common: { hello: "Hello" },
        admin: { dashboard: "Dashboard" },
      },
    });
  });

  it("reads a template without {namespace} as one default-namespace catalog per locale", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.writeFile(join(dir, "app.en.json"), '{"hello":"Hello"}\n');
    await fs.writeFile(join(dir, "app.de.json"), '{"hello":"Hallo"}\n');
    await fs.writeFile(join(dir, "other.json"), '{"ignored":"x"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "app.{languageTag}.json",
      format: "json",
    });

    const result = await sync.readTranslations({ defaultNamespace: "common" });

    expect([...result.locales].sort()).toEqual(["de", "en"]);
    expect(result.namespaces).toEqual(["common"]);
    expect(result.translations).toEqual({
      en: { common: { hello: "Hello" } },
      de: { common: { hello: "Hallo" } },
    });
  });

  it("{languageTag}.json without defaultNamespace → catalogs land in the default namespace", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.writeFile(join(dir, "en.json"), '{"hello":"Hello"}\n');
    await fs.writeFile(join(dir, "de.json"), '{"hello":"Hallo"}\n');
    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "{languageTag}.json",
      format: "json",
    });

    const result = await sync.readTranslations();

    expect(result.namespaces).toEqual(["default"]);
    expect(result.translations).toEqual({
      en: { default: { hello: "Hello" } },
      de: { default: { hello: "Hallo" } },
    });
  });

  it("{languageTag}/messages.json → catalogs land in the default namespace", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.mkdir(join(dir, "en"), { recursive: true });
    await fs.writeFile(join(dir, "en", "messages.json"), '{"hello":"Hello"}\n');
    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "{languageTag}/messages.json",
      format: "json",
    });

    const result = await sync.readTranslations();

    expect(result.translations).toEqual({ en: { default: { hello: "Hello" } } });
  });

  it("skips files whose locale or namespace segment starts with a dot", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.mkdir(join(dir, "en"), { recursive: true });
    await fs.mkdir(join(dir, ".git"), { recursive: true });
    await fs.writeFile(join(dir, "en", "app.json"), '{"a":"A"}\n');
    await fs.writeFile(join(dir, "en", ".cache.json"), '{"b":"B"}\n');
    await fs.writeFile(join(dir, ".git", "app.json"), '{"c":"C"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "{languageTag}/{namespace}.json",
      format: "json",
    });

    const result = await sync.readTranslations();

    expect(result.locales).toEqual(["en"]);
    expect(result.namespaces).toEqual(["app"]);
  });

  it("rejects duplicate files that map to the same locale and namespace", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.writeFile(join(dir, "en.json"), '{"hello":"Hello"}\n');
    await fs.mkdir(join(dir, "common"), { recursive: true });
    await fs.writeFile(join(dir, "common", "en.json"), '{"hello":"Duplicate"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    await expect(sync.readTranslations({ defaultNamespace: "common" })).rejects.toThrow(
      'Duplicate translation files for locale "en" and namespace "common"',
    );
  });

  it("does not treat regex metacharacters in templates as wildcards", async () => {
    const dir = await makeTempDir("comvi-cli-sync");

    await fs.writeFile(join(dir, "localeXenXcommon.json"), '{"bad":"match"}\n');

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "locale.{languageTag}.{namespace}.json",
      format: "json",
    });

    const result = await sync.readTranslations();

    expect(result.locales).toEqual([]);
    expect(result.translations).toEqual({});
  });

  it("refuses to clear directories outside the current project", async () => {
    const dir = await makeTempDir("comvi-cli-outside");

    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: "{languageTag}/{namespace}.json",
      format: "json",
    });

    await expect(sync.clearDirectory()).rejects.toThrow(
      "Refusing to clear translations directory outside the current project",
    );
  });

  it("empties a translations directory inside the project and leaves it in place", async () => {
    // clearDirectory refuses paths outside process.cwd(), so this one temp dir
    // must live inside the package.
    const dir = await fs.mkdtemp(join(process.cwd(), "tmp-cli-clear-"));
    try {
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(join(dir, "en", "common.json"), "{}\n");

      const sync = new TranslationSync({
        translationsPath: relative(process.cwd(), dir),
        fileTemplate: "{languageTag}/{namespace}.json",
        format: "json",
      });

      await sync.clearDirectory();

      await expect(fs.readdir(dir)).resolves.toEqual([]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("previews the file paths writeTranslations would produce without writing them", async () => {
    const dir = await makeTempDir("comvi-cli-preview");
    const sync = new TranslationSync({
      translationsPath: dir,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const { files } = sync.previewTranslations(
      {
        locales: ["en"],
        namespaces: ["common", "admin"],
        translations: {
          en: {
            common: { hello: "Hello" },
            admin: { dashboard: "Dashboard" },
          },
        },
      },
      { defaultNamespace: "common" },
    );

    expect(files).toEqual([join(dir, "en.json"), join(dir, "admin", "en.json")]);
    await expect(fs.readdir(dir)).resolves.toEqual([]);
  });

  it("reports no changes when local and remote are identical", () => {
    const sync = new TranslationSync({
      translationsPath: "src/locales",
      fileTemplate: "{languageTag}/{namespace}.json",
      format: "json",
    });

    const side = { en: { common: { hello: "Hello" } } };

    expect(sync.compareTranslations(side, side)).toEqual({
      created: 0,
      updated: 0,
      conflicts: 0,
      deleted: 0,
    });
  });

  const makeSync = (translationsPath: string, fileTemplate = "{languageTag}/{namespace}.json") =>
    new TranslationSync({ translationsPath, fileTemplate, format: "json" });

  it("skips locales missing from the translations payload", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const sync = makeSync(dir);

    const result = await sync.writeTranslations({
      locales: ["en", "de"],
      namespaces: ["common"],
      translations: { en: { common: { hello: "Hello" } } },
    });

    expect(result.filesWritten).toBe(1);
    await expect(fs.access(join(dir, "de"))).rejects.toThrow(/ENOENT/);
  });

  it("skips namespaces missing from a locale", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const sync = makeSync(dir);

    const result = await sync.writeTranslations({
      locales: ["en"],
      namespaces: ["common", "extra"],
      translations: { en: { common: { hello: "Hello" } } },
    });

    expect(result.filesWritten).toBe(1);
    await expect(fs.access(join(dir, "en", "extra.json"))).rejects.toThrow(/ENOENT/);
  });

  it("terminates written translation files with a newline", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const sync = makeSync(dir);

    await sync.writeTranslations({
      locales: ["en"],
      namespaces: ["common"],
      translations: { en: { common: { hello: "Hello" } } },
    });

    const content = await fs.readFile(join(dir, "en", "common.json"), "utf-8");
    expect(content.endsWith("\n")).toBe(true);
    expect(JSON.parse(content)).toEqual({ hello: "Hello" });
  });

  it("previews only files whose translations exist", async () => {
    const dir = await makeTempDir("comvi-cli-preview");
    const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

    const { files } = sync.previewTranslations(
      {
        locales: ["en", "de"],
        namespaces: ["common", "extra"],
        translations: { en: { common: { hello: "Hello" } } },
      },
      { defaultNamespace: "common" },
    );

    expect(files).toEqual([join(dir, "en.json")]);
  });

  it("reads only the requested locales", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.mkdir(join(dir, "en"), { recursive: true });
    await fs.writeFile(join(dir, "en", "common.json"), '{"hello":"Hello"}\n');
    await fs.mkdir(join(dir, "de"), { recursive: true });
    await fs.writeFile(join(dir, "de", "common.json"), '{"hello":"Hallo"}\n');
    const sync = makeSync(dir);

    const result = await sync.readTranslations({ locales: ["en"] });

    expect(result.locales).toEqual(["en"]);
    expect(result.translations).toEqual({ en: { common: { hello: "Hello" } } });
  });

  it("reports the offending file for invalid JSON", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const file = join(dir, "en", "common.json");
    await fs.mkdir(join(dir, "en"), { recursive: true });
    await fs.writeFile(file, "{ nope");
    const sync = makeSync(dir);

    const error = await rejectionOf(sync.readTranslations());

    expect(error).toBeInstanceOf(TypegenError);
    expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
    expect((error as TypegenError).message).toContain("Invalid JSON in ");
    expect((error as TypegenError).message).toContain(file);
  });

  it("wraps unreadable translation files with FS_READ_FAILED", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const file = join(dir, "en", "common.json");
    await fs.mkdir(join(dir, "en"), { recursive: true });
    await fs.writeFile(file, '{"hello":"Hello"}\n');
    await fs.chmod(file, 0o000);
    const sync = makeSync(dir);

    try {
      const error = await rejectionOf(sync.readTranslations());

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.FS_READ_FAILED);
      expect((error as TypegenError).message).toContain("Failed to read ");
      expect((error as TypegenError).message).toContain(file);
    } finally {
      await fs.chmod(file, 0o644);
    }
  });

  it("refuses to clear the working directory itself", async () => {
    const dir = await makeTempDir("comvi-cli-guard");
    await fs.writeFile(join(dir, "sentinel.txt"), "keep");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const sync = makeSync(dir);

    await expect(sync.clearDirectory()).rejects.toThrow("Refusing to clear translations directory");

    await expect(fs.readFile(join(dir, "sentinel.txt"), "utf-8")).resolves.toBe("keep");
  });

  it("refuses to clear the parent of the working directory", async () => {
    const dir = await makeTempDir("comvi-cli-guard");
    const child = join(dir, "child");
    await fs.mkdir(child);
    await fs.writeFile(join(dir, "sentinel.txt"), "keep");
    vi.spyOn(process, "cwd").mockReturnValue(child);
    const sync = makeSync(dir);

    await expect(sync.clearDirectory()).rejects.toThrow("Refusing to clear translations directory");

    await expect(fs.readFile(join(dir, "sentinel.txt"), "utf-8")).resolves.toBe("keep");
  });

  it("clears a translations directory that does not exist yet without creating it", async () => {
    const dir = await makeTempDir("comvi-cli-clear");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const sync = makeSync(join(dir, "locales"));

    await sync.clearDirectory();

    await expect(fs.access(join(dir, "locales"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("never removes a file the template does not parse as a translation file", async () => {
    const dir = await makeTempDir("comvi-cli-clear");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "README.md"), "notes\n");
    await fs.writeFile(join(locales, "index.ts"), "export {}\n");
    const sync = makeSync(locales);

    await sync.clearDirectory();

    await expect(fs.readdir(locales)).resolves.toEqual(["README.md", "index.ts"]);
  });

  it("an empty locale list clears nothing", async () => {
    const dir = await makeTempDir("comvi-cli-clear");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    const sync = makeSync(locales);

    await sync.clearDirectory({ locales: [] });

    await expect(fs.readdir(join(locales, "en"))).resolves.toEqual(["common.json"]);
  });

  it("clears only the listed namespaces and removes the directories they leave empty", async () => {
    const dir = await makeTempDir("comvi-cli-clear-scope");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.mkdir(join(locales, "de"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "en", "admin.json"), "{}\n");
    await fs.writeFile(join(locales, "de", "common.json"), "{}\n");
    const sync = makeSync(locales);

    await sync.clearDirectory({ namespaces: ["common"] });

    await expect(fs.readdir(join(locales, "en"))).resolves.toEqual(["admin.json"]);
    await expect(fs.readdir(locales)).resolves.toEqual(["en"]);
  });

  it("clears only the listed locales", async () => {
    const dir = await makeTempDir("comvi-cli-clear-scope");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.mkdir(join(locales, "de"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "de", "common.json"), "{}\n");
    const sync = makeSync(locales);

    await sync.clearDirectory({ locales: ["en"] });

    await expect(fs.readdir(locales)).resolves.toEqual(["de"]);
  });

  it("leaves a file the file template does not describe alone during a scoped clear", async () => {
    const dir = await makeTempDir("comvi-cli-clear-scope");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "README.md"), "notes\n");
    const sync = makeSync(locales);

    await sync.clearDirectory({ namespaces: ["common"] });

    await expect(fs.readdir(locales)).resolves.toEqual(["README.md"]);
  });

  it("refuses a scoped clear outside the working directory", async () => {
    const dir = await makeTempDir("comvi-cli-guard");
    const child = join(dir, "child");
    await fs.mkdir(child);
    await fs.writeFile(join(dir, "sentinel.txt"), "keep");
    vi.spyOn(process, "cwd").mockReturnValue(child);
    const sync = makeSync(dir);

    await expect(sync.clearDirectory({ namespaces: ["common"] })).rejects.toThrow(
      "Refusing to clear translations directory",
    );

    await expect(fs.readFile(join(dir, "sentinel.txt"), "utf-8")).resolves.toBe("keep");
  });

  it("previews only the translation files an unscoped clear would remove", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "README.md"), "notes\n");
    const sync = makeSync(locales);

    await expect(sync.previewClear()).resolves.toEqual([join(locales, "en", "common.json")]);
  });

  it("previews only the scoped files a filtered clear would remove", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "en", "admin.json"), "{}\n");
    const sync = makeSync(locales);

    await expect(sync.previewClear({ namespaces: ["common"] })).resolves.toEqual([
      join(locales, "en", "common.json"),
    ]);
  });

  it("scopes a clear over a translations directory that does not exist yet", async () => {
    const dir = await makeTempDir("comvi-cli-clear-scope");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const sync = makeSync(join(dir, "locales"));

    await expect(sync.clearDirectory({ namespaces: ["common"] })).resolves.toBeUndefined();
  });

  it("removes every directory a scoped clear empties, and keeps the translations directory", async () => {
    const dir = await makeTempDir("comvi-cli-clear-nested");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "deep", "en"), { recursive: true });
    await fs.writeFile(join(locales, "deep", "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "deep", "en", "admin.json"), "{}\n");
    const sync = makeSync(locales, "deep/{languageTag}/{namespace}.json");

    await sync.clearDirectory({ namespaces: ["common", "admin"] });

    await expect(fs.readdir(locales)).resolves.toEqual([]);
  });

  it("keeps a directory a scoped clear did not empty", async () => {
    const dir = await makeTempDir("comvi-cli-clear-nested");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "deep", "en"), { recursive: true });
    await fs.writeFile(join(locales, "deep", "en", "common.json"), "{}\n");
    await fs.writeFile(join(locales, "deep", "en", "admin.json"), "{}\n");
    const sync = makeSync(locales, "deep/{languageTag}/{namespace}.json");

    await sync.clearDirectory({ namespaces: ["common"] });

    await expect(fs.readdir(join(locales, "deep", "en"))).resolves.toEqual(["admin.json"]);
  });

  it("refuses to preview a clear outside the working directory", async () => {
    const dir = await makeTempDir("comvi-cli-guard");
    const child = join(dir, "child");
    await fs.mkdir(child);
    vi.spyOn(process, "cwd").mockReturnValue(child);
    const sync = makeSync(dir);

    await expect(sync.previewClear()).rejects.toThrow("Refusing to clear translations directory");
  });

  it("wraps a directory it cannot read while previewing with FS_WRITE_FAILED", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    const locked = join(locales, "locked");
    await fs.mkdir(locked, { recursive: true });
    const sync = makeSync(locales);
    await fs.chmod(locked, 0o000);

    try {
      const error = await rejectionOf(sync.previewClear());

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.FS_WRITE_FAILED);
      expect((error as TypegenError).message).toContain("Failed to list directory");
    } finally {
      await fs.chmod(locked, 0o755);
    }
  });

  it("sorts the unscoped preview even when the directory lists its entries out of order", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "a.json"), "{}\n");
    await fs.writeFile(join(locales, "en", "b.json"), "{}\n");
    stubReversedDirectoryListing();
    const sync = makeSync(locales);

    await expect(sync.previewClear()).resolves.toEqual([
      join(locales, "en", "a.json"),
      join(locales, "en", "b.json"),
    ]);
  });

  it("sorts the scoped preview even when the directory lists its entries out of order", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "a.json"), "{}\n");
    await fs.writeFile(join(locales, "en", "b.json"), "{}\n");
    stubReversedDirectoryListing();
    const sync = makeSync(locales);

    await expect(sync.previewClear({ namespaces: ["a", "b"] })).resolves.toEqual([
      join(locales, "en", "a.json"),
      join(locales, "en", "b.json"),
    ]);
  });

  it("previews an empty list for a translations directory that does not exist yet", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const sync = makeSync(join(dir, "locales"));

    await expect(sync.previewClear()).resolves.toEqual([]);
  });

  it("previews nothing and leaves the files in place", async () => {
    const dir = await makeTempDir("comvi-cli-clear-preview");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const locales = join(dir, "locales");
    await fs.mkdir(join(locales, "en"), { recursive: true });
    await fs.writeFile(join(locales, "en", "common.json"), "{}\n");
    const sync = makeSync(locales);

    await sync.previewClear({ namespaces: ["common"] });

    await expect(fs.readFile(join(locales, "en", "common.json"), "utf-8")).resolves.toBe("{}\n");
  });

  it("wraps filesystem failures while clearing with FS_WRITE_FAILED", async () => {
    const dir = await makeTempDir("comvi-cli-clear");
    const target = join(dir, "locales");
    const locked = join(target, "en");
    await fs.mkdir(locked, { recursive: true });
    await fs.writeFile(join(locked, "common.json"), "{}\n");
    vi.spyOn(process, "cwd").mockReturnValue(dir);
    const sync = makeSync(target);
    await fs.chmod(locked, 0o555);

    try {
      const error = await rejectionOf(sync.clearDirectory());

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.FS_WRITE_FAILED);
      expect((error as TypegenError).message).toContain("Failed to clear directory");
    } finally {
      await fs.chmod(locked, 0o755);
    }
  });

  it("parses Windows-style file templates on POSIX", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const sync = makeSync(dir, "{namespace}\\{languageTag}.json");

    await sync.writeTranslations({
      locales: ["en"],
      namespaces: ["common"],
      translations: { en: { common: { hello: "Hallo" } } },
    });
    const result = await sync.readTranslations();

    expect(result.locales).toEqual(["en"]);
    expect(result.namespaces).toEqual(["common"]);
    expect(result.translations.en.common.hello).toBe("Hallo");
    // The real tree, not one file named `common\en.json` (A3).
    expect(await fs.readdir(dir)).toEqual(["common"]);
    expect(await fs.readFile(join(dir, "common", "en.json"), "utf-8")).toContain("Hallo");
  });

  describe("one file per (namespace, locale): a writer never makes the duplicate readers refuse (A2)", () => {
    const DEFAULT_EN = {
      locales: ["en"],
      namespaces: ["default"],
      translations: { en: { default: { title: "Title" } } },
    };

    it("writes into default/en.json when that file alone holds the catalog (QA: pull failed naming an en.json that did not exist)", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "default"));
      await fs.writeFile(join(dir, "default", "en.json"), '{"old":"Old"}\n');
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await sync.assertWritable(DEFAULT_EN);
      expect((await sync.diffPull(DEFAULT_EN)).map(({ filePath }) => filePath)).toEqual([
        join(dir, "default", "en.json"),
      ]);
      await sync.writeTranslations(DEFAULT_EN);

      expect((await fs.readdir(dir)).sort()).toEqual(["default"]);
      expect(JSON.parse(await fs.readFile(join(dir, "default", "en.json"), "utf-8"))).toEqual({
        title: "Title",
      });
      expect((await sync.readTranslations()).translations).toEqual({
        en: { default: { title: "Title" } },
      });
    });

    it("updates default/<locale>.json in place, and puts a locale it lacks at the root, as 0.8.0 did", async () => {
      const response = {
        locales: ["en", "de"],
        namespaces: ["default"],
        translations: { en: { default: { title: "Title" } }, de: { default: { title: "Titel" } } },
      };
      const nested = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(nested, "default"));
      await fs.writeFile(join(nested, "default", "en.json"), "{}\n");
      await makeSync(nested, DEFAULT_FILE_TEMPLATE).writeTranslations(response);
      expect(await fs.readdir(join(nested, "default"))).toEqual(["en.json"]);
      expect(JSON.parse(await fs.readFile(join(nested, "default", "en.json"), "utf-8"))).toEqual({
        title: "Title",
      });
      expect((await fs.readdir(nested)).sort()).toEqual(["de.json", "default"]);

      // A mixed tree: each existing file keeps its place, a new locale goes to the root.
      const mixed = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(mixed, "default"));
      await fs.writeFile(join(mixed, "en.json"), "{}\n");
      await fs.writeFile(join(mixed, "default", "de.json"), "{}\n");
      await makeSync(mixed, DEFAULT_FILE_TEMPLATE).writeTranslations({
        locales: ["en", "de", "fr"],
        namespaces: ["default"],
        translations: {
          en: { default: { title: "Title" } },
          de: { default: { title: "Titel" } },
          fr: { default: { title: "Titre" } },
        },
      });
      expect((await fs.readdir(mixed)).sort()).toEqual(["default", "en.json", "fr.json"]);
      expect(await fs.readdir(join(mixed, "default"))).toEqual(["de.json"]);

      const flat = await makeTempDir("comvi-cli-dup");
      await fs.writeFile(join(flat, "en.json"), "{}\n");
      await makeSync(flat, DEFAULT_FILE_TEMPLATE).writeTranslations(response);
      expect((await fs.readdir(flat)).sort()).toEqual(["de.json", "en.json"]);
    });

    // Codex review (A): on a case-insensitive file system `default/en.json` also finds `Default/en.json`.
    it("never takes Default/<locale>.json, another namespace's file, for default/<locale>.json", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "Default"));
      await fs.writeFile(join(dir, "Default", "en.json"), '{"other":"Other"}\n');
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await sync.writeTranslations(DEFAULT_EN);

      expect(await fs.readFile(join(dir, "Default", "en.json"), "utf-8")).toBe(
        '{"other":"Other"}\n',
      );
      expect(JSON.parse(await fs.readFile(join(dir, "en.json"), "utf-8"))).toEqual({
        title: "Title",
      });
    });

    it.skipIf(!caseInsensitiveFs())(
      "refuses a path another namespace's file holds under another case, on a case-insensitive file system",
      async () => {
        const dir = await makeTempDir("comvi-cli-dup");
        await fs.mkdir(join(dir, "Admin"));
        await fs.writeFile(join(dir, "Admin", "en.json"), '{"other":"Other"}\n');
        const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

        await expect(
          sync.writeTranslations({
            locales: ["en"],
            namespaces: ["admin"],
            translations: { en: { admin: { a: "A" } } },
          }),
        ).rejects.toThrow(`${join(dir, "Admin", "en.json")} holds namespace "Admin", locale "en"`);
        expect(await fs.readFile(join(dir, "Admin", "en.json"), "utf-8")).toBe(
          '{"other":"Other"}\n',
        );
      },
    );

    // Codex review 2 (M1): where case matters, Admin/en.json and admin/en.json are two files.
    it.skipIf(caseInsensitiveFs())(
      "writes Admin/en.json beside admin/en.json on a case-sensitive file system",
      async () => {
        const dir = await makeTempDir("comvi-cli-dup");
        await fs.mkdir(join(dir, "Admin"));
        await fs.mkdir(join(dir, "admin"));
        await fs.writeFile(join(dir, "Admin", "en.json"), "{}\n");
        await fs.writeFile(join(dir, "admin", "en.json"), '{"other":"Other"}\n');
        const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

        // Both orders: the folded map must keep every owner, not the last one listed.
        for (const namespace of ["Admin", "admin"]) {
          await sync.assertWritable({
            locales: ["en"],
            namespaces: [namespace],
            translations: { en: { [namespace]: { a: "A" } } },
          });
        }
        await sync.writeTranslations({
          locales: ["en"],
          namespaces: ["Admin"],
          translations: { en: { Admin: { a: "A" } } },
        });

        expect(JSON.parse(await fs.readFile(join(dir, "Admin", "en.json"), "utf-8"))).toEqual({
          a: "A",
        });
        expect(await fs.readFile(join(dir, "admin", "en.json"), "utf-8")).toBe(
          '{"other":"Other"}\n',
        );
      },
    );

    // Codex review 3 (2): one file under two names where case matters is no case-insensitive
    // file system: a hard link Admin/en.json → admin/en.json is written through, as in 0.8.0.
    it.skipIf(caseInsensitiveFs())(
      "writes admin/en.json hard-linked as Admin/en.json on a case-sensitive file system",
      async () => {
        const dir = await makeTempDir("comvi-cli-dup");
        await fs.mkdir(join(dir, "Admin"));
        await fs.mkdir(join(dir, "admin"));
        await fs.writeFile(join(dir, "admin", "en.json"), "{}\n");
        await fs.link(join(dir, "admin", "en.json"), join(dir, "Admin", "en.json"));
        const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

        await sync.writeTranslations({
          locales: ["en"],
          namespaces: ["admin"],
          translations: { en: { admin: { a: "A" } } },
        });

        expect(JSON.parse(await fs.readFile(join(dir, "admin", "en.json"), "utf-8"))).toEqual({
          a: "A",
        });
      },
    );

    // Codex review 2 (H1): a symlinked default/ may lead into another namespace's directory.
    it("writes the root file, not through a default/ symlink into another namespace", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "common"));
      await fs.writeFile(join(dir, "common", "en.json"), '{"common":"Common"}\n');
      await fs.symlink("common", join(dir, "default"));
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await sync.writeTranslations(DEFAULT_EN);

      expect(await fs.readFile(join(dir, "common", "en.json"), "utf-8")).toBe(
        '{"common":"Common"}\n',
      );
      expect(JSON.parse(await fs.readFile(join(dir, "en.json"), "utf-8"))).toEqual({
        title: "Title",
      });
    });

    it("writes the root file, not through a default/<locale>.json symlink", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "common"));
      await fs.mkdir(join(dir, "default"));
      await fs.writeFile(join(dir, "common", "en.json"), '{"common":"Common"}\n');
      await fs.symlink(join("..", "common", "en.json"), join(dir, "default", "en.json"));
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await sync.writeTranslations(DEFAULT_EN).catch(() => undefined);

      expect(await fs.readFile(join(dir, "common", "en.json"), "utf-8")).toBe(
        '{"common":"Common"}\n',
      );
    });

    // Codex review 2 (M3): the nested file is found in any spelling of its locale.
    it("updates default/pt_br.json for pt-BR, and refuses two spellings of one locale", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "default"));
      await fs.writeFile(join(dir, "default", "pt_br.json"), "{}\n");
      const ptBr = {
        locales: ["pt-BR"],
        namespaces: ["default"],
        translations: { "pt-BR": { default: { title: "Título" } } },
      };

      await makeSync(dir, DEFAULT_FILE_TEMPLATE).writeTranslations(ptBr);

      expect(await fs.readdir(dir)).toEqual(["default"]);
      expect(JSON.parse(await fs.readFile(join(dir, "default", "pt_br.json"), "utf-8"))).toEqual({
        title: "Título",
      });

      await fs.writeFile(join(dir, "default", "pt-br.json"), "{}\n");
      await expect(makeSync(dir, DEFAULT_FILE_TEMPLATE).writeTranslations(ptBr)).rejects.toThrow(
        'hold locale "pt-BR" of namespace "default"',
      );
      expect(await fs.readdir(dir)).toEqual(["default"]);
    });

    it("refuses when both files already exist, and the catalog path of either", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.mkdir(join(dir, "default"));
      await fs.writeFile(join(dir, "default", "fr.json"), "{}\n");
      await fs.writeFile(join(dir, "fr.json"), "{}\n");
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await expect(
        sync.assertWritable({
          locales: ["fr"],
          namespaces: ["default"],
          translations: { fr: { default: { a: "A" } } },
        }),
      ).rejects.toThrow('Two files hold namespace "default", locale "fr"');
    });

    it("still replaces a malformed file it alone owns", async () => {
      const dir = await makeTempDir("comvi-cli-dup");
      await fs.writeFile(join(dir, "en.json"), "{ broken");
      const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

      await sync.writeTranslations(DEFAULT_EN);

      expect(JSON.parse(await fs.readFile(join(dir, "en.json"), "utf-8"))).toEqual({
        title: "Title",
      });
    });
  });

  it("{namespace}/{languageTag}.{extension} is the default layout: <locale>.json is `default` (A3)", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.mkdir(join(dir, "shop"), { recursive: true });
    await fs.writeFile(join(dir, "en.json"), '{"title":"Title"}\n');
    await fs.writeFile(join(dir, "shop", "en.json"), '{"cart":"Cart"}\n');
    const sync = makeSync(dir, "{namespace}/{languageTag}.{extension}");

    expect((await sync.readTranslations()).translations).toEqual({
      en: { default: { title: "Title" }, shop: { cart: "Cart" } },
    });
    await sync.writeTranslations({
      locales: ["de"],
      namespaces: ["default"],
      translations: { de: { default: { title: "Titel" } } },
    });
    expect(await fs.readFile(join(dir, "de.json"), "utf-8")).toContain("Titel");
  });

  it("honors the {extension} placeholder and ignores other extensions", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.mkdir(join(dir, "common"), { recursive: true });
    await fs.writeFile(join(dir, "common", "en.json"), '{"hello":"Hello"}\n');
    await fs.writeFile(join(dir, "common", "en.yaml"), '{"stray":"x"}\n');
    const sync = makeSync(dir, "{namespace}/{languageTag}.{extension}");

    const result = await sync.readTranslations();

    expect(result.locales).toEqual(["en"]);
    expect(result.translations).toEqual({ en: { common: { hello: "Hello" } } });
  });

  it("skips files when the template has no locale placeholder", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.writeFile(join(dir, "static.json"), '{"a":"b"}\n');
    const sync = makeSync(dir, "static.json");

    const result = await sync.readTranslations();

    expect(result.locales).toEqual([]);
    expect(result.translations).toEqual({});
  });

  it("reports a translations path that is a file as invalid input, for readers and writers (QA: raw ENOTDIR, exit 1)", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    const filePath = join(dir, "not-a-directory");
    await fs.writeFile(filePath, "plain file\n");

    for (const sync of [makeSync(filePath), makeSync(join(filePath, "sub"))]) {
      for (const attempt of [
        () => sync.readTranslations(),
        () =>
          sync.writeTranslations({
            locales: ["en"],
            namespaces: ["default"],
            translations: { en: { default: { a: "A" } } },
          }),
      ]) {
        const error = await rejectionOf(attempt());
        expect(error).toMatchObject({ code: ErrorCodes.INVALID_INPUT });
        expect((error as Error).message).toMatch(
          / is not a directory: point translationsPath \(or --path\)/,
        );
      }
    }
  });

  it("ignores directory entries that are neither files nor directories", async () => {
    const dir = await makeTempDir("comvi-cli-sync");
    await fs.writeFile(join(dir, "en.json"), '{"hello":"Hello"}\n');
    await fs.symlink(join(dir, "en.json"), join(dir, "de.json"));
    const sync = makeSync(dir, DEFAULT_FILE_TEMPLATE);

    const result = await sync.readTranslations();

    expect(result.locales).toEqual(["en"]);
  });

  it.skipIf(process.getuid?.() === 0)(
    "wraps directory-creation failures with FS_MKDIR_FAILED",
    async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const blocker = join(dir, "read-only");
      await fs.mkdir(blocker, { mode: 0o500 });
      const sync = makeSync(join(blocker, "locales"));

      const error = await rejectionOf(
        sync.writeTranslations({
          locales: ["en"],
          namespaces: ["common"],
          translations: { en: { common: { hello: "Hello" } } },
        }),
      );

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.FS_MKDIR_FAILED);
      expect((error as TypegenError).message).toContain("Failed to create directory");
    },
  );
  /**
   * `push` forwards whatever `readTranslations` returns straight to the API,
   * and the API stringifies every value it is handed. A nested catalog used to
   * arrive there as objects and upload as the literal "[object Object]", so
   * the flattening has to happen here, before anything leaves the CLI.
   */
  describe("readTranslations flattens nested catalogs", () => {
    it("flattens nested objects to dotted keys", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(
        join(dir, "en", "common.json"),
        JSON.stringify({ nav: { home: "Home", user: { profile: "Profile" } } }),
      );
      const sync = makeSync(dir);

      const result = await sync.readTranslations();

      expect(result.translations).toEqual({
        en: {
          common: {
            "nav.home": "Home",
            "nav.user.profile": "Profile",
          },
        },
      });
    });

    it("keeps already-flat files unchanged", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(
        join(dir, "en", "common.json"),
        JSON.stringify({ "nav.home": "Home", hello: "Hello" }),
      );
      const sync = makeSync(dir);

      const result = await sync.readTranslations();

      expect(result.translations).toEqual({
        en: { common: { "nav.home": "Home", hello: "Hello" } },
      });
    });

    it("flattens a file that mixes flat and nested keys", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(
        join(dir, "en", "common.json"),
        JSON.stringify({ hello: "Hello", nav: { home: "Home" } }),
      );
      const sync = makeSync(dir);

      const result = await sync.readTranslations();

      expect(result.translations).toEqual({
        en: { common: { hello: "Hello", "nav.home": "Home" } },
      });
    });

    it("keeps a key literally named __proto__ as data", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(join(dir, "en", "common.json"), '{"__proto__":"proto","ok":"yes"}');
      const sync = makeSync(dir);

      const result = await sync.readTranslations();

      expect(Object.entries(result.translations.en.common)).toEqual([
        ["__proto__", "proto"],
        ["ok", "yes"],
      ]);
    });

    it("rejects a key defined both flat and through nesting", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const file = join(dir, "en", "common.json");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ "a.b": "flat", a: { b: "nested" } }));
      const sync = makeSync(dir);

      const error = await rejectionOf(sync.readTranslations());

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
      expect((error as TypegenError).message).toContain(file);
      expect((error as TypegenError).message).toContain('"a.b"');
    });

    it("rejects a non-string leaf, naming the file and the dotted key", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const file = join(dir, "en", "common.json");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ nav: { items: 3 } }));
      const sync = makeSync(dir);

      const error = await rejectionOf(sync.readTranslations());

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
      expect((error as TypegenError).message).toContain(file);
      expect((error as TypegenError).message).toContain('key "nav.items"');
      expect((error as TypegenError).message).toContain("a number");
    });

    it("rejects an array leaf rather than stringifying it", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const file = join(dir, "en", "common.json");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ list: ["a", "b"] }));
      const sync = makeSync(dir);

      const error = await rejectionOf(sync.readTranslations());

      expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
      expect((error as TypegenError).message).toContain('key "list"');
      expect((error as TypegenError).message).toContain("an array");
    });

    it('rejects a null leaf rather than uploading the string "null"', async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const file = join(dir, "en", "common.json");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(file, JSON.stringify({ missing: null }));
      const sync = makeSync(dir);

      const error = await rejectionOf(sync.readTranslations());

      expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
      expect((error as TypegenError).message).toContain('key "missing"');
      expect((error as TypegenError).message).toContain("null");
    });

    it("rejects a file whose top level is not an object", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      const file = join(dir, "en", "common.json");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(file, JSON.stringify(["Hello"]));
      const sync = makeSync(dir);

      const error = await rejectionOf(sync.readTranslations());

      expect((error as TypegenError).code).toBe(ErrorCodes.CONFIG_INVALID);
      expect((error as TypegenError).message).toContain("expected a JSON object of translations");
      expect((error as TypegenError).message).toContain(file);
    });

    it("hands the dry-run diff flattened keys", async () => {
      const dir = await makeTempDir("comvi-cli-sync");
      await fs.mkdir(join(dir, "en"), { recursive: true });
      await fs.writeFile(
        join(dir, "en", "common.json"),
        JSON.stringify({ nav: { home: "Home", away: "Away" } }),
      );
      const sync = makeSync(dir);

      const local = await sync.readTranslations();
      const diff = sync.compareTranslations(local.translations, {
        en: { common: { "nav.home": "Accueil" } },
      });

      expect(diff).toEqual({ created: 1, updated: 1, conflicts: 1, deleted: 0 });
    });
  });
});
