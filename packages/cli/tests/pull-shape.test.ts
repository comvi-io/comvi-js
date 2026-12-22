import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { TranslationSync } from "../src/core/TranslationSync";
import { DEFAULT_FILE_TEMPLATE } from "../src/defaults";
import { makeTempDir, removeTempDirs } from "./helpers";

/**
 * A pull changes only what differs from the platform: a catalog under version control keeps
 * its key order and nesting. Files are compared as text, because the order is what is tested.
 */

let dir: string;
let sync: TranslationSync;

beforeEach(async () => {
  dir = await makeTempDir("comvi-pull-shape");
  sync = new TranslationSync({
    translationsPath: dir,
    fileTemplate: DEFAULT_FILE_TEMPLATE,
    format: "json",
  });
});

afterEach(async () => {
  await removeTempDirs();
});

async function write(relativePath: string, text: string): Promise<void> {
  const filePath = join(dir, relativePath);
  await fs.mkdir(dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, text, "utf-8");
}

function read(relativePath: string): Promise<string> {
  return fs.readFile(join(dir, relativePath), "utf-8");
}

/** The response of the platform: locale → flat catalog of the namespace `common`. */
function response(catalogs: Record<string, Record<string, string>>) {
  return {
    locales: Object.keys(catalogs),
    namespaces: ["common"],
    translations: Object.fromEntries(
      Object.entries(catalogs).map(([locale, catalog]) => [locale, { common: catalog }]),
    ),
  };
}

function pull(catalogs: Record<string, Record<string, string>>, sourceLocale?: string) {
  return sync.writeTranslations(response(catalogs), { sourceLocale });
}

/** Pulls `catalog` over a file holding `before` and returns the text after it. */
async function pullOver(before: string, catalog: Record<string, string>): Promise<string> {
  await write("common/en.json", before);
  await pull({ en: catalog });
  return read("common/en.json");
}

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

describe("pull over a nested, alphabetical, tab-indented file", () => {
  const FILE =
    "{\n" +
    '\t"account": {\n' +
    '\t\t"greeting": "Hello",\n' +
    '\t\t"menu": {\n' +
    '\t\t\t"logout": "Log out",\n' +
    '\t\t\t"settings": "Settings"\n' +
    "\t\t}\n" +
    "\t},\n" +
    '\t"cart": "Cart",\n' +
    '\t"title": "Shop"\n' +
    "}\n";
  // The order the keys were created in on the platform.
  const SCRAMBLED = {
    title: "Shop",
    "account.menu.settings": "Settings",
    cart: "Cart",
    "account.greeting": "Hello",
    "account.menu.logout": "Log out",
  };

  it("with equal content in another order → the bytes stay", async () => {
    expect(await pullOver(FILE, SCRAMBLED)).toBe(FILE);
  });

  it("with one changed value → one line changes", async () => {
    expect(await pullOver(FILE, { ...SCRAMBLED, "account.menu.logout": "Sign out" })).toBe(
      FILE.replace('"Log out"', '"Sign out"'),
    );
  });
});

describe("pull keeps the place of the keys a file has", () => {
  it("flat file → its order, not the response's", async () => {
    const after = await pullOver(json({ a: "A", b: "B", c: "C" }), { c: "C", b: "B2", a: "A" });

    expect(after).toBe(json({ a: "A", b: "B2", c: "C" }));
  });

  it("file mixing flat dotted keys and groups → each stays as it is", async () => {
    const after = await pullOver(
      json({ "nav.home": "Home", nav: { about: "About" }, "footer.text": "Foot" }),
      { "footer.text": "Foot 2", "nav.about": "About 2", "nav.home": "Home 2" },
    );

    expect(after).toBe(
      json({ "nav.home": "Home 2", nav: { about: "About 2" }, "footer.text": "Foot 2" }),
    );
  });

  it("integer-like keys, which JSON.parse sorts → the file's order", async () => {
    const after = await pullOver(
      '{\n  "errors": {\n    "500": "Server",\n    "404": "Missing"\n  },\n  "10": "ten",\n  "2": "two"\n}\n',
      { "2": "two", "10": "TEN", "errors.404": "Missing", "errors.500": "Server" },
    );

    expect(after).toBe(
      '{\n  "errors": {\n    "500": "Server",\n    "404": "Missing"\n  },\n  "10": "TEN",\n  "2": "two"\n}\n',
    );
  });

  it("escaped characters on lines that do not change → stay escaped", async () => {
    const after = await pullOver('{\n  "caf\\u00e9": "\\u00fcber \\"x\\" \\/",\n  "b": "B"\n}\n', {
      b: "B2",
      café: 'über "x" /',
    });

    expect(after).toBe('{\n  "caf\\u00e9": "\\u00fcber \\"x\\" \\/",\n  "b": "B2"\n}\n');
  });

  it("keys named like Object.prototype members → data, in place", async () => {
    const after = await pullOver(
      '{\n  "toString": "t",\n  "__proto__": {\n    "constructor": "c"\n  }\n}\n',
      JSON.parse('{"__proto__.constructor":"C","__proto__.new":"N","toString":"t"}'),
    );

    expect(after).toBe(
      '{\n  "toString": "t",\n  "__proto__": {\n    "constructor": "C",\n    "new": "N"\n  }\n}\n',
    );
    expect(Object.prototype).not.toHaveProperty("new");
  });

  it("a property written twice → the last value counts, as JSON.parse reads it", async () => {
    const after = await pullOver('{"a": {"x": "1"}, "b": "B", "a": "2"}\n', { a: "2", b: "B2" });

    expect(after).toBe(json({ a: "2", b: "B2" }));
  });
});

