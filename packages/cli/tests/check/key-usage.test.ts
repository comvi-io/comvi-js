import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findKeyUsage } from "../../src/core/KeyUsage";
import { listSourceFiles } from "../../src/core/SourceFiles";
import { flattenKeys, makeTempDir, removeTempDirs } from "../helpers";
import fixtures from "../fixtures/key-usage.json";

type Files = Record<string, string>;

/** The report over an app of these files; `keys` by namespace. */
async function usageOf(files: Files, keys: Record<string, string[]>, keep: string[] = []) {
  const base = await makeTempDir("comvi-key-usage");
  for (const [path, text] of Object.entries(files)) {
    await fs.mkdir(dirname(join(base, path)), { recursive: true });
    await fs.writeFile(join(base, path), text);
  }
  const paths = await listSourceFiles({ src: ["."], exclude: [], base, skip: [] });
  return findKeyUsage({ keys, files: paths, base, keep });
}

/** One key, `status.paid`, and one file: how the code is read. */
async function kindOf(code: string, key = "status.paid", file = "a.tsx") {
  const { notInCode, possiblyUsed } = await usageOf({ [file]: code }, { default: [key] });
  if (possiblyUsed.length > 0) return possiblyUsed[0].pattern;
  return notInCode.length > 0 ? "not in the code" : "used";
}

afterEach(removeTempDirs);

describe("one key and the text of the code", () => {
  it.each([
    [`t("status.paid")`],
    ["t('status.paid', { n })"],
    ["i18n.t(`status.paid`)"],
    [`$t(\n  "status.paid",\n)`],
    [`<T i18nKey="status.paid" />`],
    [`<T i18nKey={"status.paid"} />`],
    [`<T i18n-key="status.paid" />`],
    [`t("default:status.paid")`],
    [`<T :i18n-key="'status.paid'" />`],
  ])("%s → used", async (code) => {
    expect(await kindOf(code)).toBe("used");
  });

  it.each([
    ["t(`status.${code}`)", "status.*"],
    ["t(`${group}.paid`)", "*.paid"],
    ["t(`status.${ok ? `a` : { b: 1 }.b}`)", "status.*"],
    [`t("status." + code)`, "status.*"],
    [`t(group + ".paid")`, "*.paid"],
    [`const item = { labelKey: "status.paid" };`, "status.paid"],
    [`t(ok ? "status.paid" : "x")`, "status.paid"],
    [`<p>Don't</p>; show("status.paid")`, "status.paid"],
  ])("%s → possibly used, as %s", async (code, pattern) => {
    expect(await kindOf(code)).toBe(pattern);
  });

  it.each([
    ["t(key)"],
    ["// status.paid"],
    [`t("status.paid.now")`],
    ["t(`${group}.${name}`)"],
    // Fewer than three characters: too little to tell a key by.
    [`t("st" + code)`],
    ["t(`${group}id`)"],
    ["t(`other.${name}`)"],
    [`render(["status", code].join("."))`],
  ])("%s → not in the code", async (code) => {
    expect(await kindOf(code)).toBe("not in the code");
  });

  it.each([
    [`t("Don't")`, "Don't"],
    [`t('Don\\'t')`, "Don't"],
    [`t("Say \\"hi\\"")`, `Say "hi"`],
    [`t("Price (net)?")`, "Price (net)?"],
    ["t(`Hello {name}`)", "Hello {name}"],
    [`t("…")`, "…"],
    [`t("${"long ".repeat(70)}")`, "long ".repeat(70)],
  ])("%s, a key that is a text → used", async (code, key) => {
    expect(await kindOf(code, key)).toBe("used");
  });

  it('`:i18n-key="title"` of Vue, a variable with the name of a key → possibly used', async () => {
    expect(await kindOf(`<T :i18n-key="title" />`, "title", "a.vue")).toBe("title");
  });

  it.each([
    ["t(`${a}${b}.tu${c}aid`)", "**.tu*aid"],
    ["t(`status.${a}status.paid`)", "not in the code"],
    ["t(`status.paid${a}paid`)", "not in the code"],
    ["t(`${a}.paid${b}.paid`)", "not in the code"],
  ])("%s → the parts in their order, none twice: %s", async (code, kind) => {
    expect(await kindOf(code, kind === "not in the code" ? "status.paid" : "status.tupaid")).toBe(
      kind,
    );
  });

  it("the files of every framework are read as text", async () => {
    for (const file of ["a.vue", "a.svelte", "a.astro", "a.mdx", "a.html", "a.mts"])
      expect(await kindOf(`{t("status.paid")}`, "status.paid", file)).toBe("used");
  });
});

