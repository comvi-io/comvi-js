/**
 * The second review round of the pathnames core (lot B1r2): one block per finding, each
 * seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  catchAllPattern,
  collectAlternates,
  compilePathnames,
  encodeSegment,
  extractLocaleFromPath,
  finishUrl,
  formatUrl,
  localeFreeSegment,
  localeOf,
  pathIn,
  splitLocalePrefix,
  stripLocalePrefix,
  validatePathnames,
  type LocalePrefixMode,
} from "../src/index";
import { prefixPath } from "./helpers/test-only";

describe("r2-1. a runtime locale never makes a URL leave the origin or add a dot segment", () => {
  const BASE = "https://app.test/de/page";
  const MODES: LocalePrefixMode[] = ["always", "as-needed", "never"];
  const LOCALES = ["", " ", "/", "//x", "\\", ".", "..", "%2F", "%2e", "\t", "fr+CA"];

  it.each(LOCALES)("locale %j: same origin, the path kept, every mode and operation", (locale) => {
    for (const localePrefix of MODES) {
      const routing = { defaultLocale: "en", localePrefix };
      for (const op of [0, 1, 2] as const) {
        for (const path of ["/docs", "/", "/a/b"]) {
          const url = new URL(finishUrl(routing, path, locale, { op }), BASE);
          expect(url.origin, `${localePrefix} op ${op} ${path}`).toBe("https://app.test");
          // the path survives: the prefix is at most one segment and no dot segment ate it
          expect(url.pathname.endsWith(path === "/" ? "" : path), url.pathname).toBe(true);
        }
      }
      const href = formatUrl(undefined, routing, "/docs", locale);
      expect(new URL(href, BASE).origin).toBe("https://app.test");
      expect(new URL(prefixPath("/docs", locale, "en", localePrefix), BASE).pathname).toMatch(
        /\/docs$/,
      );
    }
  });

  it("pinned: empty, whitespace and dot prefixes add no segment; another unknown code is one encoded segment", () => {
    const always = { defaultLocale: "en", localePrefix: "always" } as const;
    expect(finishUrl(always, "/docs", "")).toBe("/docs");
    expect(finishUrl(always, "/docs", "  ")).toBe("/docs");
    expect(finishUrl(always, "/docs", ".")).toBe("/docs");
    expect(finishUrl(always, "/docs", "..")).toBe("/docs");
    expect(finishUrl(always, "/", "")).toBe("/");
    expect(finishUrl(always, "/docs", "/")).toBe("/%2F/docs");
    expect(finishUrl(always, "/docs", "fr+CA")).toBe("/fr%2BCA/docs");
    expect(finishUrl(always, "/docs", "de")).toBe("/de/docs");
    expect(finishUrl(always, "/", "de")).toBe("/de");
  });
});

describe("r2-2. a literal must survive URL serialization unchanged except percent-encoding", () => {
  const LOC = ["en", "de", "fr"];
  const check = (map: object, unprefixed?: string[]) =>
    validatePathnames(map, LOC, "@comvi/next", { emptyRest: false, unprefixed });
  const code = (run: () => void) => {
    try {
      run();
    } catch (error) {
      return (error as { code?: string }).code ?? String(error);
    }
    return undefined;
  };
  /** What `new URL` does to the character inside a path segment. */
  const survives = (c: string) => {
    const path = "/a" + c + "b";
    try {
      return decodeURIComponent(new URL(path, "https://app.test").pathname) === path;
    } catch {
      return false;
    }
  };
  // Characters another code already owns: `%` (encoded), `?` `#` (query_or_hash), `/`,
  // `[` `]` (the grammar), `(` `)` `:` `*` `\` (reserved_char).
  const CHARS = [
    ..."ü п € 😀 ~ ' ! $ & + , ; = @ ^ | { } < > \" `".split(" "),
    "\u0000",
    "\u0009",
    "\u000A",
    "\u000D",
    "\u001F",
    "\u007F",
    "\u0080",
    "\u0085",
    "\u009F",
    " ",
    "\u00A0",
    "\u2028",
    "\u3000",
    "\uFEFF",
    "\uFFFD",
    "\uD800",
    "\uDC00",
    "\uD83D",
  ];
  /** Rejected though `new URL` keeps them: U+FFFD (a lone surrogate serializes to it), whitespace, C0/C1 controls. */
  // eslint-disable-next-line no-control-regex -- the control characters are the point
  const ALSO = (c: string) => c === "\uFFFD" || /[\s\u0000-\u001F\u007F-\u009F\uFEFF]/.test(c);

  it.each(CHARS)(
    "%j in a value: rejected (unsafe_char) iff it does not survive, or is in the extra set",
    (c) => {
      const expected = !survives(c) || ALSO(c) ? "unsafe_char" : undefined;
      expect(code(() => check({ "/a": { fr: `/x${c}y` } }))).toBe(expected);
    },
  );

  it("Codex's map: a lone surrogate and U+FFFD were two pages at one URL under never", () => {
    expect(code(() => check({ "/a": { fr: "/\uD800" }, "/b": { fr: "/\uFFFD" } }, LOC))).toBe(
      "unsafe_char",
    );
    expect(code(() => check({ "/a": { fr: "/\uD800" } }))).toBe("unsafe_char");
    expect(code(() => check({ "/\uD800": {} }))).toBe("unsafe_char");
  });

  it("encodeSegment does not keep an unencodable string silently", () => {
    expect(() => encodeSegment("\uD800")).toThrow(URIError);
    expect(encodeSegment("ü")).toBe("%C3%BC");
    expect(encodeSegment("%c3%bc")).toBe("%C3%BC");
  });
});