describe("pull drops the keys the platform does not have", () => {
  it("removes them and every group that leaves empty", async () => {
    const after = await pullOver(
      json({ a: "A", old: { deep: { gone: "x" } }, nav: { home: "Home", gone: "x" } }),
      { a: "A", "nav.home": "Home" },
    );

    expect(after).toBe(json({ a: "A", nav: { home: "Home" } }));
  });

  it("an empty catalog → an empty object", async () => {
    expect(await pullOver(json({ nav: { home: "Home" } }), {})).toBe("{}\n");
  });
});

describe("pull places new keys", () => {
  it.each([
    [
      "at the end of the deepest group that is a prefix",
      { nav: { menu: { open: "Open" }, home: "Home" }, title: "T" },
      { "nav.menu.close": "Close", title: "T", "nav.home": "Home", "nav.menu.open": "Open" },
      { nav: { menu: { open: "Open", close: "Close" }, home: "Home" }, title: "T" },
    ],
    [
      "in a group whose own name is dotted",
      { "nav.menu": { open: "Open" }, title: "T" },
      { "nav.menu.close": "Close", title: "T", "nav.menu.open": "Open" },
      { "nav.menu": { open: "Open", close: "Close" }, title: "T" },
    ],
    [
      "nested, below that group",
      { nav: { home: "Home" }, title: "T" },
      { "nav.menu.open": "Open", "nav.menu.close": "Close", title: "T", "nav.home": "Home" },
      { nav: { home: "Home", menu: { open: "Open", close: "Close" } }, title: "T" },
    ],
    [
      "nested at the end of a nested file without such a group",
      { nav: { home: "Home" }, title: "T" },
      { "footer.text": "Foot", z: "Z", title: "T", "nav.home": "Home" },
      { nav: { home: "Home" }, title: "T", footer: { text: "Foot" }, z: "Z" },
    ],
    [
      "flat at the end of a flat file, in response order",
      { "nav.home": "Home", title: "T" },
      { "nav.zoo": "Zoo", title: "T", "nav.about": "About", "nav.home": "Home" },
      { "nav.home": "Home", title: "T", "nav.zoo": "Zoo", "nav.about": "About" },
    ],
  ])("%s", async (_where, before, catalog, expected) => {
    const after = await pullOver(json(before), catalog);

    expect(after).toBe(json(expected));
  });

  it("under a key that is a string → flat and dotted, both kept", async () => {
    const after = await pullOver(json({ nav: { menu: "Menu" }, a: "A" }), {
      "a.b": "B",
      a: "A",
      "nav.menu.open": "Open",
      "nav.menu": "Menu",
    });

    expect(after).toBe(json({ nav: { menu: "Menu", "menu.open": "Open" }, a: "A", "a.b": "B" }));
  });

  it("under a key that is an empty string → the empty string is kept too", async () => {
    const after = await pullOver(json({ nav: { home: "Home" }, a: "" }), {
      "nav.home": "Home",
      a: "",
      "a.b": "B",
    });

    expect(after).toBe(json({ nav: { home: "Home" }, a: "", "a.b": "B" }));
  });

  it("a string where the file has a nested group → flat and dotted, the group stays", async () => {
    const after = await pullOver(json({ nav: { menu: { open: "Open" } }, z: "Z" }), {
      "nav.menu": "Menu",
      "nav.menu.open": "Open",
      z: "Z",
    });

    expect(after).toBe(json({ nav: { menu: { open: "Open" } }, z: "Z", "nav.menu": "Menu" }));
  });

  it("a string where the file has a top-level group → the group's keys become dotted", async () => {
    const after = await pullOver(json({ nav: { home: "Home", menu: { open: "Open" } }, z: "Z" }), {
      nav: "Nav",
      "nav.home": "Home",
      "nav.menu.open": "Open",
      z: "Z",
    });

    expect(after).toBe(json({ nav: "Nav", "nav.home": "Home", "nav.menu.open": "Open", z: "Z" }));
  });

  it.each([
    [
      "after it",
      { a: { b: "1" }, "a.b": { c: "2" }, z: { y: "Y" } },
      { a: "0", "a.b": "1", "a.b.c": "2", z: { y: "Y" } },
    ],
    [
      "before it",
      { "a.b": { c: "2" }, a: { b: "1" }, z: { y: "Y" } },
      { "a.b": "1", "a.b.c": "2", a: "0", z: { y: "Y" } },
    ],
  ])(
    "a string over a group, with a group of the same dotted name %s → no key is lost",
    async (_where, before, expected) => {
      const after = await pullOver(json(before), {
        a: "0",
        "a.b": "1",
        "a.b.c": "2",
        "z.y": "Y",
      });

      expect(after).toBe(json(expected));
    },
  );
});