it("the place that writes most of a key is the one shown, with its line", async () => {
  const files = { "a.ts": "t(`${a}.paid`);\n", "b.ts": "\nt(`status.p${x}`);\n" };

  const { possiblyUsed } = await usageOf(files, { default: ["status.paid"] });

  expect(possiblyUsed).toEqual([
    { key: "status.paid", file: "b.ts", line: 2, pattern: "status.p*" },
  ]);
});

it("one key text in two namespaces → a use counts for both", async () => {
  const keys = { default: ["title"], shop: ["title", "old"] };

  const { notInCode } = await usageOf({ "a.ts": `t("title")` }, keys);

  expect(notInCode).toEqual(["shop:old"]);
});

it("`t(key)` and a bound `i18nKey` → the places that may read any key", async () => {
  const files = {
    "a.tsx": `t("a.b");\nt(item.key);\n<T i18nKey={key} />;\nformat(key);`,
    "b.vue": `<T :i18n-key="key" /><T :i18n-key="'a.b'" />`,
  };

  const { openReads } = await usageOf(files, { default: ["a.b"] });

  expect(openReads).toEqual([
    { file: "a.tsx", line: 2 },
    { file: "a.tsx", line: 3 },
    { file: "b.vue", line: 1 },
  ]);
});

it("keep → its keys are not listed, and a pattern that matches none is named", async () => {
  const keys = { default: ["errors.a", "old"], shop: ["old"] };

  const usage = await usageOf({ "a.ts": "" }, keys, ["errors.*", "shop:*", "gone.*"]);

  expect(usage.notInCode).toEqual(["old"]);
  expect(usage.unmatchedKeep).toEqual(["gone.*"]);
});

/** Small apps with a known truth: `used` keys are read by the app, `dead` ones by nothing. */
describe("six small apps", () => {
  it.each(Object.entries(fixtures.apps))("%s → every dead key is listed", async (_, app) => {
    const { listed, possible } = await reportOf(app.files as unknown as Files);

    expect(app.dead.filter((key) => !listed.includes(key))).toEqual(app.deadPossiblyUsed);
    expect(app.deadPossiblyUsed.filter((key) => !possible.includes(key))).toEqual([]);
    // Keys that come from a server or a JSON file: the reason the list is checked by hand.
    expect(app.used.filter((key) => listed.includes(key))).toEqual(app.usedListed);
    // The rest of them are in a call, so they are in neither list.
    expect(app.used.filter((key) => possible.includes(key))).toEqual(app.usedPossibly);
  });
});

/** `k.a`, `k.b`, `k.c` and `dead` in two namespaces, read in ways that are hard to follow. */
describe("hard cases", () => {
  const catalog = JSON.stringify({ k: { a: "A", b: "B", c: "C" }, dead: "x" });
  const locales = {
    "src/locales/default/en.json": catalog,
    "src/locales/shop/en.json": catalog,
  };

  it.each(Object.entries(fixtures.cases))("%s", async (name, { files, listed, possible }) => {
    const own = Object.fromEntries(
      Object.entries(files as unknown as Files).map(([path, text]) => [
        `src/${name}/${path}`,
        text,
      ]),
    );

    expect(await reportOf({ ...locales, ...own })).toEqual({ listed, possible });
  });
});

/** The catalogs are the app's own `src/locales/<namespace>/en.json`. */
async function reportOf(files: Files) {
  const keys = Object.fromEntries(
    Object.entries(files).flatMap(([path, text]) => {
      const namespace = /^src\/locales\/(.+)\/en\.json$/.exec(path)?.[1];
      return namespace ? [[namespace, flattenKeys(JSON.parse(text))]] : [];
    }),
  );
  const { notInCode, possiblyUsed } = await usageOf(files, keys);
  return { listed: notInCode, possible: possiblyUsed.map(({ key }) => key) };
}
