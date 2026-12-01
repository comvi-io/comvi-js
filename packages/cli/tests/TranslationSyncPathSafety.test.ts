import { promises as fs } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it } from "vitest";
import { TranslationSync } from "../src/core/TranslationSync";
import { DEFAULT_FILE_TEMPLATE } from "../src/defaults";
import { ErrorCodes, TypegenError } from "../src/utils/errors";
import { makeTempDir, rejectionOf, removeTempDirs, thrownBy } from "./helpers";

/**
 * Locales and namespaces are interpolated into a file path, and they arrive
 * from the API response — not from the project. A response that names a locale
 * `../../outside` must not be able to place a file outside the configured
 * translations directory, on the preview path or on the write path.
 */

const CATALOG = { hello: "Hello" };

function responseFor(locale: string, namespace: string) {
  return {
    locales: [locale],
    namespaces: [namespace],
    translations: { [locale]: { [namespace]: CATALOG } },
  };
}

/** Every file below `dir`, relative to it, sorted. */
async function listFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .sort();
}

describe("TranslationSync path containment", () => {
  afterEach(removeTempDirs);

  const traversals: Array<[label: string, identifier: string]> = [
    ["parent traversal", "../../outside"],
    ["single parent segment", ".."],
    ["absolute path", "/etc/comvi-escape"],
    ["backslash traversal", "..\\..\\outside"],
    ["nested separator", "nested/deep"],
    ["leading dot", ".hidden"],
    ["prototype key", "__proto__"],
    ["empty string", ""],
    ["NUL byte", "en\u0000.json"],
    ["control character", "en\u0001"],
    ["newline", "en\n"],
  ];

  describe.each(traversals)("rejects a %s as the locale", (_label, identifier) => {
    it("on the preview path", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = thrownBy(() => sync.previewTranslations(responseFor(identifier, "default")));

      expect(error).toBeInstanceOf(TypegenError);
      expect(error.code).toBe(ErrorCodes.VALIDATION_FAILED);
      // Quoted, so an empty or whitespace-only identifier is still visible.
      expect(error.message).toContain(JSON.stringify(identifier));
      expect(error.message).toContain("locale from API response");
    });

    it("on the write path, without creating a file", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = await rejectionOf(sync.writeTranslations(responseFor(identifier, "default")));

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect(await listFiles(root)).toEqual([]);
    });
  });

  describe.each(traversals)("rejects a %s as the namespace", (_label, identifier) => {
    it("on the write path, without creating a file", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = await rejectionOf(sync.writeTranslations(responseFor("en", identifier)));

      expect(error).toBeInstanceOf(TypegenError);
      expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect((error as TypegenError).message).toContain("namespace from API response");
      expect(await listFiles(root)).toEqual([]);
    });
  });

  /**
   * The platform validates a namespace as 1–255 characters and a locale code
   * as 1–50, with no character class at all, so a name with a space, an `@` or
   * non-ASCII text is legal to create in the product. `pull` has to write it:
   * containment is enforced by `path.relative` and the real-path checks, not by
   * the shape of the name.
   */
  const usable: Array<[label: string, identifier: string]> = [
    ["a space", "web app"],
    ["an @ prefix", "@scope"],
    ["Cyrillic text", "переклади"],
    ["a CJK name", "翻訳"],
    ["an underscore separator", "pt_BR"],
    ["a script and region subtag", "zh-Hant-TW"],
    ["a trailing dot", "app."],
    ["inner dots", "a..b"],
  ];

  /**
   * The platform's own limits: 255 characters for a namespace, 50 for a locale
   * code. A namespace is a directory name; a locale becomes the file name, and
   * `atomicWriteFile` appends a pid-and-uuid suffix to it, so 255 there would
   * exceed the 255-byte limit every common filesystem has.
   */
  const longest: Array<[label: string, namespace: string, locale: string]> = [
    ["a 255-character namespace", "n".repeat(255), "en"],
    ["a 50-character locale", "common", "l".repeat(50)],
  ];

  it.each(longest)("writes %s", async (_label, namespace, locale) => {
    const root = await makeTempDir("comvi-cli-containment");
    const translationsPath = join(root, "locales");
    const sync = new TranslationSync({
      translationsPath,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.writeTranslations(responseFor(locale, namespace));

    expect(result.filesWritten).toBe(1);
    expect(await listFiles(translationsPath)).toEqual([`${namespace}/${locale}.json`]);
  });

  it.each(usable)("writes a namespace containing %s", async (_label, identifier) => {
    const root = await makeTempDir("comvi-cli-containment");
    const translationsPath = join(root, "locales");
    const sync = new TranslationSync({
      translationsPath,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.writeTranslations(responseFor("en", identifier));

    expect(result.filesWritten).toBe(1);
    expect(await listFiles(translationsPath)).toEqual([`${identifier}/en.json`]);
  });

  it.each(usable)("writes a locale containing %s", async (_label, identifier) => {
    const root = await makeTempDir("comvi-cli-containment");
    const translationsPath = join(root, "locales");
    const sync = new TranslationSync({
      translationsPath,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.writeTranslations(responseFor(identifier, "default"));

    expect(result.filesWritten).toBe(1);
    expect(await listFiles(translationsPath)).toEqual([`${identifier}.json`]);
  });

  /**
   * What `pull` writes, the next `push` has to read back. The read side used to
   * match only `[A-Za-z0-9_-]+`, so `web app/en.json` was written and then
   * silently left out of the upload.
   */
  describe("pull then push round-trip", () => {
    const templates: Array<[label: string, template: string]> = [
      ["the default layout", DEFAULT_FILE_TEMPLATE],
      ["a locale-first layout", "{languageTag}/{namespace}.{extension}"],
    ];

    describe.each(templates)("with %s", (_layout, fileTemplate) => {
      async function roundTrip(locale: string, namespace: string, defaultNamespace?: string) {
        const root = await makeTempDir("comvi-cli-roundtrip");
        const sync = new TranslationSync({
          translationsPath: join(root, "locales"),
          fileTemplate,
          format: "json",
        });

        await sync.writeTranslations(responseFor(locale, namespace), { defaultNamespace });
        return sync.readTranslations({ defaultNamespace });
      }

      it.each(usable)("reads back a namespace containing %s", async (_label, identifier) => {
        const local = await roundTrip("en", identifier);

        expect(local.locales).toEqual(["en"]);
        expect(local.namespaces).toEqual([identifier]);
        expect(local.translations.en?.[identifier]).toEqual(CATALOG);
      });

      it.each(usable)("reads back a locale containing %s", async (_label, identifier) => {
        const local = await roundTrip(identifier, "common");

        expect(local.locales).toEqual([identifier]);
        expect(local.namespaces).toEqual(["common"]);
        expect(local.translations[identifier]?.common).toEqual(CATALOG);
      });

      it.each(usable)(
        "reads back a default-namespace locale containing %s",
        async (_label, identifier) => {
          const local = await roundTrip(identifier, "default");

          expect(local.locales).toEqual([identifier]);
          expect(local.namespaces).toEqual(["default"]);
          expect(local.translations[identifier]?.default).toEqual(CATALOG);
        },
      );
    });
  });

  /**
   * `pull --empty-dir` clears before it writes, so a rejection that fires
   * halfway through the response leaves the project with the namespaces sorted
   * before the offending one and nothing else. Either all of it or none of it.
   */
  describe("all or nothing", () => {
    const mixed = {
      locales: ["en"],
      namespaces: ["aaa", "../escape", "zzz"],
      translations: {
        en: {
          aaa: CATALOG,
          "../escape": CATALOG,
          zzz: CATALOG,
        },
      },
    };

    it("creates no file when a later namespace is unusable", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = await rejectionOf(sync.writeTranslations(mixed));

      expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect(await listFiles(root)).toEqual([]);
    });

    it("rejects an unusable name through assertWritable, before a clear could run", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = await rejectionOf(sync.assertWritable(mixed));

      expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect((error as TypegenError).message).toContain("namespace from API response");
      expect(await listFiles(root)).toEqual([]);
    });

    it("accepts a response every name of which is usable", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      await expect(
        sync.assertWritable({
          locales: ["en"],
          namespaces: ["aaa", "web app"],
          translations: { en: { aaa: CATALOG, "web app": CATALOG } },
        }),
      ).resolves.toBeUndefined();
      expect(await listFiles(root)).toEqual([]);
    });

    it("rejects a locale the response lists but sends no catalog for", async () => {
      const root = await makeTempDir("comvi-cli-containment");
      const sync = new TranslationSync({
        translationsPath: join(root, "locales"),
        fileTemplate: DEFAULT_FILE_TEMPLATE,
        format: "json",
      });

      const error = await rejectionOf(
        sync.assertWritable({
          locales: ["en", "../escape"],
          namespaces: ["default"],
          translations: { en: { default: CATALOG } },
        }),
      );

      expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
      expect((error as TypegenError).message).toContain("locale from API response");
    });
  });

  const templates: Array<[label: string, template: string, ns: string, expectedFile: string]> = [
    [
      "the default template, default namespace at the root",
      DEFAULT_FILE_TEMPLATE,
      "default",
      "pt-BR.json",
    ],
    [
      "the default template, a nested namespace",
      DEFAULT_FILE_TEMPLATE,
      "common",
      "common/pt-BR.json",
    ],
    ["a locale-first template", "{languageTag}/{namespace}.json", "common", "pt-BR/common.json"],
    [
      "a flat template",
      "locale.{languageTag}.{namespace}.json",
      "common",
      "locale.pt-BR.common.json",
    ],
  ];

  it.each(templates)(
    "still writes a normal locale with %s",
    async (_label, template, namespace, expected) => {
      const root = await makeTempDir("comvi-cli-containment");
      const translationsPath = join(root, "locales");
      const sync = new TranslationSync({
        translationsPath,
        fileTemplate: template,
        format: "json",
      });

      const result = await sync.writeTranslations(responseFor("pt-BR", namespace));

      expect(result.filesWritten).toBe(1);
      expect(await listFiles(translationsPath)).toEqual([expected]);
      expect(sync.previewTranslations(responseFor("pt-BR", namespace)).files).toEqual([
        join(translationsPath, expected),
      ]);
    },
  );

  it("refuses a file template that climbs out of the translations directory", async () => {
    const root = await makeTempDir("comvi-cli-containment");
    const sync = new TranslationSync({
      translationsPath: join(root, "locales"),
      fileTemplate: "../{namespace}/{languageTag}.json",
      format: "json",
    });

    const error = await rejectionOf(sync.writeTranslations(responseFor("en", "common")));

    expect(error).toBeInstanceOf(TypegenError);
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(await listFiles(root)).toEqual([]);
  });

  it("refuses to write through a symlinked namespace directory that points outside", async () => {
    const root = await makeTempDir("comvi-cli-containment");
    const translationsPath = join(root, "locales");
    const outside = join(root, "outside");
    await fs.mkdir(translationsPath, { recursive: true });
    await fs.mkdir(outside, { recursive: true });
    await fs.symlink(outside, join(translationsPath, "common"), "dir");

    const sync = new TranslationSync({
      translationsPath,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const error = await rejectionOf(sync.writeTranslations(responseFor("en", "common")));

    expect(error).toBeInstanceOf(TypegenError);
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(await listFiles(outside)).toEqual([]);
  });

  it("refuses to write through a symlinked translation file that points outside", async () => {
    const root = await makeTempDir("comvi-cli-containment");
    const translationsPath = join(root, "locales");
    const outside = join(root, "outside");
    await fs.mkdir(translationsPath, { recursive: true });
    await fs.mkdir(outside, { recursive: true });
    await fs.writeFile(join(outside, "target.json"), "{}\n", "utf-8");
    await fs.symlink(join(outside, "target.json"), join(translationsPath, "en.json"), "file");

    const sync = new TranslationSync({
      translationsPath,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const error = await rejectionOf(sync.writeTranslations(responseFor("en", "default")));

    expect(error).toBeInstanceOf(TypegenError);
    expect((error as TypegenError).code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(await fs.readFile(join(outside, "target.json"), "utf-8")).toBe("{}\n");
  });

  it("writes into a translations directory that is itself a symlink", async () => {
    const root = await makeTempDir("comvi-cli-containment");
    const real = join(root, "real-locales");
    const link = join(root, "locales");
    await fs.mkdir(real, { recursive: true });
    await fs.symlink(real, link, "dir");

    const sync = new TranslationSync({
      translationsPath: link,
      fileTemplate: DEFAULT_FILE_TEMPLATE,
      format: "json",
    });

    const result = await sync.writeTranslations(responseFor("en", "default"));

    expect(result.filesWritten).toBe(1);
    expect(await listFiles(real)).toEqual(["en.json"]);
  });
});

/**
 * A locale or namespace name from the API is put into the file template as TEXT: `$'`, `$&`,
 * `$1` are not replacement patterns, and a name holding another placeholder (`{namespace}`)
 * is not filled in again (release security review L1).
 */
describe("TranslationSync fills the file template with names as text", () => {
  afterEach(removeTempDirs);
  it.each([
    ["en", "a$'b"],
    ["en", "a$&b"],
    ["en$`", "x$1"],
    ["x{namespace}", "y"],
    ["en", "{languageTag}"],
  ])("locale %j, namespace %j", async (locale, namespace) => {
    const root = await makeTempDir("comvi-cli-template");
    const sync = new TranslationSync({
      translationsPath: join(root, "locales"),
      fileTemplate: "{languageTag}/{namespace}.{extension}",
      format: "json",
    });
    await sync.writeTranslations(responseFor(locale, namespace));
    expect(await listFiles(join(root, "locales"))).toEqual([`${locale}/${namespace}.json`]);
  });
});
