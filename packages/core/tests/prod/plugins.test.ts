// @vitest-environment happy-dom
/**
 * detect() in the production project (`__DEV__` false): a source outside the four known
 * ones (JS only) reads nothing, and the chain goes on.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../src/instance";
import { detect, type DetectSource } from "../../src/plugins";

afterEach(() => {
  history.replaceState(null, "", "/");
  localStorage.clear();
});

describe("production: detect({ order }) with an unknown source", () => {
  it("reads nothing for it and goes on to the next source", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
    history.replaceState(null, "", "/?lang=uk");
    const order = ["bogus", "query"] as unknown as DetectSource[];
    const i18n = createI18n({
      locale: "de",
      plugins: [detect({ locales: ["en", "uk", "de"], order })],
    });
    expect(i18n.locale).toBe("uk");
  });
});

describe("production: detect({ order }) with a source that is no string", () => {
  it("reads nothing for an array naming a source, as for any unknown source", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
    localStorage.setItem("comvi_locale", "uk");
    const order = [["storage"], "navigator"] as unknown as DetectSource[];
    const i18n = createI18n({
      locale: "de",
      plugins: [detect({ locales: ["en", "uk", "de"], order })],
    });
    expect(i18n.locale).toBe("en");
  });
});
