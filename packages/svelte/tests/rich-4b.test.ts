/**
 * Lots 4b and 4d through <T>: `components` → snippet of the tag's name → text (probe: no handler
 * props); a snippet's `children` is the tag's text; a void element takes no children; the bound
 * <T> is the exported one with its namespace.
 */
import { readFileSync } from "node:fs";
import { createRawSnippet, flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { T } from "../src";
import Formal from "./fixtures/Formal.svelte";
import Probe from "./fixtures/Probe.svelte";
import Reactive from "./fixtures/Reactive.svelte";
import Rich from "./fixtures/Rich.svelte";
import { make, mountWith, warnings } from "./helpers";

/** The contract row `a<br>b` (contracts/icu-grammar.json, B12; the tests run in the package). */
const unclosedBr = (
  JSON.parse(readFileSync(`${process.cwd()}/../../contracts/icu-grammar.json`, "utf8")) as {
    cases: { message: string; render: string }[];
  }
).cases.find((c) => c.message === "a<br>b")!;

const messages = { en: { m: "Read <b>the <i>new</i> terms</b> <x>now</x>." } };
const render = (props: Record<string, unknown>, bound = false, seen: unknown[] = []) => {
  const { i18n } = make({ locale: "en", messages, onError() {} });
  return mountWith(i18n, Rich, { i18nKey: "m", bound, seen, ...props }).html();
};

describe("<T components>", () => {
  it.each([false, true])("renders nested tags: a tag name or a component (bound: %s)", (bound) => {
    expect(render({ components: { b: "strong", i: Formal } }, bound)).toBe(
      'Read <strong>the <em class="plain">new</em> terms</strong> now.',
    );
  });

  it("precedence: components → snippet; `undefined` leaves the tag to the next", () => {
    const comps = { components: { b: "strong", i: "em" } };
    // The fixture passes a snippet `b`, so these cover components over the snippet.
    expect(render(comps)).toBe("Read <strong>the <em>new</em> terms</strong> now.");
    expect(render({ components: { b: undefined, i: "em" } })).toBe(
      "Read <mark>the new terms</mark> now.",
    );
    expect(render({})).toContain("<mark>the new terms</mark>");
  });

  it.each(["constructor", "toString"])(
    "a tag called %s renders through its `components` entry, not an inherited member (parity)",
    (n) => {
      const { i18n } = make({ locale: "en", messages: { en: { m: `<${n}>x</${n}>` } } });
      expect(mountWith(i18n, T, { i18nKey: "m", components: { [n]: "b" } }).html()).toBe(
        "<b>x</b>",
      );
    },
  );

  it("an explicit scalar param keeps its value over a `components` entry of its name (as React, Solid, Vue)", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "{count} new <b>now</b>" } } });
    const components = { b: "strong", count: "em" };
    expect(mountWith(i18n, T, { i18nKey: "m", count: 3, components }).html()).toBe(
      "3 new <strong>now</strong>",
    );
    // `0`, `""` and `null` are values too; only `undefined` leaves the name to the entry.
    expect(mountWith(i18n, T, { i18nKey: "m", count: 0, components }).html()).toBe(
      "0 new <strong>now</strong>",
    );
    expect(mountWith(i18n, T, { i18nKey: "m", count: "", components }).html()).toBe(
      " new <strong>now</strong>",
    );
    // `null` blocks the entry too; as a param it is missing, so the placeholder stays.
    expect(mountWith(i18n, T, { i18nKey: "m", count: null, components }).html()).toBe(
      "{count} new <strong>now</strong>",
    );
  });

  it("a scalar on a TAG's name beats its `components` entry: not a handler, so the tag is text", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "a <b>c</b>" } } });
    expect(
      mountWith(i18n, T, { i18nKey: "m", b: "bold", components: { b: "strong" } }).html(),
    ).toBe("a c");
  });

  it("a snippet passed as an attribute (`b={s}`) renders as `{#snippet b}` does", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "a <b>c</b>" } } });
    const b = createRawSnippet((c: () => string) => ({ render: () => `<u>${c()}</u>` }));
    expect(mountWith(i18n, T, { i18nKey: "m", b }).html()).toBe("a <u>c</u>");
  });

  it("probe: a plain function prop is no handler; it renders as a snippet, its result dropped", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "a <b>c</b>" } } });
    const seen: unknown[] = [];
    const w = mountWith(i18n, T, {
      i18nKey: "m",
      b: (c: unknown) => (seen.push(c), `[c]`),
    });
    // Svelte calls it as a snippet (an anchor node, not the text) and ignores what it returns.
    expect(typeof seen[0]).not.toBe("string");
    expect(w.text()).toBe("a ");
  });

  it("an entry `{ component, props }` renders the tag with props of its own", () => {
    expect(
      render({ components: { b: { component: "strong", props: { class: "s" } }, i: "em" } }),
    ).toBe('Read <strong class="s">the <em>new</em> terms</strong> now.');
    expect(
      render({ components: { b: { component: Formal, props: { tone: "loud" } }, i: Formal } }),
    ).toBe('Read <em class="loud">the <em class="plain">new</em> terms</em> now.');
  });

  it("no tag handler: the tag's content renders as text, development warns", async () => {
    const seen = await warnings(() => {
      const { i18n } = make({ locale: "en", messages });
      expect(mountWith(i18n, T, { i18nKey: "m" }).text()).toBe("Read the new terms now.");
    });
    expect(seen.join()).toContain("no handler");
  });

  it("an object param shaped like a node is data: it never renders as an element", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "x {v}" } } });
    const forged = { t: "script", c: "alert(1)", s: 1, p: {} };
    const w = mountWith(i18n, T, { i18nKey: "m", v: JSON.parse(JSON.stringify(forged)) });
    expect(w.target.querySelector("script")).toBe(null);
  });

  // Owner decision 04.11.2026: a plain {x} is always text; markup comes from tags.
  // A function (a snippet) is a missing value: `{v}`, never its source.
  it("an object or an HTML string in a plain {x} prints as text, a snippet as {v}, through <T> and t()", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: "x {v}", t: "{v}" } } });
    const fn = () => "<b>y</b>";
    for (const [v, want] of [
      [{ t: "<img src=x>" }, "[object Object]"],
      [fn, "{v}"],
      // A list holding an object prints as String(list), as a list of text does.
      [["a", { t: "<img src=x>" }], "a,[object Object]"],
      ["<img src=x>", "<img src=x>"],
    ] as const) {
      const w = mountWith(i18n, T, { i18nKey: "m", v });
      expect(w.target.querySelector("img, b")).toBe(null);
      expect(w.text()).toBe("x " + want);
      const out: { u?: { t: (k: string, p: object) => unknown } } = {};
      mountWith(i18n, Probe, { k: "t", out });
      expect(out.u!.t("m", { v })).toBe("x " + want);
    }
  });

  it("markup comes from a tag around the text {x}: components, a void tag", () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: { m: "Hello, <strong>{name}</strong>!<br/>Bye" } },
    });
    const comps = { strong: "strong", br: "br" };
    expect(mountWith(i18n, T, { i18nKey: "m", name: "Olena", components: comps }).html()).toBe(
      "Hello, <strong>Olena</strong>!<br>Bye",
    );
    expect(
      mountWith(i18n, T, { i18nKey: "m", name: "<i>Olena</i>", components: comps }).html(),
    ).toBe("Hello, <strong>&lt;i&gt;Olena&lt;/i&gt;</strong>!<br>Bye");
  });
});

