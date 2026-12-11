/**
 * D.5 with dot segments on every navigation API of the adapter (the release review's
 * blocker): `/..//evil.com`, `/%2e%2e//evil.com`, `{ pathname: "/..//evil.com" }` and the
 * rest of the shared hostile table must never become `//evil.com`. Each emitted URL is
 * PARSED against a known base: same origin (or a configured domain), a pathname with exactly
 * one leading `/`, and under the locale's prefix where the URL has one. `<Link>` (the
 * rendered href), `push` / `replace` / `prefetch` (what Next's router is given),
 * `getPathname`, `getAlternates`, `useSwitchLocalePath`, `createRedirect` (what Next's
 * `redirect` is given), with and without a map, every mode, a custom prefix, `trailingSlash`
 * true / false / unset, and domains.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, renderHook, screen, cleanup } from "@testing-library/react";
import { BASE, HOSTILE_HREFS, HOSTILE_OBJECTS, unsafe } from "@comvi/test-utils/hostileHrefs";
import { payloadFor } from "./helpers/payload";

const nav = vi.hoisted(() => ({
  pathname: "/",
  router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() },
  redirects: [] as string[],
}));
vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children }: { href: unknown; children?: React.ReactNode }) =>
      react.createElement("a", { "data-testid": "a", "data-href": JSON.stringify(href) }, children),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
  redirect: (url: string) => {
    nav.redirects.push(url);
    throw new Error("NEXT_REDIRECT");
  },
}));

const { RoutedProvider: I18nProvider } = await import("../src/routing/Boundary");
const { createGetPathname, defineRouting, getAlternates } = await import("../src/index");
const { Link, useLocalizedRouter } = await import("../src/navigation");
const { useSwitchLocalePath } = await import("../src/routing/hooks");
const { createRedirect } = await import("../src/routing/redirect");
const { domains } = await import("../src/routing/domains");

type Mode = "always" | "as-needed" | "never" | "prefix-and-default";
const MODES: Mode[] = ["always", "as-needed", "never", "prefix-and-default"];
const MAP = { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } };
const DOMAIN_ORIGINS = ["https://a.test", "https://b.test"];

interface Case {
  name: string;
  config: Record<string, unknown>;
  domains: boolean;
}
const CASES: Case[] = MODES.flatMap((localePrefix) =>
  [false, true].flatMap((map) =>
    [undefined, true, false].flatMap((trailingSlash) =>
      [undefined, { de: "/deutsch" }].map((localePrefixes) => ({
        name: `${localePrefix} map=${map} ts=${trailingSlash} prefixes=${!!localePrefixes}`,
        domains: false,
        config: {
          locales: ["en", "de"],
          defaultLocale: "en",
          localePrefix,
          ...(map ? { pathnames: MAP } : {}),
          ...(trailingSlash === undefined ? {} : { trailingSlash }),
          ...(localePrefixes ? { localePrefixes } : {}),
        },
      })),
    ),
  ),
);
for (const localePrefix of MODES)
  CASES.push({
    name: `${localePrefix} domains`,
    domains: true,
    config: {
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix,
      pathnames: MAP,
      domains: [
        { domain: "a.test", defaultLocale: "en", locales: ["en"] },
        { domain: "b.test", defaultLocale: "de", locales: ["de"] },
      ],
      use: [domains()],
    },
  });

/** The prefix a URL of `locale` carries (`switching`: a named switch), from the config. */
function prefixFor(c: Case, locale: string, switching: boolean): string | undefined {
  const mode = c.config.localePrefix as Mode;
  if (c.domains || mode === "never") return undefined;
  if (!switching && mode !== "always" && locale === "en") return undefined;
  const custom = (c.config.localePrefixes as Record<string, string> | undefined)?.[locale];
  return custom ?? "/" + locale;
}

/** What Next makes of the object `<Link>` hands it. */
const nextFormats = (v: unknown): string => {
  if (typeof v === "string") return v;
  const o = v as {
    pathname: string;
    query?: Record<string, string>;
    search?: string;
    hash?: string;
  };
  const query = o.query ? new URLSearchParams(o.query).toString() : "";
  const search = o.search ?? (query ? `?${query}` : "");
  const hash = o.hash ? (o.hash[0] === "#" ? o.hash : `#${o.hash}`) : "";
  return o.pathname + search + hash;
};

