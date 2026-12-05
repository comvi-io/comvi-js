/**
 * The README's plural example, verified: the catalog and the outputs are read from the README's
 * text and run through the core the module creates its instances with.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { createI18n } from "@comvi/core";

const README = readFileSync(resolve(__dirname, "../README.md"), "utf8");

it('every t("cart", { count }) the README states is what the instance renders', async () => {
  // The catalog block that holds the plural (the Setup shows the same file without it first).
  const json = [...README.matchAll(/```json title="locales\/en\.json"\n([\s\S]*?)```/g)]
    .map((m) => m[1]!)
    .find((block) => block.includes('"cart"'))!;
  const catalog = JSON.parse(json) as Record<string, string>;
  const stated = [...README.matchAll(/`t\("cart", \{ count: (\d+) \}\)` is `([^`]+)`/g)];
  expect(stated.length).toBe(3);
  const i18n = createI18n({ locale: "en", timeZone: "UTC", messages: { en: catalog } } as never);
  await i18n.load("default" as never);
  for (const [, count, text] of stated)
    expect(i18n.t("cart" as never, { count: Number(count) } as never)).toBe(text);
});