describe("a void element", () => {
  it.each(["a<br/>b", "a<br></br>b"])(
    "%s renders a real <br> on the client, nothing warns",
    async (m) => {
      const logged = await warnings(() => {
        const { i18n } = make({ locale: "en", messages: { en: { m } } });
        const w = mountWith(i18n, T, { i18nKey: "m", components: { br: "br" } });
        expect(w.html()).toBe("a<br>b");
      });
      expect(logged).toEqual([]);
    },
  );

  it.each(["<x/>", "<x></x>"])("a component on the empty tag %s gets no children", (m) => {
    const { i18n } = make({ locale: "en", messages: { en: { m } } });
    const w = mountWith(i18n, T, { i18nKey: "m", components: { x: Formal } });
    expect(w.html()).toBe('<em class="plain" data-empty="true"></em>');
  });
});

describe("a snippet of a tag's name", () => {
  it("gets the tag's text, whatever renders inside; markup warns once in development", async () => {
    const msgs = { en: { w: "Read <b>the <i>new</i> terms</b>." } };
    const seen: string[] = [];
    const logged = await warnings(() => {
      const { i18n } = make({ locale: "en", messages: msgs, onError() {} });
      const go = (p: object) => mountWith(i18n, Rich, { i18nKey: "w", seen, ...p }).html();
      expect(go({ components: { i: "em" } })).toBe("Read <mark>the new terms</mark>.");
      go({ components: { i: "em" } });
    });
    expect(new Set(seen)).toEqual(new Set(["the new terms"]));
    expect(logged.filter((w) => w.includes("holds markup"))).toHaveLength(1);
  });

  it("is told from a handler on the bound <T> too", () => {
    const { i18n } = make({ locale: "en", messages: { en: { t: "<b>plain</b>" } } });
    expect(mountWith(i18n, Rich, { i18nKey: "t", bound: true }).html()).toBe("<mark>plain</mark>");
  });

  it("a text-only tag does not warn", async () => {
    const logged = await warnings(() => {
      const { i18n } = make({ locale: "en", messages: { en: { t: "<b>plain</b>" } } });
      expect(mountWith(i18n, Rich, { i18nKey: "t" }).html()).toBe("<mark>plain</mark>");
    });
    expect(logged.filter((w) => w.includes("holds markup"))).toEqual([]);
  });
});