describe("pull of equal content", () => {
  it.each([
    ["groups on one line", '{ "nav": { "home": "Home" },\n\n  "a": "A" }'],
    ["escaped characters", '{\n  "a": "\\u0041",\n  "nav": {"home": "Home"}\n}\n'],
    ["an empty group", '{\n  "a": "A",\n  "nav": {"home": "Home"},\n  "later": {}\n}\n'],
  ])("%s → the bytes stay and the file is not counted as written", async (_what, text) => {
    await write("common/en.json", text);

    const result = await pull({ en: { "nav.home": "Home", a: "A" } });

    expect(await read("common/en.json")).toBe(text);
    expect(result).toMatchObject({ filesWritten: 0, filesUnchanged: 1 });
  });

  it("through a clear, which removes the file first → the bytes stay", async () => {
    const text = '{ "nav": { "home": "Home" }, "a": "A" }';
    await write("common/en.json", text);
    await write("common/de.json", json({ nav: { home: "Alt" }, a: "A" }));
    vi.spyOn(process, "cwd").mockReturnValue(dirname(dir));

    const result = await sync.replaceTranslations(
      response({ en: { a: "A", "nav.home": "Home" }, de: { a: "A", "nav.home": "Start" } }),
      {},
    );

    expect(await read("common/en.json")).toBe(text);
    expect(await read("common/de.json")).toBe(json({ nav: { home: "Start" }, a: "A" }));
    expect(result).toMatchObject({ filesWritten: 1, filesUnchanged: 1 });
  });
});

describe("pull of a file that does not exist yet", () => {
  const SOURCE =
    '{\n\t"nav": {\n\t\t"home": "Home",\n\t\t"about": "About"\n\t},\n\t"b": "B",\n\t"a": "A"\n}\n';

  it("takes order and nesting from the source locale's file", async () => {
    await write("common/en.json", SOURCE);

    await pull(
      { de: { a: "A-de", "nav.about": "Über", "nav.home": "Start", "nav.new": "Neu" } },
      "en",
    );

    expect(await read("common/de.json")).toBe(
      '{\n\t"nav": {\n\t\t"home": "Start",\n\t\t"about": "Über",\n\t\t"new": "Neu"\n\t},\n\t"a": "A-de"\n}\n',
    );
  });

  it("holds the same content as the source file → is written", async () => {
    await write("common/en.json", SOURCE);

    const result = await pull(
      { de: { a: "A", b: "B", "nav.about": "About", "nav.home": "Home" } },
      "en",
    );

    expect(await read("common/de.json")).toBe(SOURCE);
    expect(result.filesWritten).toBe(1);
  });

  it("is `{}` → takes them from the source file too", async () => {
    await write("common/en.json", SOURCE);
    await write("common/de.json", "{}\n");

    await pull({ de: { a: "A-de", "nav.home": "Start" } }, "en");

    expect(await read("common/de.json")).toBe(
      '{\n\t"nav": {\n\t\t"home": "Start"\n\t},\n\t"a": "A-de"\n}\n',
    );
  });

  it.each([
    ["no source file", undefined],
    ["a source file that is not JSON", "{ nope"],
  ])("with %s → flat, in response order", async (_what, source) => {
    if (source !== undefined) await write("common/en.json", source);

    await pull({ de: { "nav.home": "Start", a: "A-de" } }, "en");

    expect(await read("common/de.json")).toBe('{\n  "nav.home": "Start",\n  "a": "A-de"\n}\n');
  });
});

describe("pull over a file it cannot read as a catalog", () => {
  it.each([
    ["not JSON", "{ nope"],
    ["not an object", '["a"]'],
    ["with a BOM", '\uFEFF{ "nav": { "home": "Home" } }'],
    ["with an array", '{ "nav": { "home": "Home" }, "list": ["x"] }'],
    ["with a number", '{ "nav": { "home": "Home" }, "count": 3 }'],
    ["with a key both flat and nested", '{ "nav": { "home": "Home" }, "nav.home": "Home" }'],
  ])("%s → replaces it with the flat catalog, as before", async (_what, text) => {
    const after = await pullOver(text, { "nav.home": "Home", a: "A" });

    expect(after).toBe('{\n  "nav.home": "Home",\n  "a": "A"\n}\n');
  });
});
