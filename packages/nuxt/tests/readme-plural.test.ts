/**
 * The README's plural example, verified: the catalog and the outputs are read from the README's
 * text and run through the core the module creates its instances with.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createI18n } from "@comvi/core";

const README = readFileSync(resolve(__dirname, "../README.md"), "utf8");
// The sentence form of the example left the README with the rest of the reference (rc.2).
const REFERENCE = readFileSync(resolve(__dirname, "../REFERENCE.md"), "utf8");

it('every t("cart", { count }) the reference states is what the instance renders', async () => {
  // The catalog block that holds the plural (the Setup shows the same file without it first).
  const json = [...REFERENCE.matchAll(/```json title="locales\/en\.json"\n([\s\S]*?)```/g)]
    .map((m) => m[1]!)
    .find((block) => block.includes('"cart"'))!;
  const catalog = JSON.parse(json) as Record<string, string>;
  const stated = [...REFERENCE.matchAll(/`t\("cart", \{ count: (\d+) \}\)` is `([^`]+)`/g)];
  expect(stated.length).toBe(3);
  const i18n = createI18n({ locale: "en", timeZone: "UTC", messages: { en: catalog } } as never);
  await i18n.load("default" as never);
  for (const [, count, text] of stated)
    expect(i18n.t("cart" as never, { count: Number(count) } as never)).toBe(text);
});

it("the README's plural table is what the instance renders, in English and Ukrainian", async () => {
  const catalog = (locale: string) =>
    JSON.parse(
      [
        ...README.matchAll(
          new RegExp('```json title="locales/' + locale + '\\.json"\\n([\\s\\S]*?)```', "g"),
        ),
      ]
        .map((m) => m[1]!)
        .find((block) => block.includes('"cart"'))!,
    ) as Record<string, string>;
  const row = (label: string) =>
    new RegExp("^\\| " + label + " +\\|(.*)\\|$", "m")
      .exec(README)![1]!
      .split("|")
      .map((cell) => cell.trim());
  const counts = row('`t\\("cart", \\{ count \\}\\)`').map(Number);
  expect(counts).toEqual([1, 3, 5, 21]);
  for (const [locale, label] of [
    ["en", "English"],
    ["uk", "Ukrainian"],
  ] as const) {
    const i18n = createI18n({
      locale,
      timeZone: "UTC",
      messages: { [locale]: catalog(locale) },
    } as never);
    await i18n.load("default" as never);
    expect(counts.map((count) => i18n.t("cart" as never, { count } as never))).toEqual(row(label));
  }
});
