/**
 * <T i18nKey> and rich text through t() (design §3.4, R3-5, R3-11, R4-20). Ported by
 * meaning from the eight 0.7 `T*` files and tag-interpolation.test.tsx:
 *
 * - T.test / T.behavior: params as props, the key when missing, `ns` and `locale` props,
 *   the result of t() for the same call (≡);
 * - T.conversion / T.structural: rich parts render as a Fragment (no wrapper element), a
 *   handler gets the tag's children, a tag's element keeps a stable position, React logs no
 *   key warning (React 19);
 * - T-forged-node: a param that only LOOKS like a node renders as text; so does a real
 *   element (owner decision 04.11.2026: a plain `{x}` is always text, markup comes from tags);
 * - T-message-fuzz: <T> ≡ t() on generated messages (React-rendered text);
 * - T-handler-boundary: 0.8 has no per-tag error boundary — a throwing handler throws to
 *   the app's own boundary (one rule for every binding, no class component in the graph);
 * - T.allocation: 0.8 has no `components` map, so nothing is allocated for one; a call
 *   without function params passes the params object through untouched (no copy).
 *
 * Decisions (lot 1c, handover file): a handler returning `undefined`/`null` renders
 * nothing (React's own rule for a child), without a warning; a function passed as a plain
 * `{x}` is a missing value (`{x}`), never `String(fn)`, its source. `tags` are always on (R3-11): a tag without a handler renders its
 * children (development warns once per key and tag).
 */
import { isValidElement, type ReactNode } from "react";
import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createI18n, I18nProvider, T, useI18n, type I18n } from "../src";
import { reactWarnings } from "./helpers";

const mount = (i18n: I18n, ui: ReactNode) =>
  render(<I18nProvider i18n={i18n}>{ui}</I18nProvider>).container;

const en = (m: Record<string, string>) => createI18n({ locale: "en", messages: { en: m } });

describe("<T components> with br holding content (M3)", () => {
  const brI18n = () => en({ m: "Line 1<br>x</br>Line 2" });

  it.each([
    ["br", { br: "br" }, "Line 1<br/>xLine 2"],
    [
      "{ component: 'br' }",
      { br: { component: "br", props: { className: "n" } } },
      'Line 1<br class="n"/>xLine 2',
    ],
  ])(
    "a server render of %s with content → <br>, then its content as siblings",
    (_l, components, want) => {
      const out = renderToStaticMarkup(
        <I18nProvider i18n={brI18n()}>
          <T i18nKey="m" components={components} />
        </I18nProvider>,
      );

      expect(out).toBe(want);
    },
  );

  it("the client render of br with content → <br> then the content, no React error", async () => {
    let html = "";

    const warnings = await reactWarnings(() => {
      html = mount(brI18n(), <T i18nKey="m" components={{ br: "br" }} />).innerHTML;
    });

    expect(html).toBe("Line 1<br>xLine 2");
    expect(warnings).toEqual([]);
  });

  it("an empty br still renders the element alone", () => {
    const out = renderToStaticMarkup(
      <I18nProvider i18n={en({ m: "a<br/>b" })}>
        <T i18nKey="m" components={{ br: "br" }} />
      </I18nProvider>,
    );

    expect(out).toBe("a<br/>b");
  });

  // Owner decision 2026-12-09: `br` only. Another void element with content is unchanged:
  // React refuses its children and the render throws.
  it("another void element with content (img) → unchanged: React throws", () => {
    const render = () =>
      renderToStaticMarkup(
        <I18nProvider i18n={en({ m: "a<img>alt</img>b" })}>
          <T i18nKey="m" components={{ img: "img" }} />
        </I18nProvider>,
      );

    expect(render).toThrow("img is a self-closing tag");
  });
});

