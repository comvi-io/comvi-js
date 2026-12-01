/**
 * Release review R (B8): a Next.js app installed `@comvi/next`, so its reports name it — the
 * provider's "no provider" and the core's own reports alike.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createI18n, useI18n } from "../src/index";

describe("reports in a Next.js app say [@comvi/next]", () => {
  it("a hook with no provider above", () => {
    const Probe = () => <p>{useI18n().t("hi")}</p>;
    vi.spyOn(console, "error").mockImplementation(() => {});
    let message = "";
    try {
      renderToStaticMarkup(<Probe />);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe("[@comvi/next] no <I18nProvider> above this component");
  });

  it("a core report", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    createI18n({ locale: "en", messages: { en: {} } }).t("nope");
    expect(String(err.mock.calls.at(-1)?.[0])).toMatch(/^\[@comvi\/next\] missing_key "nope"/);
  });
});
