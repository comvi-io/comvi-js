/**
 * What Solid 2 asks of a binding and Solid 1 did not: writes are applied on the next microtask,
 * a write inside a component is refused unless the signal allows it, and its development build
 * prints a diagnostic for a reactive value read in a component's body.
 */
import { createSignal, flush, Loading } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, T, useI18n } from "../src";
import { useFormat } from "../src/format";
import { make, manualLoader, render } from "./helpers";

/** Everything Solid prints: its diagnostics are warnings and errors of the console. */
let printed: string[];
beforeEach(() => {
  printed = [];
  const print = (...args: unknown[]) => void printed.push(args.map(String).join(" "));
  vi.spyOn(console, "warn").mockImplementation(print);
  vi.spyOn(console, "error").mockImplementation(print);
});

const messages = {
  en: { hi: "Hello, <b>{name}</b>!", title: "Title" },
  de: { hi: "Hallo, <b>{name}</b>!", title: "Titel" },
};

describe("Solid 2", () => {
  it("a component's body may call i18n.load(): the publish it makes is no refused write", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages, loader: l.load });
    const Shop = () => {
      const { i18n, isLoading } = useI18n("shop");
      void i18n.load("shop");
      return <p>{isLoading() ? "loading" : "shown"}</p>;
    };
    const { container } = render(() => (
      <I18nProvider i18n={i18n}>
        <Shop />
      </I18nProvider>
    ));
    expect(container.textContent).toBe("loading");
    await l.answer("en:shop", {});
    expect(container.textContent).toBe("shown");
    expect(printed).toEqual([]);
  });

  it("a mount, a switch and an unmount print no diagnostic, with the instance read from a signal", async () => {
    const { i18n } = make({ locale: "en", messages });
    const [instance] = createSignal(i18n);
    const View = () => {
      const { t, locale, T: Bound } = useI18n();
      const { number } = useFormat();
      return (
        <main lang={locale()}>
          {t("title") as string} <T i18nKey="hi" name="Ann" components={{ b: "b" }} />
          <Bound i18nKey="title" /> {number(1.5)}
        </main>
      );
    };
    const { container, unmount } = render(() => (
      <I18nProvider i18n={instance()} loading="wait">
        <View />
      </I18nProvider>
    ));
    expect(container.textContent).toBe("Title Hello, Ann!Title 1.5");
    await i18n.setLocale("de");
    expect(container.querySelector("main")!.lang).toBe("de");
    expect(container.textContent).toBe("Titel Hallo, Ann!Titel 1,5");
    unmount();
    expect(printed).toEqual([]);
  });

  it("a namespace that loads in the browser suspends no <Loading>: its boundary keeps the children", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages, loader: l.load });
    const Shop = () => <p>{useI18n("shop").isLoading() ? "placeholder" : "shown"}</p>;
    const { container } = render(() => (
      <Loading fallback="boundary">
        <I18nProvider i18n={i18n}>
          <Shop />
        </I18nProvider>
      </Loading>
    ));
    expect(container.textContent).toBe("placeholder");
    await l.answer("en:shop", {});
    flush();
    expect(container.textContent).toBe("shown");
  });
});