describe("<T i18nKey>", () => {
  it("renders the message with params passed as props", () => {
    const c = mount(en({ hi: "Hello, {name}!" }), <T i18nKey="hi" name="Ann" />);
    expect(c.innerHTML).toBe("Hello, Ann!");
  });

  it("renders the key when the translation is missing", () => {
    const c = mount(createI18n({ locale: "en", onError: () => {} }), <T i18nKey="nope" />);
    expect(c.textContent).toBe("nope");
  });

  it("reads the namespace of its `ns` prop and the locale of its `locale` prop", () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: { default: { en: { k: "en" }, de: { k: "de" } }, legal: { en: { k: "legal" } } },
    });
    const c = mount(
      i18n,
      <>
        <T i18nKey="k" ns="legal" />|<T i18nKey="k" locale="de" />
      </>,
    );
    expect(c.textContent).toBe("legal|de");
  });

  it("never takes the namespace of a useI18n(ns) above it (R3-5: no implicit ns)", () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: { default: { k: "default" } as never, shop: { en: { k: "shop" } } },
      messages: { en: { k: "default" } },
    });
    const Shop = () => {
      useI18n("shop");
      return <T i18nKey="k" />;
    };
    expect(mount(i18n, <Shop />).textContent).toBe("default");
  });

  it("is the same text as t() for the same call", () => {
    const i18n = en({ n: "{count, plural, one {# item} other {# items}} for <b>{who}</b>" });
    let viaT = "";
    const Probe = () => {
      const r = useI18n().t("n", { count: 3, who: "Ann", b: (c: ReactNode) => <b>{c}</b> });
      viaT = renderToStaticMarkup(<>{r}</>);
      return null;
    };
    mount(i18n, <Probe />);
    const c = mount(i18n, <T i18nKey="n" count={3} who="Ann" b={(c: ReactNode) => <b>{c}</b>} />);
    expect(c.innerHTML).toBe("3 items for <b>Ann</b>");
    expect(viaT).toBe(c.innerHTML);
  });
});

describe("rich text", () => {
  it("renders the parts as a Fragment: no wrapper element", () => {
    const c = mount(
      en({ terms: "Read the <link>terms</link>." }),
      <T i18nKey="terms" link={(c: ReactNode) => <a href="/terms">{c}</a>} />,
    );
    expect(c.innerHTML).toBe('Read the <a href="/terms">terms</a>.');
  });

  it("gives a handler its children as ONE node: nested and void tags, 0 key warnings", async () => {
    const i18n = en({ m: "<b>Bold <i><icon/> and {name}</i></b> then <two>2</two>" });
    const warnings = await reactWarnings(() => {
      const c = mount(
        i18n,
        <T
          i18nKey="m"
          b={(c: ReactNode) => <b>{c}</b>}
          i={(c: ReactNode) => <i>{c}</i>}
          icon={() => <svg />}
          two={(c: ReactNode) => <span>{c}</span>}
          name="Ann"
        />,
      );
      expect(c.innerHTML).toBe("<b>Bold <i><svg></svg> and Ann</i></b> then <span>2</span>");
    });
    expect(warnings.filter((w) => /key/i.test(w))).toEqual([]);
  });

  it("keeps a tag's element at a stable position: the DOM node survives a re-render", () => {
    const i18n = en({ m: "<a>A</a> then {b}" });
    const ui = (b: string) => (
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" a={(c: ReactNode) => <em id="a">{c}</em>} b={b} />
      </I18nProvider>
    );
    const view = render(ui("one"));
    const node = view.container.querySelector("#a");
    view.rerender(ui("two"));
    expect(view.container.querySelector("#a")).toBe(node);
    expect(view.container.textContent).toBe("A then two");
  });

  it("renders the children of a tag with no handler (development warns once)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const i18n = en({ m: "a <b>bold</b> word" });
    expect(mount(i18n, <T i18nKey="m" />).innerHTML).toBe("a bold word");
    expect(warn.mock.calls.flat().join(" ")).toMatch(/<b> in "m" has no handler/);
  });

  it("a handler returning undefined or null renders nothing, without a warning", async () => {
    const i18n = en({ m: "[<x>gone</x>][<y>gone</y>]" });
    const warnings = await reactWarnings(() => {
      const c = mount(i18n, <T i18nKey="m" x={() => undefined} y={() => null} />);
      expect(c.innerHTML).toBe("[][]");
    });
    expect(warnings).toEqual([]);
  });

  it("a function passed as a plain {x} → {fn}, never its source, with no React warning", async () => {
    const i18n = createI18n({ locale: "en", messages: { en: { m: "[{fn}]" } }, onError: () => {} });
    const fn = () => "SOURCE";
    const warnings = await reactWarnings(() => {
      expect(mount(i18n, <T i18nKey="m" fn={fn} />).textContent).toBe("[{fn}]");
    });
    expect(warnings).toEqual([]);
  });

  it("a throwing handler throws to the app's error boundary (no per-tag boundary in 0.8)", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const i18n = en({ m: "<x>boom</x>" });
    expect(() =>
      mount(
        i18n,
        <T
          i18nKey="m"
          x={() => {
            throw new Error("handler failed");
          }}
        />,
      ),
    ).toThrow("handler failed");
    err.mockRestore();
  });

  it("never mutates the caller's params when it wraps a handler", () => {
    const i18n = en({ m: "<x>a</x>{y}" });
    const x = (c: ReactNode) => <u>{c}</u>;
    const params = Object.freeze({ x, y: "!" });
    let out: unknown;
    const Probe = () => {
      out = useI18n().t("m", params);
      return null;
    };
    mount(i18n, <Probe />);
    expect(renderToStaticMarkup(<>{out}</>)).toBe("<u>a</u>!");
    expect(params.x).toBe(x);
  });
});

