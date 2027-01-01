/**
 * An app that mounts at once, before `i18n.ready`, with `detect()` and a loader: `useI18n()` holds
 * its namespace at mount while the detected switch is loading. The page downloads the detected
 * locale alone, and `isLoading` covers the whole wait.
 */
import { defineComponent } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detect, persist } from "@comvi/core/plugins";
import { useI18n, type I18nOptions } from "../src";
import { make, manualLoader, mountWith } from "./helpers";

const TABLE = { "en:default": { hi: "Hello" }, "fr:default": { hi: "Bonjour" } };

const App = defineComponent({
  setup: () => useI18n(),
  template: `<p v-if="isLoading">Loading…</p><h1 v-else>{{ t("hi") }}</h1>`,
});

const clearCookie = () => void (document.cookie = "comvi_locale=; max-age=0; path=/");
afterEach(clearCookie);

/** The app of a browser with these languages, mounted right after `createI18n()`. */
const open = (languages: string[], o: Partial<I18nOptions> = {}) => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
  const l = manualLoader(TABLE);
  const { i18n } = make({
    locale: "en",
    loader: l.load,
    plugins: [detect({ locales: ["en", "fr", "de"] }), persist()],
    ...o,
  });
  return { l, i18n, w: mountWith(i18n, App) };
};

describe("an app mounted before `ready`, with detect() and a loader", () => {
  it("a first visit in a detected language → requests that language only", async () => {
    const { l, w } = open(["fr-FR"]);
    const first = w.text();

    await l.answer("fr:default");

    expect(first).toBe("Loading…");
    expect(w.text()).toBe("Bonjour");
    expect(l.requested).toEqual(["fr:default"]);
  });

  it("a return visit with the persisted cookie → requests that language only", async () => {
    document.cookie = "comvi_locale=fr; path=/";
    const { l, w } = open(["en-US"]);

    await l.answer("fr:default");

    expect(w.text()).toBe("Bonjour");
    expect(l.requested).toEqual(["fr:default"]);
  });

  it("a detected language that fails to load → the `locale` option's text, loading until then", async () => {
    const { l, w } = open(["fr-FR"]);

    const before = [...l.requested];
    await l.fail("fr:default");
    const between = w.text();
    await l.answer("en:default");

    expect(between).toBe("Loading…");
    expect(w.text()).toBe("Hello");
    expect(before).toEqual(["fr:default"]);
    expect(l.requested).toEqual(["fr:default", "en:default"]);
  });

  it("a fallback locale → its catalog loads too", async () => {
    const { l, w } = open(["fr-FR"], { fallbackLocale: "en" });

    await l.answer("fr:default");
    await l.answer("en:default");

    expect(w.text()).toBe("Bonjour");
    expect(l.requested).toEqual(["fr:default", "en:default"]);
  });

  it("the app's setLocale() during the detection → that locale wins", async () => {
    const { l, i18n, w } = open(["fr-FR"]);

    void i18n.setLocale("de");
    await l.answer("de:default", { hi: "Hallo" });

    expect(w.text()).toBe("Hallo");
    expect(l.requested).toEqual(["fr:default", "de:default"]);
  });
});
