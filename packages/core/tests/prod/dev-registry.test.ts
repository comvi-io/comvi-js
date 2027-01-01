// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { createI18n } from "../../src/instance";

it("a production instance in a browser → nothing on window", () => {
  createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });

  expect("__COMVI_DEV__" in window).toBe(false);
});
