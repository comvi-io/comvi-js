/**
 * Lot 4b part B (owner brief 29.10): `<T components>` renders nested markup with the
 * precedence handler prop → `components` (a prop that is `undefined` does not override,
 * `null` does), and `t()` returns what its types say.
 */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider, T, useI18n } from "../src";
import { make } from "./helpers";

/** The contract row `a<br>b` (contracts/icu-grammar.json, B12; the tests run in the package). */
const unclosedBr = (
  JSON.parse(readFileSync(`${process.cwd()}/../../contracts/icu-grammar.json`, "utf8")) as {
    cases: { message: string; render: string }[];
  }
).cases.find((c) => c.message === "a<br>b")!;

describe("<T components> (lot 4b, R3-24 in React)", () => {
  const Italic = ({ children }: { children?: ReactNode }) => <i className="it">{children}</i>;
  const messages = { en: { m: "Read <b>the <i>new</i> terms</b> <x>now</x>." } };

  it("renders nested tags by name: an HTML tag name or a component, the content as children", () => {
    const { i18n } = make({ locale: "en", messages });
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ b: "strong", i: Italic }} />
      </I18nProvider>,
    );
    // `x` has neither a prop nor a component: its content renders as text.
    expect(container.innerHTML).toBe('Read <strong>the <i class="it">new</i> terms</strong> now.');
  });

  it("<br/> renders a real <br> through a handler, as the README shows", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "Line one<br/>Line two" } } });
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" br={() => <br />} />
      </I18nProvider>,
    );
    expect(container.querySelectorAll("br")).toHaveLength(1);
    expect(container.innerHTML).toBe("Line one<br>Line two");
  });

  it("an empty tag through components: a void element takes no children, on the client and the server", () => {
    const { i18n } = make({
      locale: "en",
      messages: {
        en: {
          br: "Line one<br/>Line two",
          closed: "Line one<br></br>Line two",
          hr: "A <hr/> here",
        },
      },
    });
    const components = {
      br: "br",
      hr: { component: "hr", props: { className: "x" } },
    };
    const cases = [
      ["br", "Line one<br>Line two", "Line one<br/>Line two"],
      ["closed", "Line one<br>Line two", "Line one<br/>Line two"],
      ["hr", 'A <hr class="x"> here', 'A <hr class="x"/> here'],
    ] as const;
    for (const [key, client, server] of cases) {
      const el = (
        <I18nProvider i18n={i18n}>
          <T i18nKey={key} components={components} />
        </I18nProvider>
      );
      expect(render(el).container.innerHTML).toBe(client);
      expect(renderToString(el)).toBe(server);
    }
  });

  it("an empty tag gives a component no children; a tag with content still gives them", () => {
    const seen: ReactNode[] = [];
    const Probe = ({ children }: { children?: ReactNode }) => {
      seen.push(children);
      return <i>{children}</i>;
    };
    const { i18n } = make({ locale: "en", messages: { en: { m: "<p/><p>x</p>" } } });
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ p: Probe }} />
      </I18nProvider>,
    );
    expect(container.innerHTML).toBe("<i></i><i>x</i>");
    expect(seen[0]).toBeUndefined();
    expect(seen[1]).not.toBeUndefined();
  });

  it("precedence: a handler prop, then components; an `undefined` prop does not override, `null` does", () => {
    const { i18n } = make({ locale: "en", messages, onError: () => {} });
    const html = (el: ReactNode) =>
      render(<I18nProvider i18n={i18n}>{el}</I18nProvider>).container.innerHTML;
    expect(
      html(
        <T i18nKey="m" components={{ b: "strong", i: "em" }} b={(c: ReactNode) => <u>{c}</u>} />,
      ),
    ).toBe("Read <u>the <em>new</em> terms</u> now.");
    expect(html(<T i18nKey="m" components={{ b: "strong", i: "em" }} b={undefined} />)).toBe(
      "Read <strong>the <em>new</em> terms</strong> now.",
    );
    // `null` is a value like any other: not a function, so the tag is unhandled (text).
    expect(html(<T i18nKey="m" components={{ b: "strong", i: "em" }} b={null} />)).toBe(
      "Read the <em>new</em> terms now.",
    );
  });

  it("a scalar param keeps its value over a `components` entry of its name (parity with Svelte, Solid, Vue)", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "{count} new <b>now</b>" } } });
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" count={3} components={{ b: "strong", count: "em" }} />
      </I18nProvider>,
    );
    expect(container.innerHTML).toBe("3 new <strong>now</strong>");
  });

  it.each(["constructor", "toString"])(
    "a tag called %s is a tag, not an inherited member (parity with Solid, Vue, Svelte)",
    (n) => {
      const { i18n } = make({ locale: "en", messages: { en: { m: `<${n}>x</${n}>` } } });
      const { container } = render(
        <I18nProvider i18n={i18n}>
          <T i18nKey="m" components={{ [n]: "b" }} />
        </I18nProvider>,
      );
      expect(container.innerHTML).toBe("<b>x</b>");
    },
  );

  it("an entry `{ component, props }` renders the tag with props of its own (R3-24)", () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: { m: "Read the <link>new <b>terms</b></link>." } },
    });
    const Link = ({ to, children }: { to: string; children?: ReactNode }) => (
      <a href={to}>{children}</a>
    );
    const html = (components: Record<string, unknown>) =>
      render(
        <I18nProvider i18n={i18n}>
          <T i18nKey="m" components={components as never} />
        </I18nProvider>,
      ).container.innerHTML;
    expect(html({ link: { component: "a", props: { href: "/terms" } }, b: "strong" })).toBe(
      'Read the <a href="/terms">new <strong>terms</strong></a>.',
    );
    expect(html({ link: { component: Link, props: { to: "/t" } }, b: "strong" })).toBe(
      'Read the <a href="/t">new <strong>terms</strong></a>.',
    );
  });

  it("a `components` entry that is `undefined` leaves the tag to the next source (text), no crash", () => {
    const { i18n } = make({ locale: "en", messages, onError: () => {} });
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ b: undefined as never, i: "em" }} />
      </I18nProvider>,
    );
    expect(container.innerHTML).toBe("Read the <em>new</em> terms now.");
  });

  it("the bound <T> takes components too; `components` is never a message param", () => {
    const { i18n } = make({
      locale: "en",
      catalogs: { shop: { en: { m: "<b>{components}</b>" } } },
      onError: () => {},
    });
    const Shop = () => {
      const { T: ShopT } = useI18n("shop");
      return <ShopT i18nKey="m" components={{ b: "strong" }} />;
    };
    const { container } = render(
      <I18nProvider i18n={i18n}>
        <Shop />
      </I18nProvider>,
    );
    expect(container.innerHTML).toBe("<strong>{components}</strong>");
  });

  it("a rich t() call returns an element, a text call a string (the honest types)", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "<b>x</b>", s: "Hi {n}" } } });
    let rich: unknown;
    let text: unknown;
    const Probe = () => {
      const { t } = useI18n();
      rich = t("m", { b: (c) => <b>{c}</b> });
      text = t("s", { n: 1 });
      return null;
    };
    render(
      <I18nProvider i18n={i18n}>
        <Probe />
      </I18nProvider>,
    );
    expect(typeof rich).toBe("object");
    expect(text).toBe("Hi 1");
  });
});

