/**
 * `loading` / `suspense` with `detect()` and a loader: the switch the plugin starts at creation
 * holds the first paint too, so it shows the detected locale, never the `locale` option's text
 * that the fallback catalog would make usable first. A failed detected locale opens the gate as
 * a failed first load does; a `setLocale()` of the app before the first paint overtakes the
 * plugin's switch and ends that wait: the gate then opens by its ordinary rule.
 */
import { Suspense, useEffect, type ReactNode } from "react";
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { detect, I18nProvider, useI18n, type I18n } from "../src";
import { flush, make, manualLoader } from "./helpers";

const TABLE = { "en:default": { hi: "Hello" }, "uk:default": { hi: "Привіт" } };

/** An instance on `en` (its own fallback) in a browser that prefers `uk`. */
const setup = () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["uk"]);
  const l = manualLoader(TABLE);
  const { i18n, errors } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [detect({ locales: ["en", "uk"], order: ["navigator"] })],
  });
  return { l, i18n, errors };
};

/** Every text the children committed, in order. */
const painter = () => {
  const painted: string[] = [];
  const Show = () => {
    const { t, locale } = useI18n();
    const text = `${locale}:${t("hi") as string}`;
    useEffect(() => void painted.push(text));
    return <p>{text}</p>;
  };
  return { painted, Show };
};

const gated = (i18n: I18n, children: ReactNode, suspense?: boolean) =>
  suspense ? (
    <Suspense fallback="wait">
      <I18nProvider i18n={i18n} suspense>
        {children}
      </I18nProvider>
    </Suspense>
  ) : (
    <I18nProvider i18n={i18n} loading="wait">
      {children}
    </I18nProvider>
  );

describe.each([
  ["loading", false],
  ["suspense", true],
])("<I18nProvider %s> with detect() and a loader", (_name, suspense) => {
  it("holds the first paint past the fallback catalog: the first text is the detected locale's", async () => {
    const { l, i18n } = setup();
    const { painted, Show } = painter();
    const { container, rerender } = render(gated(i18n, <Show />, suspense));
    expect(l.requested).toEqual(["uk:default", "en:default"]);
    expect(container.textContent).toBe("wait");
    await l.answer("en:default");
    expect(i18n.locale).toBe("en");
    expect(container.textContent).toBe("wait");
    // A parent's render meanwhile (a router, a state of the app) renders the provider again:
    // a suspended tree retries there too.
    rerender(gated(i18n, <Show />, suspense));
    expect(container.textContent).toBe("wait");
    expect(painted).toEqual([]);
    await l.answer("uk:default");
    expect(container.textContent).toBe("uk:Привіт");
    expect(painted[0]).toBe("uk:Привіт");
    expect(painted.filter((p) => !p.startsWith("uk:"))).toEqual([]);
  });

  it("holds the first paint when the detected catalog lands before the fallback one", async () => {
    const { l, i18n } = setup();
    const { painted, Show } = painter();
    const { container, rerender } = render(gated(i18n, <Show />, suspense));
    await l.answer("uk:default");
    rerender(gated(i18n, <Show />, suspense));
    expect(container.textContent).toBe("wait");
    await l.answer("en:default");
    expect(container.textContent).toBe("uk:Привіт");
    expect(painted.filter((p) => !p.startsWith("uk:"))).toEqual([]);
  });

  it("opens on the fallback when the detected locale fails to load: nothing hangs", async () => {
    const { l, i18n, errors } = setup();
    const { painted, Show } = painter();
    const { container, rerender } = render(gated(i18n, <Show />, suspense));
    await l.answer("en:default");
    rerender(gated(i18n, <Show />, suspense));
    expect(container.textContent).toBe("wait");
    await l.fail("uk:default");
    await act(() => i18n.ready);
    expect(container.textContent).toBe("en:Hello");
    expect(painted[0]).toBe("en:Hello");
    expect(i18n.locale).toBe("en");
    expect(errors.map((e) => e.code)).toContain("load_failed");
  });

  it("ends the wait on the app's setLocale() made before the first paint (here the locale on screen)", async () => {
    const { l, i18n } = setup();
    const { painted, Show } = painter();
    const { container, rerender } = render(gated(i18n, <Show />, suspense));
    await l.answer("en:default");
    rerender(gated(i18n, <Show />, suspense));
    expect(container.textContent).toBe("wait");
    await act(() => i18n.setLocale("en"));
    expect(container.textContent).toBe("en:Hello");
    expect(painted).toEqual(["en:Hello"]);
    expect(l.signals.get("uk:default")!.aborted).toBe(true);
  });

  it("renders the children for an instance destroyed before the plugin's switch settled", async () => {
    const { i18n } = setup();
    i18n.destroy();
    await flush();
    const { painted, Show } = painter();
    const { container } = render(gated(i18n, <Show />, suspense));
    expect(container.textContent).toBe("en:hi");
    expect(painted).toEqual(["en:hi"]);
  });
});
