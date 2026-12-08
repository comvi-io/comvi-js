/**
 * The one href rule (`allowed` in `src/routing/utils.ts`) for every producer: `<Link>`, the
 * router (`push`, `replace`, `prefetch`), `getPathname`, `redirect` and the switch.
 *
 * - An explicit external URL is passed as written: a string that is an absolute URL with the
 *   scheme `http:`, `https:`, `mailto:` or `tel:`, or an object with such a `protocol` and a
 *   `host` or `hostname`. A blocked or unknown scheme has no URL, explicit or not.
 * - Everything else is origin-less: its URL, resolved as a browser resolves it on an `http:` and
 *   on an `https:` page, must keep the page's origin; otherwise it has no URL (`""`, the inert
 *   link, a development warning `COMVI_OFF_ORIGIN_HREF`).
 *
 * The vectors are the release reviews' (light core S1, navigation F1), every one checked through
 * each producer. The seeded property test throws random origin-less hrefs at the rule.
 */
import React from "react";
import { render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";
import { switchLocalePath } from "./helpers/table";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { Link, useLocalizedRouter } from "../src/navigation";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { formatUrlObject, linkHref } from "../src/routing/utils";
import type { Href, RoutingConfig } from "../src/routing/types";

vi.mock("next/link", async () => {
  const react = await import("react");
  const { formatUrl } = await import("next/dist/shared/lib/router/utils/format-url.js");
  return {
    default: ({
      href,
      children,
      prefetch: _prefetch,
      ...rest
    }: {
      href: unknown;
      prefetch?: unknown;
      children?: React.ReactNode;
    }) =>
      react.createElement(
        "a",
        { href: typeof href === "string" ? href : formatUrl(href as never), ...rest },
        children,
      ),
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));

const CONFIG: RoutingConfig = {
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/docs/[...path]": { de: "/doku/[...path]" },
  },
};
const routing = defineRouting(CONFIG);
const getPathname = createGetPathname(routing);
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <I18nProvider payload={payloadFor("en")} routing={CONFIG}>
    {children}
  </I18nProvider>
);

/** The test's own oracle: the URL keeps the page's origin on an http: and an https: page. */
const sameOrigin = (url: string): boolean =>
  ["https://page.test/fr/sec", "http://page.test/fr/sec"].every((page) => {
    try {
      return new URL(url, page).origin === new URL(page).origin;
    } catch {
      return false;
    }
  });
const ALLOWED = ["http:", "https:", "mailto:", "tel:"];
const explicit = (url: string): boolean => {
  try {
    return ALLOWED.includes(new URL(url).protocol);
  } catch {
    return false;
  }
};
const text = (out: string | object): string =>
  typeof out === "string" ? out : formatUrlObject(out as never);

