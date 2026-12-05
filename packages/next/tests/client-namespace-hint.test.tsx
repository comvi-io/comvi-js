/**
 * Development: a component of a Next.js page reads a namespace the page's payload does not
 * carry, and no `<I18nClientOptions loader>` is set. The browser instance is created from the
 * payload, never from `messages`, so the hint names what a Next.js app does: the page-level
 * `<I18nProvider i18n={i18n}>` with the result of `getI18n({ ns })`, or a `loader` in
 * `<I18nClientOptions>`.
 */
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useI18n } from "@comvi/react";
import type { Handover } from "@comvi/core/ssr";
import { I18nProvider } from "../src/client/I18nProvider";

const payload: Handover = {
  locale: "en",
  timeZone: "UTC",
  serverNow: 0,
  catalogs: { default: { en: { hi: "Hi" } } },
};

function Shop() {
  return <p>{useI18n("shop").t("title")}</p>;
}

describe("a namespace the page's payload lacks, with no browser loader", () => {
  it("the development hint names <I18nProvider i18n> with getI18n({ ns }) and the loader of <I18nClientOptions>", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nProvider payload={payload} settings={{}}>
        <Shop />
      </I18nProvider>,
    );
    await act(() => new Promise((y) => setTimeout(y)));
    const hints = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('"shop"'));
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatch(/^\[@comvi\/next\] "title" reads namespace "shop"/);
    expect(hints[0]).toContain("<I18nProvider i18n={i18n}>");
    expect(hints[0]).toContain('getI18n({ ns: "shop" })');
    expect(hints[0]).toContain("`loader`");
    expect(hints[0]).toContain("<I18nClientOptions>");
    expect(hints[0]).not.toContain("`messages`");
  });
});