describe("inherited params (core parity)", () => {
  it("an inherited function is no tag handler, as in the core: only own params count", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { a: "<b>bold</b> {x}" } } });
    const handler = vi.fn((c: unknown) => c);
    const params = Object.assign(Object.create({ b: handler, x: "inherited" }), { y: 1 });
    // The core ignores inherited properties…
    expect(i18n.t("a", params)).toEqual("bold {x}");
    // …and so does the binding, which wraps own handlers only.
    let out: unknown;
    const Probe = () => {
      out = useI18n().t("a", params);
      return null;
    };
    render(
      <I18nProvider i18n={i18n}>
        <Probe />
      </I18nProvider>,
    );
    expect(handler).not.toHaveBeenCalled();
    expect(out).toBe("bold {x}");
  });
});

describe("params that only look like nodes (0.7 T-forged-node)", () => {
  it("a JSON-forged element shape never renders as an element: it prints as text", () => {
    // JSON cannot carry React's $$typeof symbol, so data from a request or a catalog can
    // never pass for an element; 0.8 has no node protocol of its own to forge (0.7 had one).
    const forged = JSON.parse(
      '{"$$typeof":"react.transitional.element","type":"script","props":{}}',
    );
    const c = mount(en({ m: "[{x}]" }), <T i18nKey="m" x={forged} />);
    expect(c.querySelector("script")).toBeNull();
    expect(c.textContent).toBe("[[object Object]]");
  });

  it("markup in a string param is text, not HTML", () => {
    const c = mount(en({ m: "[{x}]" }), <T i18nKey="m" x={'<img src=x onerror="alert(1)">'} />);
    expect(c.querySelector("img")).toBeNull();
    expect(c.textContent).toBe('[<img src=x onerror="alert(1)">]');
  });

  it("a real element in a plain {x} is not rendered as an element: it prints as text", () => {
    const c = mount(en({ m: "[{x}]" }), <T i18nKey="m" {...({ x: <kbd>K</kbd> } as object)} />);
    expect(c.querySelector("kbd")).toBeNull();
    expect(c.textContent).toBe("[[object Object]]");
  });

  it("markup comes from a tag around the text {x}: components or a handler", () => {
    const i18n = en({ m: "Hello, <strong>{name}</strong>!<br/>Bye" });
    const c = mount(
      i18n,
      <>
        <T i18nKey="m" name="Olena" components={{ strong: "strong" }} br={() => <br />} />|
        <T
          i18nKey="m"
          name="<i>Olena</i>"
          strong={(c: ReactNode) => <strong>{c}</strong>}
          br={() => <br />}
        />
      </>,
    );
    expect(c.innerHTML).toBe(
      "Hello, <strong>Olena</strong>!<br>Bye|Hello, <strong>&lt;i&gt;Olena&lt;/i&gt;</strong>!<br>Bye",
    );
  });

  it("t() returns an element for a rich message and a string otherwise", () => {
    let rich: unknown;
    let plain: unknown;
    let node: unknown;
    const Probe = () => {
      const { t } = useI18n();
      rich = t("r", { i: (c: ReactNode) => <i>{c}</i> });
      plain = t("p", { x: "s" });
      node = t("p", { x: <i /> } as never);
      return null;
    };
    mount(en({ r: "a<i>x</i>", p: "a{x}" }), <Probe />);
    expect(isValidElement(rich)).toBe(true);
    expect(plain).toBe("as");
    // An element in a plain {x} is text (04.11.2026): the call returns a string.
    expect(node).toBe("a[object Object]");
  });
});

