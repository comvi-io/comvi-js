/**
 * An app that mounts at once, before `i18n.ready`, with `detect()` and a loader: `useI18n()` holds
 * its namespace at mount while the detected switch is loading. The page downloads the detected
 * locale alone, and shows the loading state until its text is there.
 */
import { describe, expect, it, vi } from "vitest";
import { detect } from "../src";
import Probe from "./fixtures/Probe.svelte";
import { make, manualLoader, mountWith } from "./helpers";

const TABLE = { "en:default": { title: "Hello" }, "fr:default": { title: "Bonjour" } };

/** The app of a French browser, mounted right after `createI18n()`. */
const open = () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr-FR"]);
  const l = manualLoader(TABLE);
  const { i18n } = make({
    locale: "en",
    loader: l.load,
    plugins: [detect({ locales: ["en", "fr"], order: ["navigator"] })],
  });
  return { l, page: mountWith(i18n, Probe) };
};

describe("an app mounted before `ready`, with detect() and a loader", () => {
  it("a detected language → requests that language only", async () => {
    const { l, page } = open();
    const first = page.text();

    await l.answer("fr:default");

    expect(first).toBe("loading");
    expect(page.text()).toBe("Bonjour");
    expect(l.requested).toEqual(["fr:default"]);
    page.unmount();
  });

  it("a detected language that fails to load → the `locale` option's text, loading until then", async () => {
    const { l, page } = open();

    const before = [...l.requested];
    await l.fail("fr:default");
    const between = page.text();
    await l.answer("en:default");

    expect(between).toBe("loading");
    expect(page.text()).toBe("Hello");
    expect(before).toEqual(["fr:default"]);
    expect(l.requested).toEqual(["fr:default", "en:default"]);
    page.unmount();
  });
});
