/**
 * The payload boundary the server `<I18nProvider>` renders (lot 6a, brief §3, C2; internal
 * since lot 0a): the instance is created once from `{ ...browserOptions, ...settings, ...payload }` (data → instance → gate → content), a failed
 * slot stays failed, and a later payload of the same mount reaches the instance through
 * `<I18nHandover>`.
 */
import { readFileSync } from "node:fs";
import { useState, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { T, useI18n } from "@comvi/react";
import type { Handover } from "@comvi/core/ssr";
import type { I18nOptions } from "@comvi/react";
import { I18nProvider as Boundary, type BoundaryProps } from "../src/client/I18nProvider";
import { I18nClientOptions } from "../src/client/I18nClientOptions";

/**
 * The boundary as an app reaches it: the server's settings (`fallbackLocale`, `formats`) as
 * data, the browser options (`loader`, `onError`) from an `<I18nClientOptions>` above.
 */
const I18nProvider = ({
  options: { fallbackLocale, formats, ...browser } = {},
  ...props
}: Omit<BoundaryProps, "settings"> & {
  options?: Pick<I18nOptions, "fallbackLocale" | "formats" | "loader" | "onError">;
}) => (
  <I18nClientOptions {...browser}>
    <Boundary
      {...props}
      settings={{
        ...(fallbackLocale !== undefined && { fallbackLocale }),
        ...(formats !== undefined && { formats }),
      }}
    />
  </I18nClientOptions>
);

/** The contract row `a<br>b` (contracts/icu-grammar.json, B12; the tests run in the package). */
const unclosedBr = (
  JSON.parse(readFileSync(`${process.cwd()}/../../contracts/icu-grammar.json`, "utf8")) as {
    cases: { message: string; render: string }[];
  }
).cases.find((c) => c.message === "a<br>b")!;

const payload = (locale: string, catalogs: Handover["catalogs"]): Handover => ({
  locale,
  timeZone: "UTC",
  serverNow: 0,
  catalogs,
});

function Probe({ ns = "default", k }: { ns?: string; k: string }) {
  const { t, isReady, isFetching, locale } = useI18n(ns);
  return (
    <p data-testid={`${ns}:${k}`} data-ready={String(isReady)} data-loading={String(isFetching)}>
      {locale}|{t(k)}
    </p>
  );
}

describe("the payload boundary of the server <I18nProvider>", () => {
  it("renders the payload on the first render and asks the loader for nothing", async () => {
    const loader = vi.fn(async () => ({}));
    render(
      <I18nProvider
        payload={payload("uk", { default: { uk: { hi: "Привіт" }, en: { hi: "Hi" } } })}
        options={{ fallbackLocale: "en", loader }}
      >
        <Probe k="hi" />
      </I18nProvider>,
    );
    expect(screen.getByTestId("default:hi").textContent).toBe("uk|Привіт");
    await act(async () => {});
    expect(loader).not.toHaveBeenCalled();
  });

  it("a slot the server failed stays failed: the fallback renders and the loader is not asked", async () => {
    const loader = vi.fn(async () => ({ title: "x" }));
    render(
      <I18nProvider
        payload={payload("uk", { admin: { uk: null, en: { title: "Admin" } } })}
        options={{ fallbackLocale: "en", loader }}
      >
        <Probe ns="admin" k="title" />
      </I18nProvider>,
    );
    const el = screen.getByTestId("admin:title");
    expect(el.textContent).toBe("uk|Admin");
    expect(el.dataset.loading).toBe("false");
    await act(async () => {});
    expect(loader.mock.calls.filter((c) => (c as unknown[])[1] === "admin")).toEqual([]);
  });

  it("a later payload of the same mount renders at once and reaches the instance at commit", async () => {
    const first = payload("uk", { admin: { uk: null, en: { title: "Admin" } } });
    const tree = (p: Handover) => (
      <I18nProvider payload={p} options={{ fallbackLocale: "en" }}>
        <Probe ns="admin" k="title" />
      </I18nProvider>
    );
    const { rerender } = render(tree(first));
    expect(screen.getByTestId("admin:title").textContent).toBe("uk|Admin");
    // router.refresh(): the server loaded uk this time.
    await act(async () =>
      rerender(tree(payload("uk", { admin: { uk: { title: "Адмін" }, en: { title: "Admin" } } }))),
    );
    expect(screen.getByTestId("admin:title").textContent).toBe("uk|Адмін");
  });

  it("a payload of another locale switches the instance it created", async () => {
    const cats = { default: { uk: { hi: "Привіт" }, de: { hi: "Hallo" } } };
    const tree = (l: string) => (
      <I18nProvider payload={payload(l, cats)}>
        <Probe k="hi" />
      </I18nProvider>
    );
    const { rerender } = render(tree("uk"));
    await act(async () => rerender(tree("de")));
    expect(screen.getByTestId("default:hi").textContent).toBe("de|Hallo");
  });
});

describe("a payload's namespace and locale names are own keys (review of lot 6a)", () => {
  it("__proto__ and constructor namespaces leave Object.prototype alone and are handed over", async () => {
    const catalogs = JSON.parse(
      '{"__proto__":{"en":{"p":"Proto"}},"constructor":{"en":{"c":"Ctor"}},"default":{"en":{"hi":"Hi"}}}',
    ) as Handover["catalogs"];
    const tree = (p: Handover) => (
      <I18nProvider payload={p}>
        <Probe ns="__proto__" k="p" />
        <Probe ns="constructor" k="c" />
      </I18nProvider>
    );
    // A later payload of the same mount goes through the non-null filter.
    const { rerender } = render(tree(payload("en", { default: { en: { hi: "Hi" } } })));
    await act(async () => rerender(tree(payload("en", catalogs))));
    expect(Object.prototype).not.toHaveProperty("en");
    expect(({} as Record<string, unknown>).en).toBeUndefined();
    expect(screen.getByTestId("__proto__:p").textContent).toBe("en|Proto");
    expect(screen.getByTestId("constructor:c").textContent).toBe("en|Ctor");
  });
});

describe("a later payload means what the first one meant (lot 6a, owner decision)", () => {
  function Counter({ ns }: { ns: string }) {
    const { t, isFetching } = useI18n(ns);
    const [n, setN] = useState(0);
    return (
      <button data-testid="counter" data-loading={String(isFetching)} onClick={() => setN(n + 1)}>
        {t("title")}|{n}
      </button>
    );
  }
  const tree = (p: Handover, ns: string, loader?: (l: string, n: string) => Promise<{}>) => (
    <I18nProvider payload={p} options={{ fallbackLocale: "en", loader }}>
      <Counter ns={ns} />
    </I18nProvider>
  );

  it("a catalog that loaded, then failed on router.refresh(): the server's fallback, state kept", async () => {
    const loader = vi.fn(async (_l: string, _n: string) => ({ title: "x" }));
    const ok = payload("uk", { admin: { uk: { title: "Адмін" }, en: { title: "Admin" } } });
    const { rerender } = render(tree(ok, "admin", loader));
    expect(screen.getByTestId("counter").textContent).toBe("Адмін|0");
    fireEvent.click(screen.getByTestId("counter"));
    await act(async () =>
      rerender(
        tree(payload("uk", { admin: { uk: null, en: { title: "Admin" } } }), "admin", loader),
      ),
    );
    expect(screen.getByTestId("counter").textContent).toBe("Admin|1");
    await act(async () => {});
    expect(loader.mock.calls.filter((c) => c[1] === "admin")).toEqual([]);
  });

  it("a namespace first handed over as null in a later payload: no request until a retry", async () => {
    const loader = vi.fn(async (_l: string, _n: string) => ({ title: "Адмін" }));
    const first = payload("uk", { default: { uk: {}, en: {} } });
    const { rerender } = render(tree(first, "default", loader));
    await act(async () =>
      rerender(
        tree(
          payload("uk", {
            default: { uk: {}, en: {} },
            admin: { uk: null, en: { title: "Admin" } },
          }),
          "admin",
          loader,
        ),
      ),
    );
    expect(screen.getByTestId("counter").textContent).toBe("Admin|0");
    await act(async () => {});
    expect(loader.mock.calls.filter((c) => c[1] === "admin")).toEqual([]);
  });
});

describe("a repeated successful payload (lot 6a audit, finding 2)", () => {
  it("a key the server no longer has renders missing on the client too", async () => {
    const tree = (p: Handover) => (
      <I18nProvider payload={p}>
        <Probe k="b" />
      </I18nProvider>
    );
    const { rerender } = render(tree(payload("en", { default: { en: { a: "A", b: "B" } } })));
    expect(screen.getByTestId("default:b").textContent).toBe("en|B");
    await act(async () => rerender(tree(payload("en", { default: { en: { a: "A" } } }))));
    expect(screen.getByTestId("default:b").textContent).toBe("en|b");
  });
});

describe("explicit params and rich text through payloads (defaultParams removed, owner decision 2026-11-11)", () => {
  it("rich text: a handler in the translation's params or `components`; a later payload's text renders at once, state kept", async () => {
    function Rich() {
      const { t } = useI18n();
      const [n, setN] = useState(0);
      return (
        <p data-testid="rich" onClick={() => setN(n + 1)}>
          {t("r", { v: "one", b: (c) => <b>{c}</b> }) as ReactNode}|
          <T i18nKey="r" v="two" components={{ b: "strong" }} />|{n}
        </p>
      );
    }
    const ui = (r: string) => (
      <I18nProvider payload={payload("en", { default: { en: { r } } })}>
        <Rich />
      </I18nProvider>
    );
    const { rerender } = render(ui("<b>{v}</b>"));
    const rich = () => screen.getByTestId("rich").innerHTML;
    expect(rich()).toBe("<b>one</b>|<strong>two</strong>|0");
    fireEvent.click(screen.getByTestId("rich"));
    await act(async () => rerender(ui("<b>{v}!</b>")));
    expect(rich()).toBe("<b>one!</b>|<strong>two!</strong>|1");
  });

  it("hydrates the server's text with an explicit param: no mismatch", async () => {
    const Show = () => <p>{useI18n().t("hi", { brand: "Comvi" }) as string}</p>;
    const ui = () => (
      <I18nProvider payload={payload("en", { default: { en: { hi: "Welcome to {brand}" } } })}>
        <Show />
      </I18nProvider>
    );
    const html = renderToString(ui());
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.append(el);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(el, ui(), { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    expect(el.textContent).toBe("Welcome to Comvi");
  });

  it("a component mounted with a later payload captures that payload's text in its render", async () => {
    const captured: string[] = [];
    function Draft() {
      const { t } = useI18n();
      const [draft] = useState(() => t("welcome", { brand: "B" }) as string);
      captured.push(draft);
      return <p data-testid="draft">{draft}</p>;
    }
    const tree = (welcome: string, draft: boolean) => (
      <I18nProvider payload={payload("en", { default: { en: { welcome } } })}>
        {draft && <Draft />}
      </I18nProvider>
    );
    const { rerender } = render(tree("Welcome to {brand}", false));
    await act(async () => rerender(tree("Hello from {brand}", true)));
    expect(captured[0]).toBe("Hello from B");
  });
});

describe("hydration with a `null` slot through the provider (the ordinary readiness template)", () => {
  const branch = ({ t, isReady, isFetching }: ReturnType<typeof useI18n>) =>
    isReady ? <p>{t("title")}</p> : isFetching ? <i>loading</i> : <b>unavailable</b>;
  const TplDefault = () => branch(useI18n());
  const TplNs = ({ ns }: { ns: string }) => branch(useI18n(ns));

  // Pinning: the browser instance is created from the payload, so the server HTML of the Client
  // Component and the hydration render read the same failed pair.
  it.each([
    ["useI18n()", "default", undefined],
    ["useI18n(ns)", "admin", "admin"],
  ])(
    "%s, no catalog at all, a client loader: same branch, no warning, no request",
    async (_, ns, arg) => {
      // The layout's `default` is in the payload too, so nothing loads at creation.
      const p = payload("uk", { default: { uk: {}, en: {} }, [ns]: { uk: null, en: null } });
      const loader = vi.fn(async () => ({ title: "x" }));
      const ui = () => (
        <I18nProvider payload={p} options={{ fallbackLocale: "en", loader, onError: () => {} }}>
          {arg ? <TplNs ns={arg} /> : <TplDefault />}
        </I18nProvider>
      );
      const html = renderToString(ui());
      expect(html).toBe("<b>unavailable</b>");
      const el = document.createElement("div");
      el.innerHTML = html;
      document.body.append(el);
      const errors: unknown[] = [];
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      let root: { unmount(): void } | undefined;
      await act(async () => {
        root = hydrateRoot(el, ui(), { onRecoverableError: (e) => errors.push(e) });
      });
      await act(async () => {});
      expect(errors).toEqual([]);
      expect(err).not.toHaveBeenCalled();
      err.mockRestore();
      expect(el.innerHTML).toBe("<b>unavailable</b>");
      expect(loader).not.toHaveBeenCalled();
      root!.unmount();
      el.remove();
    },
  );
});

describe("the payload is the server snapshot: an explicit retry after a hydration with a `null` slot (owner, 2026-11-11)", () => {
  it("ordinary re-renders (the retry's publication, a parent state change) keep the retry; a new payload fails the pair again", async () => {
    const gates: (() => void)[] = [];
    const loader = vi.fn(
      (_l: string, _n: string) =>
        new Promise<Record<string, string>>((ok) => gates.push(() => ok({ title: "Admin" }))),
    );
    const first = payload("en", { default: { en: {} }, admin: { en: null } });
    let retry!: () => Promise<Error | undefined>;
    function Tpl() {
      const { t, isReady, isFetching, i18n } = useI18n("admin");
      retry = () => i18n.load("admin");
      return isReady ? <p>{t("title")}</p> : isFetching ? <i>loading</i> : <b>unavailable</b>;
    }
    let bump!: () => void;
    function Layout({ p }: { p: Handover }) {
      const [n, setN] = useState(0);
      bump = () => setN(n + 1);
      return (
        <I18nProvider payload={p} options={{ loader, onError: () => {} }}>
          <Tpl />
        </I18nProvider>
      );
    }
    const html = renderToString(<Layout p={first} />);
    expect(html).toBe("<b>unavailable</b>");
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.append(el);
    const errors: unknown[] = [];
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(el, <Layout p={first} />, { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    expect(loader).not.toHaveBeenCalled();
    let outcome = "";
    await act(async () => {
      void retry().then(
        () => (outcome = "resolved"),
        () => (outcome = "rejected"),
      );
    });
    expect(el.innerHTML).toBe("<i>loading</i>");
    await act(async () => bump());
    expect(el.innerHTML).toBe("<i>loading</i>");
    await act(async () => gates.splice(0).forEach((g) => g()));
    await act(async () => {});
    expect(outcome).toBe("resolved");
    expect(el.innerHTML).toBe("<p>Admin</p>");
    expect(loader).toHaveBeenCalledTimes(1);
    // `router.refresh()`: a new payload object in which the server failed the pair again.
    await act(async () =>
      root.render(<Layout p={payload("en", { default: { en: {} }, admin: { en: null } })} />),
    );
    expect(el.innerHTML).toBe("<b>unavailable</b>");
    root.unmount();
    el.remove();
  });
});

describe("a void element name with content through the client entry of @comvi/next (M3)", () => {
  const ui = (
    <I18nProvider payload={payload("en", { default: { en: { m: "Line 1<br>x</br>Line 2" } } })}>
      <T i18nKey="m" components={{ br: "br" }} />
    </I18nProvider>
  );

  it("renderToString → <br/>, then the content as a sibling", () => {
    const out = renderToString(ui);

    // `<!-- -->`: React's marker between two adjacent text nodes.
    expect(out).toBe("Line 1<br/>x<!-- -->Line 2");
  });

  it("the browser render → <br>, then the content", () => {
    const { container } = render(ui);

    expect(container.innerHTML).toBe("Line 1<br>xLine 2");
  });
});

describe("a never-closed tag through the payload boundary of @comvi/next (B12)", () => {
  it("a<br>b through <T> renders the text a<br>b, escaped, even with a `br` component", () => {
    const { container } = render(
      <I18nProvider payload={payload("en", { default: { en: { m: unclosedBr.message } } })}>
        <T i18nKey="m" components={{ br: "br" }} />
      </I18nProvider>,
    );

    expect([container.textContent, container.innerHTML]).toEqual([
      unclosedBr.render,
      "a&lt;br&gt;b",
    ]);
  });
});
