/**
 * An app that renders at once, before `i18n.ready`, with `detect()` and a loader: `useI18n()` holds
 * its namespace at commit while the detected switch is loading. The page downloads the detected
 * locale alone, and `isLoading` covers the whole wait.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { detect, I18nProvider, useI18n } from "../src";
import { make, manualLoader } from "./helpers";

const TABLE = { "en:default": { hi: "Hello" }, "fr:default": { hi: "Bonjour" } };

const App = () => {
  const { t, isLoading } = useI18n();
  return <p>{isLoading ? "Loading…" : (t("hi") as string)}</p>;
};

/** The app of a French browser, rendered right after `createI18n()`. */
const open = () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr-FR"]);
  const l = manualLoader(TABLE);
  const { i18n } = make({
    locale: "en",
    loader: l.load,
    plugins: [detect({ locales: ["en", "fr"], order: ["navigator"] })],
  });
  const { container } = render(
    <I18nProvider i18n={i18n}>
      <App />
    </I18nProvider>,
  );
  return { l, container };
};

describe("an app rendered before `ready`, with detect() and a loader", () => {
  it("a detected language → requests that language only", async () => {
    const { l, container } = open();
    const first = container.textContent;

    await l.answer("fr:default");

    expect(first).toBe("Loading…");
    expect(container.textContent).toBe("Bonjour");
    expect(l.requested).toEqual(["fr:default"]);
  });

  it("a detected language that fails to load → the `locale` option's text, loading until then", async () => {
    const { l, container } = open();

    const before = [...l.requested];
    await l.fail("fr:default");
    const between = container.textContent;
    await l.answer("en:default");

    expect(between).toBe("Loading…");
    expect(container.textContent).toBe("Hello");
    expect(before).toEqual(["fr:default"]);
    expect(l.requested).toEqual(["fr:default", "en:default"]);
  });
});
