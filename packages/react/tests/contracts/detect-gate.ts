/** A shared probe of the contract tests: imported by them, it runs no test itself. */
import type { ComponentType, ReactNode } from "react";
import { createElement } from "react";
import { act, render } from "@testing-library/react";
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
  const Probe = () => createElement("p", null, b.useI18n().t("hi") as string);
  const { container } = render(
    createElement(
      b.I18nProvider as ComponentType<{ i18n: unknown; loading: ReactNode }>,
      {
        i18n,
        loading: "wait",
        children: createElement(Probe),
      } as never,
    ),
  );
  const seen = [container.textContent!];
  for (const [k, c] of [
    ["en:default", { hi: "Hello" }],
    ["uk:default", { hi: "Привіт" }],
  ] as const) {
    await act(async () => {
      answers.get(k)!(c);
      // Every promise chain of the landing, the switch and the publish after it has run.
      await new Promise((y) => setTimeout(y));
    });
    seen.push(container.textContent!);
  }
  return seen;
};