/** A small deterministic generator (0.7 T-message-fuzz, React-rendered). */
const rng = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

describe("<T> ≡ t() on generated messages (0.7 T-message-fuzz)", () => {
  it("renders the same text through <T> and through t() for 200 generated messages", () => {
    const r = rng(7);
    const pick = <X,>(xs: X[]) => xs[Math.floor(r() * xs.length)];
    const pieces = ["a", " ", "{n}", "{w}", "<b>x</b>", "''", "'{'", "#", "}", "<i>{w}</i>"];
    for (let i = 0; i < 200; i++) {
      const msg = Array.from({ length: 1 + Math.floor(r() * 6) }, () => pick(pieces)).join("");
      const i18n = createI18n({ locale: "en", messages: { en: { m: msg } }, onError: () => {} });
      const params = {
        n: 5,
        w: "W",
        b: (c: ReactNode) => <b>{c}</b>,
        i: (c: ReactNode) => <i>{c}</i>,
      };
      let viaT = "";
      const Probe = () => {
        viaT = renderToStaticMarkup(<>{useI18n().t("m", params)}</>);
        return null;
      };
      mount(i18n, <Probe />);
      const viaComponent = renderToStaticMarkup(
        <I18nProvider i18n={i18n}>
          <T i18nKey="m" {...params} />
        </I18nProvider>,
      );
      expect([msg, viaComponent]).toEqual([msg, viaT]);
    }
    // Seconds of pure CPU: beside the other packages' suites on a CI runner it has passed 5 s.
  }, 60_000);
});

describe("a bound <T> never re-targets (lot K2 review)", () => {
  it('useI18n().T, useI18n("default").T and useI18n("shop").T read their own namespace whatever `ns` says', () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: { shop: { en: { title: "Shop" } }, default: { en: { title: "Default" } } },
    });
    type Loose = (p: { i18nKey: string; ns?: string }) => ReactNode;
    const App = () => {
      const Bare = useI18n().T as unknown as Loose;
      const Def = useI18n("default").T as unknown as Loose;
      const ShopT = useI18n("shop").T as unknown as Loose;
      return (
        <>
          <Bare i18nKey="title" ns="shop" />|<Def i18nKey="title" ns="shop" />|
          <ShopT i18nKey="title" ns="default" />
        </>
      );
    };
    expect(mount(i18n, <App />).textContent).toBe("Default|Default|Shop");
  });
});

describe("a hyphenated parameter", () => {
  it("fills through <T> and t() alike", () => {
    const i18n = en({ d: "Hi {first-name}!" });
    const c = mount(i18n, <T i18nKey="d" {...{ "first-name": "Ann" }} />);
    expect(c.textContent).toBe("Hi Ann!");
    expect(i18n.t("d", { "first-name": "Ann" })).toBe("Hi Ann!");
  });
});

describe("an ns prop on a bound <T> (development)", () => {
  it("warns once per (key, ns), naming the fix; the bound namespace still reads", () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi" } },
      catalogs: { shop: { en: { hi: "Shop" } } },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    function Probe() {
      const { T: Bound } = useI18n("shop");
      const B = Bound as never as (p: Record<string, unknown>) => ReactNode;
      return (
        <>
          <B i18nKey="hi" ns="default" />
          <B i18nKey="hi" ns="default" />
        </>
      );
    }
    const c = mount(i18n, <Probe />);
    expect(c.textContent).toBe("ShopShop");
    const ours = warn.mock.calls.filter((a) => String(a[0]).includes("bound <T>"));
    expect(ours).toHaveLength(1);
    expect(String(ours[0][0])).toContain('use the exported <T> or useI18n("default")');
    warn.mockRestore();
  });
});
