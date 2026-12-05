/**
 * NESTED handovers on one instance (lot 0d): the commits run outer first, so when payloads of
 * several handovers arrive in one commit the INNER one is written last and wins; alone, the later
 * payload wins. A `null` slot of a nested handover over a catalog the instance (or the outer
 * payload) holds changes nothing — in the render, on the server, and at commit.
 */
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { createI18n, I18nHandover, I18nProvider, useI18n, type I18nError } from "../src";
import type { HandoverCatalogs } from "../src/handover";
import { make, manualLoader, settle } from "./helpers";

function Probe({ id }: { id: string }) {
  const { t } = useI18n();
  return <p data-testid={id}>{t("hi")}</p>;
}
const text = (id: string) => screen.getByTestId(id).textContent;

describe("nested handovers", () => {
  const ui = (
    i: ReturnType<typeof createI18n>,
    outer: HandoverCatalogs,
    inner: HandoverCatalogs,
  ) => (
    <I18nProvider i18n={i}>
      <I18nHandover catalogs={outer}>
        <Probe id="outer" />
        <I18nHandover catalogs={inner}>
          <Probe id="inner" />
        </I18nHandover>
      </I18nHandover>
    </I18nProvider>
  );

  it("in one commit the inner payload wins, for the whole instance", async () => {
    const i = createI18n({ locale: "en" });
    const inner = { default: { en: { hi: "inner" } } };
    const { rerender } = render(ui(i, { default: { en: { hi: "outer" } } }, inner));
    await act(async () => {});
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["inner", "inner", "inner"]);
    // Both new together: the inner again.
    const inner2 = { default: { en: { hi: "inner2" } } };
    await act(async () => rerender(ui(i, { default: { en: { hi: "outer2" } } }, inner2)));
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["inner2", "inner2", "inner2"]);
    // The outer alone, later: the outer.
    await act(async () => rerender(ui(i, { default: { en: { hi: "outer3" } } }, inner2)));
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["outer3", "outer3", "outer3"]);
  });

  it("an <I18nProvider> of the SAME instance between two handovers keeps the chain: the inner wins (lot 0e item 9)", async () => {
    const i = createI18n({ locale: "en" });
    const tree = (outer: HandoverCatalogs, inner: HandoverCatalogs) => (
      <I18nProvider i18n={i}>
        <I18nHandover catalogs={outer}>
          <Probe id="outer" />
          <I18nProvider i18n={i}>
            <I18nHandover catalogs={inner}>
              <Probe id="inner" />
            </I18nHandover>
          </I18nProvider>
        </I18nHandover>
      </I18nProvider>
    );
    const { rerender } = render(
      tree({ default: { en: { hi: "outer" } } }, { default: { en: { hi: "inner" } } }),
    );
    await act(async () => {});
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["inner", "inner", "inner"]);
    await act(async () =>
      rerender(tree({ default: { en: { hi: "outer2" } } }, { default: { en: { hi: "inner2" } } })),
    );
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["inner2", "inner2", "inner2"]);
  });

  it("an <I18nProvider> of ANOTHER instance is an ownership boundary: the chain starts again", async () => {
    const a = createI18n({ locale: "en" });
    const b = createI18n({ locale: "en" });
    render(
      <I18nProvider i18n={a}>
        <I18nHandover catalogs={{ default: { en: { hi: "a" } } }}>
          <Probe id="outer" />
          <I18nProvider i18n={b}>
            <I18nHandover catalogs={{ default: { en: { hi: "b" } } }}>
              <Probe id="inner" />
            </I18nHandover>
          </I18nProvider>
        </I18nHandover>
      </I18nProvider>,
    );
    await act(async () => {});
    expect([text("outer"), text("inner"), a.t("hi"), b.t("hi")]).toEqual(["a", "b", "a", "b"]);
  });

  it("a stored commit calls the CURRENT outer one: P > C > G, then only G's payload changes (lot 0e item 13)", async () => {
    // `up` in the handover's memo dependencies. P receives a new payload object of the same
    // content: its view is the same state, so C's memo keeps its other inputs — without `up`
    // it keeps the commit of P's OLD payload. G's later commit calls it: P's old payload is
    // marked published, P's current one reads fresh again and is layered over everything the
    // instance publishes since (a saved edit here renders the payload's old text).
    const i = createI18n({ locale: "en", catalogs: { default: { en: { hi: "Hi" } } } });
    // C's payload is one object (a stable server snapshot, as the handover's contract asks).
    const c = { default: { en: { hi: "Hi" } } };
    const tree = (p: HandoverCatalogs, g: HandoverCatalogs) => (
      <I18nProvider i18n={i}>
        <I18nHandover catalogs={p}>
          <Probe id="p" />
          <I18nHandover catalogs={c}>
            <I18nHandover catalogs={g}>
              <Probe id="g" />
            </I18nHandover>
          </I18nHandover>
        </I18nHandover>
      </I18nProvider>
    );
    const p2 = { default: { en: { hi: "Hi" } } };
    const g1 = { page: { en: {} } };
    const { rerender } = render(tree({ default: { en: { hi: "Hi" } } }, g1));
    await act(async () => {});
    await act(async () => rerender(tree(p2, g1)));
    await act(async () => rerender(tree(p2, { page: { en: { x: "x" } } })));
    await act(async () => i.add("en", { hi: "Saved" }));
    expect([text("p"), text("g"), i.t("hi")]).toEqual(["Saved", "Saved", "Saved"]);
  });

  it("a nested `null` over a catalog in place keeps it (server render, client render, commit)", async () => {
    const codes: string[] = [];
    const make = () =>
      createI18n({
        locale: "en",
        catalogs: { default: { en: { hi: "Hi" } } },
        onError: (e: I18nError) => void codes.push(e.code),
      });
    const outer = { default: { en: { hi: "Hi" } } };
    const inner = { default: { en: null } };
    expect(renderToString(ui(make(), outer, inner))).toBe(
      '<p data-testid="outer">Hi</p><p data-testid="inner">Hi</p>',
    );
    const i = make();
    render(ui(i, outer, inner));
    expect([text("outer"), text("inner")]).toEqual(["Hi", "Hi"]);
    await act(async () => {});
    expect([text("outer"), text("inner"), i.t("hi")]).toEqual(["Hi", "Hi", "Hi"]);
    expect(codes.filter((c) => c === "load_failed")).toEqual([]);
  });

  it("hydration: a nested `null` over the OUTER payload's catalog (the instance holds another text) hydrates the outer text; nothing recovers, nothing loads (lot 0e item 13)", async () => {
    const loader = vi.fn(async () => ({ hi: "Loaded" }));
    const make = () =>
      createI18n({
        locale: "en",
        catalogs: { default: { en: { hi: "Initial" } } },
        loader,
        onError: () => {},
      });
    const outer = { default: { en: { hi: "Outer" } } };
    const inner = { default: { en: null } };
    const html = renderToString(ui(make(), outer, inner));
    expect(html).toBe('<p data-testid="outer">Outer</p><p data-testid="inner">Outer</p>');
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const recovered: unknown[] = [];
    const i = make();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, ui(i, outer, inner), {
        onRecoverableError: (e) => void recovered.push(e),
      });
    });
    await act(async () => {});
    expect(recovered).toEqual([]);
    expect(container.innerHTML).toBe(html);
    // Published: the outer payload's catalog, kept under the nested `null`; nothing requested.
    expect(i.t("hi")).toBe("Outer");
    expect(loader).toHaveBeenCalledTimes(0);
    act(() => root.unmount());
    container.remove();
  });

  it("a top-level `null` still fails the pair (unchanged)", async () => {
    const i = createI18n({
      locale: "en",
      catalogs: { default: { en: { hi: "Hi" } } },
      onError: () => {},
    });
    render(
      <I18nProvider i18n={i}>
        <I18nHandover catalogs={{ default: { en: null } }}>
          <Probe id="top" />
        </I18nHandover>
      </I18nProvider>,
    );
    await act(async () => {});
    expect([text("top"), i.t("hi")]).toEqual(["hi", "hi"]);
  });

  it("the outer handover's switch does not ask again for a pair a nested payload of the same commit carries as null", async () => {
    const l = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "en",
      namespaces: ["shop"],
      messages: { en: { hi: "Hi" } },
      catalogs: { shop: { en: { x: "Shop" } } },
      loader: l.load,
    });
    const Shop = () => <p data-testid="shop">{useI18n("shop").t("x")}</p>;
    render(
      <I18nProvider i18n={i18n}>
        <I18nHandover locale="de" catalogs={{ default: { de: { hi: "Hallo" } } }}>
          <Probe id="hi" />
          <I18nHandover catalogs={{ shop: { de: null } }}>
            <Shop />
          </I18nHandover>
        </I18nHandover>
      </I18nProvider>,
    );
    await settle();
    expect(l.requested).not.toContain("de:shop");
    expect(i18n.locale).toBe("de");
    // The shop renders the fallback the server rendered for its failed pair.
    expect([text("hi"), text("shop")]).toEqual(["Hallo", "Shop"]);
  });
});
