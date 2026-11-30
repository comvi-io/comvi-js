/**
 * The payload boundary the server `<I18nProvider>` renders, nested, and the browser options of
 * `<I18nClientOptions>` (owner decision 27.11.2026, after the provider probe; lot 0a):
 *
 * - a nested provider of the locale its ancestor renders creates no instance: it hands its
 *   catalogs to the ancestor's instance and shares its options;
 * - a nested provider of another locale creates an instance of its own, isolated;
 * - the join-or-create decision is made on every render (lot 0d; see provider-lifecycle.test.tsx);
 * - `<I18nClientOptions>` above the outermost provider gives the browser instance `onError`,
 *   `plugins`, `loader`, `missing` — read once, when the instance is created — and a hook may
 *   compute them; the server's `fallbackLocale` and `formats` win;
 * - development warns ONCE when an `<I18nClientOptions>` is below an existing instance.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useI18n, type I18n, type I18nError, type Plugin } from "@comvi/react";
import type { Handover } from "@comvi/core/ssr";
import { I18nProvider as Boundary } from "../src/client/I18nProvider";
import { I18nClientOptions } from "../src/client/I18nClientOptions";

const payload = (locale: string, catalogs: Handover["catalogs"]): Handover => ({
  locale,
  timeZone: "UTC",
  serverNow: 0,
  catalogs,
});

/** Counts the browser instances created under it: `setup()` runs once per instance. */
const counter = () => {
  const made: I18n[] = [];
  const plugin: Plugin = { name: "count", setup: (i) => void made.push(i) };
  return { made, plugin };
};

/** Every component that renders it records the instance and locale it reads. */
const seen = new Map<string, [I18n, string]>();
function Probe({ id, ns = "default", k }: { id: string; ns?: string; k: string }) {
  const { t, i18n, locale } = useI18n(ns);
  seen.set(id, [i18n, locale]);
  return <p data-testid={id}>{`${locale}|${t(k)}`}</p>;
}

describe("a nested provider", () => {
  it("of the same locale joins the ancestor's instance and hands its catalogs into it", async () => {
    const { made, plugin } = counter();
    render(
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="layout" k="hi" />
          <Boundary payload={payload("en", { account: { en: { title: "Account" } } })}>
            <Probe id="page" ns="account" k="title" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>,
    );
    expect(screen.getByTestId("page").textContent).toBe("en|Account");
    expect(made).toHaveLength(1);
    expect(seen.get("page")![0]).toBe(seen.get("layout")![0]);
    // Published into the ancestor's instance at commit: the layout's subtree reads it too.
    await act(async () => {});
    expect(made[0].t("title", { ns: "account" } as never)).toBe("Account");
  });

  it("that joined uses the ancestor's options: its lazy namespace loads through the ancestor's loader", async () => {
    const loader = vi.fn(async (_l: string, ns: string) => ({ body: `lazy ${ns}` }));
    render(
      <I18nClientOptions loader={loader}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Boundary payload={payload("en", { account: { en: { title: "Account" } } })}>
            <Probe id="lazy" ns="lazy" k="body" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(screen.getByTestId("lazy").textContent).toBe("en|lazy lazy");
    expect(loader.mock.calls.map((c) => c.slice(0, 2))).toEqual([["en", "lazy"]]);
  });

  it("of another locale creates an instance of its own; the ancestor keeps its locale", async () => {
    const { made, plugin } = counter();
    render(
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="layout" k="hi" />
          <Boundary payload={payload("de", { default: { de: { hi: "Hallo" } } })}>
            <Probe id="mixed" k="hi" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(screen.getByTestId("layout").textContent).toBe("en|Hi");
    expect(screen.getByTestId("mixed").textContent).toBe("de|Hallo");
    expect(seen.get("mixed")![0]).not.toBe(seen.get("layout")![0]);
    expect(seen.get("mixed")![0].locale).toBe("de");
    // Plugins are the outermost provider's (lot 0e item 4): the isolated one has none.
    expect(made).toEqual([seen.get("layout")![0]]);
  });

  it("decides on every render (lot 0d): a later payload of another locale isolates it; the ancestor keeps its locale", async () => {
    const { made, plugin } = counter();
    const tree = (locale: string) => (
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } })}>
          <Boundary payload={payload(locale, { account: { [locale]: { title: locale } } })}>
            <Probe id="page" ns="account" k="title" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en"));
    await act(async () => {});
    const shared = seen.get("page")![0];
    await act(async () => rerender(tree("de")));
    // Joined at mount, isolated now: an instance of its own for the new locale; the shared one
    // stays, and keeps the only plugin registration (the outermost provider's, lot 0e item 4).
    expect(made).toEqual([shared]);
    expect(shared.locale).toBe("en");
    expect(screen.getByTestId("page").textContent).toBe("de|de");
    expect(seen.get("page")![0]).not.toBe(shared);
    expect(seen.get("page")![0].locale).toBe("de");
  });
});