const tos = { toString: () => "//evil.com" };
const LONG = "/" + "a".repeat(5000) + "//evil.com";
// [id, href, verdict]: "inert" (no URL), "local" (a URL on this site), "ext" (as written)
const VECTORS: [string, unknown, "inert" | "local" | "ext"][] = [
  ["s-bs2", "\\\\evil.com", "inert"],
  ["s-sbs", "/\\evil.com", "inert"],
  ["s-bss", "\\/evil.com", "inert"],
  ["s-ss", "//evil.com", "inert"],
  ["s-sss", "///evil.com", "inert"],
  ["s-enc2f", "/%2F%2Fevil.com", "local"],
  ["s-enc5c", "/%5Cevil.com", "local"],
  ["s-tabss", "\t//evil.com", "inert"],
  ["s-nlss", "\n//evil.com", "inert"],
  ["s-crss", "\r//evil.com", "inert"],
  ["s-spss", " //evil.com", "inert"],
  ["s-nulss", "\u0000//evil.com", "inert"],
  ["s-stab", "/\t/evil.com", "inert"],
  ["s-tstab", "\t/\t/evil.com", "inert"],
  ["s-bstabbs", "\\\t\\evil.com", "inert"],
  ["s-c1", "\u0001\\\\evil.com", "inert"],
  ["s-nbsp", " //evil.com", "local"],
  ["s-ffss", "\f//evil.com", "inert"],
  ["s-jstab", "java\tscript:alert(1)", "inert"],
  ["s-jsup", "JAVASCRIPT:alert(1)", "inert"],
  ["s-jsc1", "\u0001javascript:alert(1)", "inert"],
  ["s-jsnl", "\njavascript:alert(1)", "inert"],
  ["s-jsnbsp", " javascript:alert(1)", "local"],
  ["s-data", "data:text/html,<script>alert(1)</script>", "inert"],
  ["s-vb", "vbscript:x", "inert"],
  ["s-blob", "blob:https://evil.com/x", "inert"],
  ["s-ftp", "ftp://evil.com/x", "inert"],
  ["s-file", "file:///etc/passwd", "inert"],
  ["s-custom", "ms-settings:", "inert"],
  ["s-intent", "intent://x#Intent;end", "inert"],
  ["s-httpnos", "http:evil.com", "ext"],
  ["s-https1", "https:/evil.com", "ext"],
  ["s-userss", "//user@evil.com", "inert"],
  ["s-u2215", "/∕evil.com", "local"],
  ["s-uff0f", "/／／evil.com", "local"],
  ["s-uff0f2", "／／evil.com", "local"],
  ["s-u2044", "/⁄evil.com", "local"],
  ["s-reldd", "..//evil.com", "local"],
  ["s-reldot", ".//evil.com", "local"],
  ["s-relbs", "..\\\\evil.com", "local"],
  ["s-dotbs", "/.\\./evil.com", "local"],
  ["s-ddbs", "/..\\evil.com", "local"],
  ["s-enc2e", "/%2e%2e/%2fevil.com", "local"],
  ["s-at", "/@evil.com", "local"],
  ["s-long", LONG, "local"],
  ["s-longsp", " ".repeat(5000) + "//evil.com", "inert"],
  ["n-num", 42, "inert"],
  ["n-arr", ["//evil.com"], "inert"],
  ["n-tos", tos, "inert"],
  ["o-ss", { pathname: "//evil.com" }, "inert"],
  ["o-bs2", { pathname: "\\\\evil.com" }, "inert"],
  ["o-sbs", { pathname: "/\\evil.com" }, "inert"],
  ["o-ss-sl", { pathname: "//evil.com", slashes: true }, "inert"],
  ["o-host-sl", { pathname: "evil.com", slashes: true }, "local"],
  ["o-js-sl", { pathname: "javascript:alert(1)", slashes: true }, "inert"],
  ["o-httpnos", { pathname: "http:evil.com" }, "inert"],
  ["o-httpsnos", { pathname: "https:evil.com" }, "inert"],
  ["o-https1", { pathname: "https:/evil.com" }, "inert"],
  ["o-tabss", { pathname: "\t//evil.com" }, "inert"],
  ["o-spss", { pathname: " //evil.com" }, "inert"],
  ["o-nulss", { pathname: "\u0000//evil.com" }, "inert"],
  ["o-arr", { pathname: ["//evil.com"] }, "inert"],
  ["o-tos", { pathname: tos }, "inert"],
  ["o-num", { pathname: 42 }, "inert"],
  ["o-auth-ss", { auth: "user", pathname: "//evil.com" }, "inert"],
  ["o-auth", { auth: "evil.com", pathname: "/x" }, "local"],
  ["o-port-ss", { port: "80", pathname: "//evil.com" }, "inert"],
  ["o-search", { pathname: "/about", search: "//evil.com" }, "local"],
  ["o-searchonly", { search: "?//evil.com" }, "local"],
  ["o-hashjs", { hash: "javascript:alert(1)" }, "local"],
  ["o-query", { pathname: "/about", query: { r: "//evil.com" } }, "local"],
  ["o-emptyhost", { host: "", hostname: "", pathname: "//evil.com" }, "inert"],
  ["o-href-ss", { href: "//evil.com" }, "inert"],
  ["o-href-js", { href: "javascript:alert(1)" }, "inert"],
  ["o-href-bs", { href: "\\\\evil.com" }, "inert"],
  ["o-p-ss", { pathname: "/blog/[slug]", params: { slug: "//evil.com" } }, "local"],
  ["o-p-dd", { pathname: "/blog/[slug]", params: { slug: ".." } }, "local"],
  ["o-p-bs", { pathname: "/blog/[slug]", params: { slug: "\\evil.com" } }, "local"],
  ["o-p-q", { pathname: "/blog/[slug]", params: { slug: "?x#y@evil.com" } }, "local"],
  ["o-p-u", { pathname: "/blog/[slug]", params: { slug: "∕／evil.com" } }, "local"],
  ["o-p-cat", { pathname: "/docs/[...path]", params: { path: ["", "evil.com"] } }, "local"],
  [
    "o-p-cat2",
    { pathname: "/docs/[...path]", params: { path: ["..", "..", "", "evil.com"] } },
    "local",
  ],
  ["o-p-tos", { pathname: "/blog/[slug]", params: { slug: tos } }, "local"],
  ["o-p-raw", { pathname: "/[x]", params: { x: "/evil.com" } }, "local"],
  ["o-httpsbs", { pathname: "https:\\\\evil.com" }, "inert"],
  ["o-httpsbs-q", { pathname: "https:/\\evil.com", query: { a: "1" } }, "inert"],
  ["o-sp-httpsbs", { pathname: " https:\\\\evil.com" }, "inert"],
  ["o-ftp", { pathname: "ftp:evil.com" }, "inert"],
  ["o-file", { pathname: "file:///etc/passwd" }, "inert"],
  ["o-custom", { pathname: "ms-settings:" }, "inert"],
  ["o-intent", { pathname: "intent://x#Intent;end" }, "inert"],
  ["x-proto-only", { protocol: "https:", pathname: "/evil.com" }, "inert"],
  ["x-proto-only2", { protocol: "https:", pathname: "//evil.com" }, "inert"],
  ["x-jsproto", { protocol: "javascript:", pathname: "alert(1)" }, "inert"],
  ["x-jsproto-host", { protocol: "JavaScript:", host: "x", pathname: "alert(1)" }, "inert"],
  [
    "x-dataproto",
    { protocol: "data:", hostname: "x", pathname: "text/html,<script>alert(1)</script>" },
    "inert",
  ],
  ["x-blobproto", { protocol: "blob:", host: "evil.com" }, "inert"],
  ["x-ftpproto", { protocol: "ftp:", host: "evil.com", pathname: "/x" }, "inert"],
  ["x-tabjsproto", { protocol: "java\tscript:", host: "x", pathname: "alert(1)" }, "inert"],
  ["x-spjsproto", { protocol: " javascript", host: "x" }, "inert"],
  ["x-noprotohost", { host: "evil.com", pathname: "/x" }, "inert"],
  ["x-hostjs", { host: "javascript:alert(1)//", pathname: "/x" }, "inert"],
  ["x-hostnamejs", { hostname: "x", protocol: "", pathname: "javascript:alert(1)" }, "inert"],
  ["l-ext", "https://example.com/x", "ext"],
  [
    "l-extobj",
    { protocol: "https:", host: "example.com", pathname: "/x", query: { a: "1" } },
    "ext",
  ],
  [
    "l-extobj2",
    { protocol: "https", hostname: "example.com", port: "8443", pathname: "/y" },
    "ext",
  ],
  ["l-mailto", "mailto:a@b.c", "ext"],
  ["l-tel", "tel:+100", "ext"],
  ["l-hash", "#top", "local"],
  ["l-query", "?q=1", "local"],
  ["l-rel", "about", "local"],
  ["l-about", "/about", "local"],
  ["l-aboutq", "/about?x=1#h", "local"],
  ["l-objq", { pathname: "/about", query: { q: "a b" }, hash: "x" }, "local"],
  ["l-hashobj", { hash: "x" }, "local"],
  ["l-tpl", { pathname: "/blog/[slug]", params: { slug: "hello world" } }, "local"],
  ["l-root", "/", "local"],
  ["l-trail", "/about/", "local"],
  ["l-upper", "/DE/ueber-uns", "local"],
  ["l-pref", "/de/ueber-uns", "local"],
];

