/**
 * `loading` with `detect()` and a loader: the switch the plugin starts at creation holds the
 * first paint too, so it shows the detected locale, never the `locale` option's text that the
 * fallback catalog would make usable first. A failed detected locale opens the gate as a failed
 * first load does; a `setLocale()` of the app before the first paint overtakes the plugin's
 * switch and ends that wait: the gate then opens by its ordinary rule.
 */
import { createEffect, createSignal, flush, onCleanup } from "solid-js";
import type { JSX } from "@solidjs/web";
import { describe, expect, it, vi } from "vitest";
import { detect, I18nProvider, useI18n } from "../src";
import { make, manualLoader, tick, render } from "./helpers";

const TABLE = { "en:default": { hi: "Hello" }, "uk:default": { hi: "Привіт" } };

/** An instance on `en` (its own fallback) in a browser that prefers `uk`, under a gate. */
const setup = () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["uk"]);
  const l = manualLoader(TABLE);
  const { i18n, errors } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [detect({ locales: ["en", "uk"], order: ["navigator"] })],
  });
  // Every text the children showed, in order.
  const painted: string[] = [];
  const Show = () => {
    const { t, locale } = useI18n();
    const text = () => `${locale()}:${t("hi") as string}`;
    createEffect(text, (shown) => void painted.push(shown));
    return <p>{text()}</p>;
  };
  const { container } = render(() => (
    <I18nProvider i18n={i18n} loading="wait">
      <Show />
    </I18nProvider>
  ));
  return { l, i18n, errors, painted, container };
};

describe("<I18nProvider loading> with detect() and a loader", () => {
  it("holds the first paint past the fallback catalog: the first text is the detected locale's", async () => {
    const { l, i18n, painted, container } = setup();
    expect(l.requested).toEqual(["uk:default", "en:default"]);
    expect(container.textContent).toBe("wait");
    await l.answer("en:default");
    expect(i18n.locale).toBe("en");
    expect(container.textContent).toBe("wait");
    expect(painted).toEqual([]);
    await l.answer("uk:default");
    expect(container.textContent).toBe("uk:Привіт");
    expect(painted).toEqual(["uk:Привіт"]);
  });

  it("holds the first paint when the detected catalog lands before the fallback one", async () => {
    const { l, painted, container } = setup();
    await l.answer("uk:default");
    expect(container.textContent).toBe("wait");
    await l.answer("en:default");
    expect(container.textContent).toBe("uk:Привіт");
    expect(painted).toEqual(["uk:Привіт"]);
  });

  it("opens on the fallback when the detected locale fails to load: nothing hangs", async () => {
    const { l, i18n, errors, painted, container } = setup();
    await l.answer("en:default");
    expect(container.textContent).toBe("wait");
    await l.fail("uk:default");
    await i18n.ready;
    await tick();
    expect(container.textContent).toBe("en:Hello");
    expect(painted).toEqual(["en:Hello"]);
    expect(i18n.locale).toBe("en");
    expect(errors.map((e) => e.code)).toContain("load_failed");
  });

  it("ends the wait on the app's setLocale() made before the first paint (here the locale on screen)", async () => {
    const { l, i18n, painted, container } = setup();
    await l.answer("en:default");
    expect(container.textContent).toBe("wait");
    await i18n.setLocale("en");
    // The overtaken switch's load is aborted; the gate opens once that settles.
    await tick();
    expect(container.textContent).toBe("en:Hello");
    expect(painted).toEqual(["en:Hello"]);
    expect(l.requested).toEqual(["uk:default", "en:default"]);
  });

  it("renders the children for an instance destroyed before the plugin's switch settled", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["uk"]);
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "en",
      loader: manualLoader(TABLE).load,
      plugins: [detect({ locales: ["en", "uk"], order: ["navigator"] })],
    });
    i18n.destroy();
    await tick();
    const { container } = render(() => (
      <I18nProvider i18n={i18n} loading="wait">
        <p>{`${i18n.locale}:${useI18n().t("hi") as string}`}</p>
      </I18nProvider>
    ));
    expect(container.textContent).toBe("en:hi");
  });
});

describe("<I18nProvider loading> whose component calls useI18n()", () => {
  /** A loading component that translates its own text; counts how often it is created. */
  const spinner = () => {
    let created = 0;
    let disposed = 0;
    const Spinner = () => {
      created++;
      onCleanup(() => disposed++);
      const { t } = useI18n();
      return <i>{t("wait") as string}</i>;
    };
    return { Spinner, created: () => created, disposed: () => disposed };
  };

  it("is never created when every catalog is inline: the children render, nothing throws", () => {
    const { i18n } = make({ locale: "en", catalogs: { default: { en: { hi: "Hello" } } } });
    const s = spinner();
    const { container } = render(() => (
      <I18nProvider i18n={i18n} loading={<s.Spinner />}>
        <p>{useI18n().t("hi") as string}</p>
      </I18nProvider>
    ));
    expect([container.textContent, s.created()]).toEqual(["Hello", 0]);
  });

  it("renders inside the provider while a load holds the first paint, in the catalog on screen", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["uk"]);
    const l = manualLoader(TABLE);
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "en",
      catalogs: { default: { en: { hi: "Hello", wait: "Loading" } } },
      loader: l.load,
      plugins: [detect({ locales: ["en", "uk"], order: ["navigator"] })],
    });
    const s = spinner();
    const Text = () => <p>{useI18n().t("hi") as string}</p>;
    const { container } = render(() => (
      <I18nProvider i18n={i18n} loading={<s.Spinner />}>
        <Text />
      </I18nProvider>
    ));
    expect([container.textContent, s.created(), s.disposed()]).toEqual(["Loading", 1, 0]);
    await l.answer("uk:default");
    expect([container.textContent, s.created(), s.disposed()]).toEqual(["Привіт", 1, 1]);
  });

  it("never shuts again once painted: a loading set later, while a load is pending, does not show", async () => {
    const l = manualLoader({ "en:default": { hi: "Hello" } });
    const { i18n } = make({ locale: "en", loader: l.load });
    const [loading, setLoading] = createSignal<JSX.Element>();
    const Text = () => <p>{useI18n().t("hi") as string}</p>;
    const { container } = render(() => (
      <I18nProvider i18n={i18n} loading={loading()}>
        <Text />
      </I18nProvider>
    ));
    const seen = [container.textContent];
    setLoading("wait");
    flush();
    seen.push(container.textContent);
    await l.answer("en:default");
    expect([...seen, container.textContent]).toEqual(["hi", "hi", "Hello"]);
  });

  it("never shuts again once painted: loading set, unset (the children paint), set again", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", loader: l.load });
    const [loading, setLoading] = createSignal<JSX.Element>("A");
    const { container } = render(() => (
      <I18nProvider i18n={i18n} loading={loading()}>
        <p>kid</p>
      </I18nProvider>
    ));
    const seen = [container.textContent];
    setLoading(undefined);
    flush();
    seen.push(container.textContent);
    setLoading("B");
    flush();
    seen.push(container.textContent);
    await l.answer("en:default");
    expect([...seen, container.textContent]).toEqual(["A", "kid", "kid", "kid"]);
  });
});