describe("<I18nClientOptions>", () => {
  it("gives the browser instance its options; the server's fallbackLocale and formats win", async () => {
    const errors: string[] = [];
    let instance: I18n | undefined;
    const Read = () => ((instance = useI18n().i18n), null);
    render(
      <I18nClientOptions
        onError={(e: I18nError) => void errors.push(e.code)}
        missing={(key) => `?${key}`}
        {...({ fallbackLocale: "de" } as object)}
      >
        <Boundary
          payload={payload("uk", { default: { uk: {}, en: { hi: "Hi" } } })}
          settings={{ fallbackLocale: "en" }}
        >
          <Probe id="t" k="hi" />
          <Probe id="m" k="nope" />
          <Read />
        </Boundary>
      </I18nClientOptions>,
    );
    expect(screen.getByTestId("t").textContent).toBe("uk|Hi");
    expect(screen.getByTestId("m").textContent).toBe("uk|?nope");
    await act(async () => {});
    expect(errors).toContain("missing_key");
    expect(instance!.t("hi")).toBe("Hi");
  });

  it("reads its options once, when the instance is created: a later render changes nothing", async () => {
    const first = vi.fn((key: string) => `first:${key}`);
    const second = vi.fn((key: string) => `second:${key}`);
    const tree = (missing: (key: string) => string) => (
      <I18nClientOptions missing={missing}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Probe id="m" k="nope" />
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree(first));
    await act(async () => rerender(tree(second)));
    expect(screen.getByTestId("m").textContent).toBe("en|first:nope");
    expect(second).not.toHaveBeenCalled();
  });

  it("takes options a hook computed in the app's own client component", async () => {
    const Reporter = createContext<(e: I18nError) => void>(() => {});
    const codes: string[] = [];
    function Options({ children }: { children: ReactNode }) {
      const onError = useContext(Reporter);
      const [plugins] = useState<Plugin[]>([]);
      return (
        <I18nClientOptions onError={onError} plugins={plugins}>
          {children}
        </I18nClientOptions>
      );
    }
    render(
      <Reporter.Provider value={(e) => void codes.push(e.code)}>
        <Options>
          <Boundary payload={payload("en", { default: { en: {} } })}>
            <Probe id="m" k="nope" />
          </Boundary>
        </Options>
      </Reporter.Provider>,
    );
    await act(async () => {});
    expect(codes).toContain("missing_key");
  });

  it("warns once in development when it is below an existing instance, however often it renders", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tree = (n: number) => (
      <Boundary payload={payload("en", { default: { en: { hi: `Hi ${n}` } } })}>
        <I18nClientOptions onError={() => {}}>
          <Probe id="p" k="hi" />
        </I18nClientOptions>
        <I18nClientOptions onError={() => {}}>
          <Probe id="q" k="hi" />
        </I18nClientOptions>
      </Boundary>
    );
    const { rerender } = render(tree(1));
    await act(async () => rerender(tree(2)));
    const misplaced = warn.mock.calls.filter((c) => String(c[0]).includes("<I18nClientOptions>"));
    expect(misplaced).toHaveLength(1);
    expect(String(misplaced[0][0])).toMatch(/^\[@comvi\/next\] <I18nClientOptions> is inside/);
  });
});