describe("a never-closed tag (B12)", () => {
  it("a<br>b through <T> renders the text a<br>b, escaped, even with a `br` component", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: unclosedBr.message } } });

    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ br: "br" }} />
      </I18nProvider>,
    );

    expect([container.textContent, container.innerHTML]).toEqual([
      unclosedBr.render,
      "a&lt;br&gt;b",
    ]);
  });
});

describe("the depth limit through <T> (B12)", () => {
  const Bold = ({ children }: { children?: ReactNode }) => <strong>{children}</strong>;
  const nested = (levels: number) => "<b>".repeat(levels) + "x" + "</b>".repeat(levels);

  it("200 nested closed tags render through a component handler, 200 elements deep", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: nested(200) } } });

    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ b: Bold }} />
      </I18nProvider>,
    );

    expect([container.querySelectorAll("strong").length, container.textContent]).toEqual([
      200,
      "x",
    ]);
  });

  it("201 render the key and report syntax", () => {
    const errors: string[] = [];
    const { i18n } = make({
      locale: "en",
      messages: { en: { m: nested(201) } },
      onError: (e) => errors.push(e.code),
    });

    const { container } = render(
      <I18nProvider i18n={i18n}>
        <T i18nKey="m" components={{ b: Bold }} />
      </I18nProvider>,
    );

    expect([container.innerHTML, errors[0]]).toEqual(["m", "syntax"]);
  });
});