/**
 * What a producer gives: its URL, or `DEV` where a development parameter check threw (its code;
 * production writes a best-effort URL, `tests/prod/link-contract.test.ts`).
 */
function run(produce: () => string): string {
  try {
    return produce();
  } catch (error) {
    if ((error as { code?: string }).code) return "DEV";
    throw error;
  }
}

/** The verdict a produced URL earns, `href` being what the app wrote. */
function verdict(url: string, href: unknown): "inert" | "local" | "ext" | "OFF" {
  if (url === "") return "inert";
  // a template's parameter check (development): the href is the app's own, on this site
  if (url === "DEV") return "local";
  if (sameOrigin(url) && !explicit(url)) return "local";
  const written = typeof href === "string" ? href : text(href as object);
  return explicit(url) && url === written ? "ext" : "OFF";
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  router.push.mockClear();
  router.replace.mockClear();
  router.prefetch.mockClear();
});

// First: a development warning is given once per module
describe("the development warning", () => {
  it("an href that leaves the site warns with the code, never printing the href", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });

    result.current.push({ pathname: "https:\\\\evil.com" } as Href);

    const said = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(said).toContain("COMVI_OFF_ORIGIN_HREF");
    expect(said).not.toContain("evil.com");
  });
});

describe("the review vectors through every producer", () => {
  it.each(VECTORS)("getPathname: %s → %s", (_, href, want) => {
    for (const locale of ["en", "de"])
      expect(
        verdict(
          run(() => getPathname({ href: href as Href, locale })),
          href,
        ),
      ).toBe(want);
  });

  it.each(VECTORS)("linkHref (what <Link> hands Next): %s → %s", (_, href, want) => {
    for (const op of [0, 1, 2] as const)
      expect(
        verdict(
          run(() => text(linkHref(routing, href as Href, "de", op))),
          href,
        ),
      ).toBe(want);
  });

  it.each(VECTORS)("<Link>: %s → %s", (id, href, want) => {
    // An object with no URL field (`{ toString }`) is Next's `{}`: a link to the current page
    if (id === "n-tos") want = "local";
    vi.spyOn(console, "error").mockImplementation(() => {});
    if (
      run(() => {
        render(
          <Link href={href as Href} data-testid="l">
            x
          </Link>,
          { wrapper },
        );
        return "";
      }) === "DEV"
    )
      return expect(want).toBe("local");

    const a = screen.getByTestId("l");
    const url = a.getAttribute("href") ?? "";
    expect(url === "" && want === "local" ? "local" : verdict(url, href)).toBe(want);
    expect(a.hasAttribute("aria-disabled")).toBe(want === "inert");
  });

  it.each(VECTORS)("push, replace and prefetch: %s → %s", (_, href, want) => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const replace = vi.spyOn(window.location, "replace").mockImplementation(() => {});
    const { result } = renderHook(() => useLocalizedRouter(), { wrapper });

    const thrown = [
      () => result.current.push(href as Href),
      () => result.current.replace(href as Href, { locale: "de" }),
      () => result.current.prefetch(href as Href),
    ].map((call) => run(() => (call(), "")));
    if (thrown.includes("DEV")) return expect(want).toBe("local");

    const sent = [
      ...router.push.mock.calls,
      ...router.replace.mock.calls,
      ...router.prefetch.mock.calls,
      ...assign.mock.calls,
      ...replace.mock.calls,
    ].map((c) => String(c[0]));
    if (want === "inert") expect(sent).toEqual([]);
    else {
      expect(sent).toHaveLength(3);
      for (const url of sent) expect(verdict(url, href)).toBe(want);
    }
  });
});