const HREFS: unknown[] = [...HOSTILE_HREFS, ...HOSTILE_OBJECTS];
const show = (h: unknown) => JSON.stringify(h);

// Each test is fixed work (under 0.4 s alone); the 30 s limit covers a loaded parallel run, not speed.
describe.each(CASES)("hostile hrefs, $name", (c) => {
  const routing = defineRouting(c.config as never);
  const getPathname = createGetPathname(routing);
  const { redirect } = createRedirect(routing);
  const origins = c.domains ? [BASE, ...DOMAIN_ORIGINS] : [BASE];
  const check = (failures: string[], api: string, url: string, prefix?: string) => {
    if (!url) return;
    const bad = unsafe(url, prefix, origins);
    if (bad) failures.push(`${api}: ${bad}`);
  };
  const wrapper =
    (locale: string) =>
    ({ children }: { children: React.ReactNode }) => (
      <I18nProvider payload={payloadFor(locale)} routing={c.config as never}>
        {children}
      </I18nProvider>
    );

  it("getPathname, getAlternates, createRedirect", () => {
    const failures: string[] = [];
    for (const href of HREFS)
      for (const locale of ["en", "de"]) {
        const at = `${show(href)} ${locale}`;
        const domain = c.domains ? "a.test" : undefined;
        check(
          failures,
          `getPathname ${at}`,
          getPathname({ locale, href: href as never, domain } as never),
          prefixFor(c, locale, false),
        );
        const alt = getAlternates(routing, { locale, href: href as never } as never);
        check(
          failures,
          `getAlternates canonical ${at}`,
          alt.canonical ?? "",
          prefixFor(c, locale, false),
        );
        for (const [l, url] of Object.entries(alt.languages ?? {}))
          if (l !== "x-default")
            check(failures, `getAlternates ${l} ${at}`, url, prefixFor(c, l, false));
        for (const forcePrefix of [false, true]) {
          nav.redirects.length = 0;
          try {
            redirect({ href: href as never, locale, forcePrefix, domain } as never);
          } catch {
            // NEXT_REDIRECT, or `no_url` where the href has no URL
          }
          for (const url of nav.redirects)
            check(
              failures,
              `redirect forcePrefix=${forcePrefix} ${at}`,
              url,
              prefixFor(c, locale, forcePrefix),
            );
        }
      }
    expect(failures.slice(0, 15)).toEqual([]);
  }, 30_000);

  it("<Link>, push / replace / prefetch, useSwitchLocalePath", () => {
    const failures: string[] = [];
    for (const current of ["en", "de"]) {
      const { result } = renderHook(() => useLocalizedRouter(), { wrapper: wrapper(current) });
      for (const href of HREFS)
        for (const locale of [undefined, "en", "de"]) {
          const target = locale ?? current;
          const switching = target !== current;
          const at = `${show(href)} in ${current} -> ${target}`;
          for (const fn of ["push", "replace", "prefetch"] as const) {
            nav.router[fn].mockClear();
            result.current[fn](href as never, (locale ? { locale } : undefined) as never);
            for (const call of nav.router[fn].mock.calls)
              check(
                failures,
                `${fn} ${at}`,
                String(call[0]),
                prefixFor(c, target, switching && fn !== "prefetch"),
              );
          }
          render(
            <Link href={href as never} locale={locale}>
              x
            </Link>,
            { wrapper: wrapper(current) },
          );
          const a = screen.getByText("x");
          const url = a.dataset.href
            ? nextFormats(JSON.parse(a.dataset.href))
            : (a.getAttribute("href") ?? "");
          check(failures, `<Link> ${at}`, url, prefixFor(c, target, switching));
          cleanup();
        }
      for (const path of HOSTILE_HREFS) {
        nav.pathname = path.replace(/[?#].*$/, "");
        const { result: sw } = renderHook(() => useSwitchLocalePath(), {
          wrapper: wrapper(current),
        });
        for (const target of ["en", "de"])
          check(
            failures,
            `useSwitchLocalePath ${show(path)} ${current} -> ${target}`,
            sw.current(target),
            prefixFor(c, target, target !== current),
          );
      }
      nav.pathname = "/";
    }
    expect(failures.slice(0, 15)).toEqual([]);
  }, 30_000);
});