describe("r2-5. the locale prefix is recognized in any case and answered in the configured case", () => {
  const LOC = ["en", "de", "pt-BR"];

  it("the prefix parse returns the configured spelling", () => {
    expect(splitLocalePrefix("/DE/x", LOC)).toEqual({ locale: "de", rest: "/x" });
    expect(splitLocalePrefix("/pt-br", LOC)).toEqual({ locale: "pt-BR", rest: "/" });
    expect(extractLocaleFromPath("/De/about", LOC)).toBe("de");
    expect(stripLocalePrefix("/EN/about/", LOC)).toBe("/about/");
    expect(localeOf("PT-br", LOC)).toBe("pt-BR");
    expect(localeOf("deu", LOC)).toBeUndefined();
    expect(splitLocalePrefix("/deu/x", LOC)).toEqual({ rest: "/deu/x" });
  });

  it("/DE is ONE redirect to /de, never a parameter value (as-needed, default en, /[section])", () => {
    const routing = { defaultLocale: "en", localePrefix: "as-needed" } as const;
    const { locale, rest } = splitLocalePrefix("/DE", LOC);
    expect(locale).toBe("de");
    expect(finishUrl(routing, rest, locale!)).toBe("/de");
  });

  it("localeFreeSegment excludes a locale code in any case", () => {
    const re = new RegExp("^(?:" + localeFreeSegment(LOC).replace(/\\\)/g, ")") + ")$");
    for (const s of ["de", "DE", "De", "pt-br", "PT-BR", "en"]) expect(re.test(s), s).toBe(false);
    for (const s of ["x", "deu", "dee", "pt"]) expect(re.test(s), s).toBe(true);
  });
});

describe("r3-a. a page's URL in a locale only when that URL is the same page there", () => {
  const MAP = { "/blog/[slug]": { de: "/artikel/[slug]" }, "/news": { de: "/artikel/neu" } };
  const c = () => {
    validatePathnames(MAP, ["en", "de"], "@comvi/test", { emptyRest: false });
    return compilePathnames(MAP, false)!;
  };
  const routing = { defaultLocale: "en", localePrefix: "as-needed" } as const;

  it("blog/neu has no German URL: /de/artikel/neu is the news page", () => {
    const ref = { key: "/blog/[slug]", captures: { slug: "neu" } };
    expect(pathIn(c(), ref, "en")).toBe("/blog/neu");
    expect(pathIn(c(), ref, "de")).toBeUndefined();
    expect(pathIn(c(), { key: "/blog/[slug]", captures: { slug: "x" } }, "de")).toBe("/artikel/x");
    expect(pathIn(c(), { key: "/news", captures: {} }, "de")).toBe("/artikel/neu");
  });

  it('alternates omit the locale; a switch link to it is inert ("")', () => {
    const ref = { key: "/blog/[slug]", captures: { slug: "neu" } };
    const alternates = collectAlternates(["en", "de"], "en", "en", true, (l) => {
      const path = pathIn(c(), ref, l);
      return path === undefined ? undefined : finishUrl(routing, path, l, { op: 2 });
    });
    expect(alternates).toEqual({
      canonical: "/blog/neu",
      languages: { en: "/blog/neu", "x-default": "/blog/neu" },
    });
    expect(formatUrl(c(), routing, "/blog/neu", "de", { op: 1 })).toBe("");
    expect(formatUrl(c(), routing, "/blog/x", "de", { op: 1 })).toBe("/de/artikel/x");
  });
});

describe("r3-b. the root tail refuses an empty value (`/de/` stays the index page)", () => {
  it("catchAllPattern: non-empty segments at the root, Nuxt's own pattern elsewhere", () => {
    expect(catchAllPattern("/[...slug]")).toBe("([^/]+)+");
    expect(catchAllPattern("/docs/[...path]")).toBe("(.*)*");
  });

  it("catchAllPattern with heads (unprefixed): no locale prefix first, one split (R2b B1)", () => {
    expect(catchAllPattern("/[...slug]", ["en", "de"])).toBe(
      "((?!(?:[eE][nN]|[dD][eE]\\)(?:/|$\\)\\)[^/]+(?:/[^/]+\\)*(?=/?$\\))+",
    );
    expect(catchAllPattern("/docs/[...path]", ["en", "de"])).toBe("(.*)*");
  });
});
