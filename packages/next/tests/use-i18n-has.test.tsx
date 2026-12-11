/**
 * `useI18n(ns).has` under a page provider that joins a layout provider of the same locale: the
 * page's namespace reaches the shared instance only at commit, so a server render (which commits
 * nothing) must read it from what the render shows, as `t` does.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useI18n } from "@comvi/react";
import type { Handover } from "@comvi/core/ssr";
import { I18nProvider as Boundary } from "../src/client/I18nProvider";

const payload = (catalogs: Handover["catalogs"]): Handover => ({
  locale: "en",
  timeZone: "UTC",
  serverNow: 0,
  catalogs,
});

/** Offers a retry when the page's namespace has no `greeting` in the locale itself. */
const Greeting = () => {
  const { t, has } = useI18n("account");
  return has("greeting", { fallback: false }) ? (
    <p>{t("greeting") as string}</p>
  ) : (
    <button>Retry</button>
  );
};

describe("useI18n(ns).has under a joined page provider", () => {
  it("server render, key of the page's namespace → the text, no Retry button", () => {
    const html = renderToString(
      <Boundary payload={payload({ default: { en: { hi: "Hi" } } })}>
        <Boundary payload={payload({ account: { en: { greeting: "Welcome back" } } })}>
          <Greeting />
        </Boundary>
      </Boundary>,
    );

    expect(html).toBe("<p>Welcome back</p>");
  });
});