describe("the switch", () => {
  it.each(["//evil.com", "//evil.com/x", "///evil.com", "/\\evil.com", "/%2F%2Fevil.com"])(
    "a request path %j: no URL or a URL on this site",
    (pathname) => {
      for (const r of [routing, null])
        for (const target of ["en", "de"]) {
          const url = switchLocalePath(r, pathname, "en", target);
          expect(url === "" || sameOrigin(url)).toBe(true);
        }
    },
  );

  it("a request path on this site → its URL in the locale", () => {
    expect(switchLocalePath(routing, "/blog/hello", "en", "de")).toBe("/de/artikel/hello");
  });
});

/** A seeded generator (mulberry32): the same cases on every run. */
function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Pieces a URL parser treats specially, and plain text around them
const PIECES = [
  "/",
  "//",
  "\\",
  "\\\\",
  ":",
  "https:",
  "http:",
  "javascript:",
  "ftp:",
  "data:",
  "x-y+z.1:",
  "mailto:",
  "tel:",
  " ",
  "\t",
  "\n",
  "\r",
  "\0",
  "\x01",
  "\f",
  " ",
  "∕",
  "／",
  "⁄",
  "@",
  "?",
  "#",
  "%2F",
  "%5C",
  "%2e",
  ".",
  "..",
  "evil.com",
  "de",
  "about",
  "[slug]",
  "[...path]",
  "blog",
  "docs",
  "a",
  ":80",
  "[",
  "]",
];
const piece = (next: () => number, max: number): string => {
  let s = "";
  for (let n = Math.floor(next() * max); n >= 0; n--)
    s += PIECES[Math.floor(next() * PIECES.length)];
  return s;
};