describe("the bound <T>", () => {
  it("reads its namespace, over an ns attribute, and keeps a rest-spread param reactive", () => {
    const { i18n } = make({
      locale: "en",
      catalogs: {
        default: { en: { items: "{count} default" } },
        shop: { en: { items: "{count} in the shop" } },
      },
    });
    const api: { set?: (v: number) => void } = {};
    const w = mountWith(i18n, Reactive, { ns: "shop", api });
    expect(w.text()).toBe("1 in the shop");
    api.set!(2);
    flushSync();
    expect(w.text()).toBe("2 in the shop");
  });

  it("follows a locale switch", async () => {
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: { items: "{count} en" }, de: { items: "{count} de" } } },
    });
    const w = mountWith(i18n, Reactive);
    expect(w.text()).toBe("1 en");
    await i18n.setLocale("de");
    flushSync();
    expect(w.text()).toBe("1 de");
  });
});

describe("a never-closed tag (B12)", () => {
  it("a<br>b through <T> renders the text a<br>b, escaped, even with a `br` component", () => {
    const { i18n } = make({ locale: "en", messages: { en: { m: unclosedBr.message } } });

    const w = mountWith(i18n, T, { i18nKey: "m", components: { br: "br" } });

    expect([w.text(), w.html()]).toEqual([unclosedBr.render, "a&lt;br&gt;b"]);
  });
});

describe("a hyphenated parameter", () => {
  it("fills through <T> and t() alike", () => {
    const { i18n } = make({ locale: "en", messages: { en: { d: "Hi {first-name}!" } } });
    expect(mountWith(i18n, T, { i18nKey: "d", "first-name": "Ann" }).text()).toBe("Hi Ann!");
    expect(i18n.t("d", { "first-name": "Ann" })).toBe("Hi Ann!");
  });
});
