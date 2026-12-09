/**
 * `useI18n(ns).has` reads what the render shows, as its `t` does: below a nested
 * `<I18nHandover>` that adds a namespace, the server render and the hydration see the handed
 * catalog before any commit writes it into the instance.
 */
import { act, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n, I18nHandover, I18nProvider, useI18n, type I18n } from "../src";

/** The instance before the page's payload: no `account`, and a `billing` catalog in `uk`. */
const layout = () =>
  createI18n({
    locale: "uk",
    catalogs: { default: { uk: { hi: "Привіт" } }, billing: { uk: { total: "Разом" } } },
    onError: () => {},
  });

/** The page's payload: `account` in `uk`, and a `uk` slot of `billing` the server failed. */
const page = { account: { uk: { greeting: "З поверненням" } }, billing: { uk: null } };

const Probe = () => {
  const { t, has } = useI18n("account");
  return (
    <p>
      {JSON.stringify({
        t: t("greeting"),
        has: has("greeting", { fallback: false }),
        billing: has("total", { ns: "billing", fallback: false }),
      })}
    </p>
  );
};

/** What a component that offers a retry renders: the text, or a Retry button. */
const Greeting = () => {
  const { t, has } = useI18n("account");
  return has("greeting", { fallback: false }) ? (
    <p>{t("greeting") as string}</p>
  ) : (
    <button>Retry</button>
  );
};

const ui = (i: I18n, child: ReactNode) => (
  <I18nProvider i18n={i}>
    <I18nHandover catalogs={page}>{child}</I18nHandover>
  </I18nProvider>
);

let root: { unmount(): void } | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.innerHTML = "";
});

describe("useI18n(ns).has below a nested <I18nHandover>", () => {
  it("server render → true for a handed-over key, false for a key of a null slot", () => {
    const html = renderToString(ui(layout(), <Probe />));

    expect(html).toBe(
      `<p>${JSON.stringify({ t: "З поверненням", has: true, billing: false }).replace(/"/g, "&quot;")}</p>`,
    );
  });

  it("hydration of that HTML → no mismatch, no DOM change after the commit", async () => {
    const el = document.createElement("div");
    el.innerHTML = renderToString(ui(layout(), <Greeting />));
    document.body.append(el);
    const before = el.innerHTML;
    const errors: unknown[] = [];

    await act(async () => {
      root = hydrateRoot(el, ui(layout(), <Greeting />), {
        onRecoverableError: (e) => errors.push(e),
      });
    });

    expect(before).toBe("<p>З поверненням</p>");
    expect(el.innerHTML).toBe("<p>З поверненням</p>");
    expect(errors).toEqual([]);
  });
});