// Fixed seeded work (under 1 s alone); the 30 s limit covers a loaded parallel run, not speed.
describe("property: a random origin-less href never leaves the site (seeded)", () => {
  const CASES = 4000;
  const routings = [routing, defineRouting({ locales: ["en", "de"], defaultLocale: "en" })];

  it(`${CASES} random strings: no URL, a URL on this site, or an explicit external URL as written`, () => {
    const next = rng(0x5eed);
    for (let i = 0; i < CASES; i++) {
      const href = piece(next, 6);
      for (const r of routings)
        for (const locale of ["en", "de"]) {
          const url = run(() => text(linkHref(r, href, locale, (i % 3) as 0 | 1 | 2)));
          const v = verdict(url, href);
          if (v === "OFF" || (v === "ext" && !explicit(href)))
            throw new Error(`case ${i}: ${JSON.stringify(href)} → ${JSON.stringify(url)}`);
        }
    }
  }, 30_000);

  it(`${CASES} random objects without an origin: no URL or a URL on this site, never external`, () => {
    const next = rng(0xc0ffee);
    const pick = (): string | undefined => (next() < 0.5 ? piece(next, 4) : undefined);
    for (let i = 0; i < CASES; i++) {
      const href: Record<string, unknown> = {
        pathname: next() < 0.9 ? piece(next, 6) : undefined,
        query: next() < 0.3 ? { q: piece(next, 2) } : undefined,
        search: pick(),
        hash: pick(),
        auth: next() < 0.2 ? piece(next, 2) : undefined,
        port: next() < 0.2 ? "80" : undefined,
        slashes: next() < 0.3 ? true : undefined,
        params: next() < 0.3 ? { slug: piece(next, 3), path: [piece(next, 2)] } : undefined,
      };
      for (const r of routings)
        for (const locale of ["en", "de"]) {
          const url = run(() => text(linkHref(r, href as Href, locale, (i % 3) as 0 | 1 | 2)));
          if (url !== "" && url !== "DEV" && !sameOrigin(url))
            throw new Error(`case ${i}: ${JSON.stringify(href)} → ${JSON.stringify(url)}`);
        }
    }
  }, 30_000);
});
