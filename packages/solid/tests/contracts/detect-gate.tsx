/** A shared probe of the contract tests: imported by them, it runs no test itself. */
import { render } from "solid-js/web";
import { vi } from "vitest";

type Binding = typeof import("../../src");

/**
 * The first-paint gate of a binding module on whatever core it imports: `detect()` starts a
 * switch to `uk` while `en` is the locale and its own fallback; the `en` catalog lands first.
 * Each request waits for the test (counted, never timed). Returns the texts seen in order.
 */
export const detectGate = async (b: Binding): Promise<string[]> => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["uk"]);
  const answers = new Map<string, (c: Record<string, string>) => void>();
  const i18n = b.createI18n({
    locale: "en",
    fallbackLocale: "en",
    loader: (l, n) => new Promise((y) => answers.set(`${l}:${n}`, y)),
    plugins: [b.detect({ locales: ["en", "uk"], order: ["navigator"] })],
  });
  const Probe = () => <p>{b.useI18n().t("hi") as string}</p>;
  const el = document.createElement("div");
  const dispose = render(
    () => (
      <b.I18nProvider i18n={i18n} loading="wait">
        <Probe />
      </b.I18nProvider>
    ),
    el,
  );
  const seen = [el.textContent!];
  for (const [k, c] of [
    ["en:default", { hi: "Hello" }],
    ["uk:default", { hi: "Привіт" }],
  ] as const) {
    answers.get(k)!(c);
    // Every promise chain of the landing, the switch and the publish after it has run.
    await new Promise((y) => setTimeout(y));
    seen.push(el.textContent!);
  }
  dispose();
  return seen;
};
