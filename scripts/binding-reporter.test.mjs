// A binding's own errors name that binding, whatever other binding the app also loads: the
// reporter name is not one value the last import wins. Built dists, as an app imports them.
import { test } from "node:test";
import assert from "node:assert/strict";

const noProvider = (useI18n) => {
  try {
    useI18n();
    return "no throw";
  } catch (error) {
    return error.message;
  }
};

test("Solid's useI18n outside a provider names @comvi/solid, before and after @comvi/vue loads", async () => {
  const solid = await import("@comvi/solid");
  assert.match(noProvider(solid.useI18n), /^\[@comvi\/solid\]/);
  await import("@comvi/vue");
  assert.match(noProvider(solid.useI18n), /^\[@comvi\/solid\]/);
});
