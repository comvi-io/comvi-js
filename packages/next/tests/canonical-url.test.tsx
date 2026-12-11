/**
 * The address bar after a locale switch.
 *
 * A switch navigates to the locale-prefixed URL, which the middleware redirects
 * to the public one (`/en/about` → `/about` under `as-needed`). Next 16 answers
 * a REPEATED switch from its client cache and keeps the URL that was asked
 * for, so the page was right and the address bar said `/en/about`. The routing
 * provider puts the public URL back, as the middleware would have.
 *
 * The provider reads the browser's own URL, never `next/navigation`: the client
 * entry has to import in plain Node ESM, where that specifier does not resolve
 * (`tests/dist/native-esm-rich-text.dist.test.ts`). It looks again whenever the
 * locale it renders in changes, which is what a switch is.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { resetCommittedLocale } from "../src/routing/context";
import type { RoutingConfig } from "../src/routing/types";
import { NextRequest } from "next/server";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { defineRouting } from "../src/routing/defineRouting";
import { domains } from "../src/routing/domains";
import { destProps } from "../src/server/destProps";

const ROUTING: RoutingConfig = { locales: ["en", "de"], defaultLocale: "en" };

/** A task: the document's first replace waits one (until the App Router's root effects ran). */
const task = () => new Promise((resolve) => setTimeout(resolve));

/** The first render of a document at `url`; the replace it makes, a task later. */
const renderAt = async (url: string, locale: string, routing?: RoutingConfig) => {
  window.history.replaceState(null, "", url);
  const replaced = vi.spyOn(window.history, "replaceState");
  render(
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      <p>page</p>
    </I18nProvider>,
  );
  await task();
  return replaced;
};

describe("the routing provider keeps the public URL in the address bar", () => {
  beforeEach(resetCommittedLocale);

  it("as-needed, the default locale's prefixed URL → replaced with the unprefixed one, query and hash kept", async () => {
    const replaced = await renderAt("/en/about?tab=team#top", "en", ROUTING);

    expect(replaced).toHaveBeenCalledTimes(1);
    expect(replaced).toHaveBeenCalledWith(null, "", "/about?tab=team#top");
  });

  it("as-needed, the default locale's prefixed root → replaced with /", async () => {
    const replaced = await renderAt("/en", "en", ROUTING);

    expect(replaced).toHaveBeenCalledWith(null, "", "/");
  });

  it("repeated slashes (/en//about) → collapsed as the middleware does: /about, never `//about` (a host)", async () => {
    const replaced = await renderAt("/en//about?x=1", "en", ROUTING);

    expect(replaced).toHaveBeenCalledWith(null, "", "/about?x=1");
    expect(location.pathname).toBe("/about");
  });

  it("a leading double slash (//en/about): no prefix at the start, left alone", async () => {
    window.history.replaceState(null, "", "/");
    // `//en/about` as a URL is a host: the browser's own path for it
    const replaced = await renderAt(`${location.origin}//en/about`, "en", ROUTING);

    expect(location.pathname).toBe("//en/about");
    expect(replaced).not.toHaveBeenCalled();
  });

  it.each([
    // the URL parser turns `\` into `/` in an http(s) path: `/en//evil.com`
    ["/en/\\evil.com", "/evil.com"],
    // the segment that names this host stays a path segment
    ["/en//localhost:3000/admin", "/localhost:3000/admin"],
  ])("%s → %s, on this origin", async (url, want) => {
    const replaced = await renderAt(url, "en", ROUTING);

    expect(replaced).toHaveBeenCalledWith(null, "", want);
    expect(location.href).toBe(`${location.origin}${want}`);
  });

  it("domains: a locale whose URLs live on another domain → its prefix stays on this host", async () => {
    const routing = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      domains: [
        { domain: "a.test", defaultLocale: "en", locales: ["en"] },
        { domain: "b.test", defaultLocale: "de", locales: ["de"] },
      ],
      use: [domains()],
    });
    const props = destProps(routing, "b.test");
    expect(props.dest!.t.en).toEqual({ d: "en", o: "https://a.test" });
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");

    render(
      <I18nProvider payload={payloadFor("en")} {...props}>
        <p>page</p>
      </I18nProvider>,
    );
    await new Promise((r) => setTimeout(r));

    expect(replaced).not.toHaveBeenCalled();
  });

  /**
   * Next's App Router as it is on the first render: its History API (a `replaceState` that keeps
   * a call with its markers for its own, copies its fields from the entry into any other, and
   * records the URL it syncs) is installed in an effect of its root, after the provider's.
   */
  const AppRouter = ({ synced, children }: { synced: string[]; children: React.ReactNode }) => {
    React.useEffect(() => {
      const original = window.history.replaceState.bind(window.history);
      window.history.replaceState = (data: Record<string, unknown> | null, unused, url) => {
        if (data?.__NA || data?._N) return original(data, unused, url);
        const entry = history.state as Record<string, unknown> | null;
        synced.push(String(url));
        return original(
          {
            ...data,
            __NA: entry?.__NA,
            __PRIVATE_NEXTJS_INTERNALS_TREE: entry?.__PRIVATE_NEXTJS_INTERNALS_TREE,
          },
          unused,
          url,
        );
      };
      return () => {
        delete (window.history as { replaceState?: unknown }).replaceState;
      };
    }, [synced]);
    return children;
  };
  const popped = () =>
    new Promise<unknown>((resolve) =>
      window.addEventListener("popstate", (e) => resolve(e.state), { once: true }),
    );

  it("the first render, before the App Router's History API: the replace waits for it; the entry keeps its own state and Next's fields, back and forward", async () => {
    vi.restoreAllMocks();
    const tree = { tree: ["", { children: ["about", {}] }] };
    window.history.replaceState(
      { modal: "open", __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: tree },
      "",
      "/en/about",
    );
    const synced: string[] = [];
    const { unmount } = render(
      <AppRouter synced={synced}>
        <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
          <p>page</p>
        </I18nProvider>
      </AppRouter>,
    );
    await task();

    expect(synced).toEqual(["/about"]);
    const entry = { modal: "open", __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: tree };
    expect(history.state).toEqual(entry);
    expect(location.pathname).toBe("/about");
    window.history.pushState({ other: 1 }, "", "/contact");
    const back = popped();
    window.history.back();
    expect(await back).toEqual(entry);
    expect(location.pathname).toBe("/about");
    const forward = popped();
    window.history.forward();
    expect(await forward).toEqual({ other: 1 });
    unmount();
  });

  it("a pass-through wrapper of the History API installed before hydration (an analytics script): the replace still waits for the App Router; the entry keeps Next's fields", async () => {
    vi.restoreAllMocks();
    const tree = { tree: ["", { children: ["about", {}] }] };
    window.history.replaceState(
      { modal: "open", __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: tree },
      "",
      "/en/about",
    );
    const browser = window.history.replaceState.bind(window.history);
    window.history.replaceState = (data, unused, url) => browser(data, unused, url);
    const synced: string[] = [];
    const { unmount } = render(
      <AppRouter synced={synced}>
        <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
          <p>page</p>
        </I18nProvider>
      </AppRouter>,
    );
    await task();

    expect(synced).toEqual(["/about"]);
    expect(history.state).toEqual({
      modal: "open",
      __NA: true,
      __PRIVATE_NEXTJS_INTERNALS_TREE: tree,
    });
    expect(location.pathname).toBe("/about");
    unmount();
  });

  it.each([
    ["a hash", (url: string) => `${url}#section`, "/about#section"],
    ["a query", (url: string) => `${url}?tab=team`, "/about?tab=team"],
  ])(
    "%s set during hydration, before the deferred replace: the prefix still goes, the URL keeps it",
    async (_label, change, want) => {
      vi.restoreAllMocks();
      window.history.replaceState(null, "", "/en/about");
      render(
        <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
          <p>page</p>
        </I18nProvider>,
      );
      window.history.replaceState(null, "", change("/en/about"));
      await task();

      expect(location.pathname + location.search + location.hash).toBe(want);
    },
  );

  it("no App Router (its History API never comes): after a task the browser's own replace, the entry whole", async () => {
    vi.restoreAllMocks();
    window.history.replaceState({ modal: "open" }, "", "/en/about");
    const replaced = vi.spyOn(History.prototype, "replaceState");
    render(
      <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
        <p>page</p>
      </I18nProvider>,
    );
    expect(replaced).not.toHaveBeenCalled();
    await task();

    expect(replaced).toHaveBeenCalledWith({ modal: "open" }, "", "/about");
    expect(history.state).toEqual({ modal: "open" });
  });

  it("the URL moved on before the deferred replace → left alone", async () => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(History.prototype, "replaceState");
    render(
      <I18nProvider payload={payloadFor("en")} routing={ROUTING}>
        <p>page</p>
      </I18nProvider>,
    );
    window.history.pushState(null, "", "/en/contact");
    await task();

    expect(replaced).not.toHaveBeenCalled();
    expect(location.pathname).toBe("/en/contact");
  });

  it("never, any locale's prefixed URL → replaced with the unprefixed one", async () => {
    const replaced = await renderAt("/de/about", "de", { ...ROUTING, localePrefix: "never" });

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });

  it.each([
    ["as-needed, another locale's prefixed URL", "/de/about", "de", ROUTING],
    ["as-needed, an unprefixed URL", "/about", "en", ROUTING],
    [
      "always, the default locale's prefixed URL",
      "/en/about",
      "en",
      { ...ROUTING, localePrefix: "always" },
    ],
    ["a path that only starts with a locale's letters", "/enter", "en", ROUTING],
  ] as const)("%s → left alone", async (_name, url, locale, routing) => {
    const replaced = await renderAt(url, locale, routing);

    expect(replaced).not.toHaveBeenCalled();
  });

  it("a switch that arrives as a new locale on the same provider → the URL it landed on is put right, at once", async () => {
    window.history.replaceState(null, "", "/de/about");
    const tree = (locale: string) => (
      <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
        <p>page</p>
      </I18nProvider>
    );
    const { rerender } = render(tree("de"));
    await task();
    // What Next 16 leaves in the address bar for a repeated switch to `en`.
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");

    rerender(tree("en"));

    expect(replaced).toHaveBeenCalledWith(null, "", "/about");
  });
});

describe("the routing provider records a landed navigation to a prefixed URL (2.4)", () => {
  const clearCookie = () => {
    document.cookie = "comvi_locale=; Path=/; Max-Age=0";
  };
  const tree = (locale: string) => (
    <I18nProvider payload={payloadFor(locale)} routing={ROUTING}>
      <p>page</p>
    </I18nProvider>
  );

  beforeEach(() => {
    resetCommittedLocale();
    clearCookie();
  });

  it("the [locale] segment remounts the provider on a locale change: the write still happens", () => {
    window.history.replaceState(null, "", "/uk/about");
    const first = render(tree("uk"));
    first.unmount();

    window.history.replaceState(null, "", "/de/about");
    render(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("the first page of a document and a same-locale render write nothing", () => {
    window.history.replaceState(null, "", "/de/about");
    const { rerender } = render(tree("de"));
    rerender(tree("de"));

    expect(document.cookie).not.toMatch(/comvi_locale=[a-z]/);
  });

  it("basePath /shop: /shop/de/about is read without the base and records de", () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
    window.history.replaceState(null, "", "/shop/about");
    const first = render(tree("en"));
    first.unmount();
    window.history.replaceState(null, "", "/shop/de/about");
    render(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("basePath /en (the default locale's code): /en/about is the app's /about, not a prefix to clean", async () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/en");
    window.history.replaceState(null, "", "/en/about");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(tree("en"));
    await new Promise((r) => setTimeout(r));

    expect(replaced).not.toHaveBeenCalled();
  });

  it("basePath /shop: the default locale's prefix is cleaned and the base is kept once", async () => {
    vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
    window.history.replaceState(null, "", "/shop/en/about?x=1");
    const replaced = vi.spyOn(window.history, "replaceState");
    render(tree("en"));
    await task();

    expect(replaced).toHaveBeenCalledWith(null, "", "/shop/about?x=1");
  });

  // The root of the default locale under a base path: the replace writes what the middleware's
  // own redirect of the same URL writes (`basePath + "/"` with `trailingSlash: true`, Next's
  // URL without it), so the address bar never holds a URL Next would redirect again.
  it.each([
    ["trailingSlash: true", true, "/shop/en/", "/shop/"],
    ["trailingSlash unset", undefined, "/shop/en", "/shop"],
  ] as const)(
    "basePath /shop, %s: the default locale's root lands as the middleware redirects it",
    async (_name, trailingSlash, landed, want) => {
      vi.stubEnv("__NEXT_ROUTER_BASEPATH", "/shop");
      const routing: RoutingConfig = { ...ROUTING, ...(trailingSlash && { trailingSlash }) };
      const response = createMiddleware(routing)(
        new NextRequest(`http://localhost${landed}?x=1`, {
          nextConfig: { basePath: "/shop", ...(trailingSlash && { trailingSlash }) },
        }),
      );
      const redirected = new URL(response.headers.get("location")!);
      expect(redirected.pathname + redirected.search).toBe(`${want}?x=1`);
      window.history.replaceState(null, "", `${landed}?x=1`);
      const replaced = vi.spyOn(window.history, "replaceState");

      render(
        <I18nProvider payload={payloadFor("en")} routing={routing}>
          <p>page</p>
        </I18nProvider>,
      );
      await task();

      expect(replaced).toHaveBeenCalledWith(null, "", `${want}?x=1`);
    },
  );

  it("a plain link /about → /de/about: the new locale is written in the browser", () => {
    clearCookie();
    window.history.replaceState(null, "", "/about");
    const { rerender } = render(tree("en"));
    expect(document.cookie).not.toMatch(/comvi_locale=[a-z]/);

    window.history.replaceState(null, "", "/de/about");
    rerender(tree("de"));

    expect(document.cookie).toContain("comvi_locale=de");
  });

  it("a plain link /de/about → /about: an unprefixed URL records nothing", () => {
    clearCookie();
    document.cookie = "comvi_locale=de; Path=/";
    window.history.replaceState(null, "", "/de/about");
    const { rerender } = render(tree("de"));

    window.history.replaceState(null, "", "/about");
    rerender(tree("en"));

    expect(document.cookie).toContain("comvi_locale=de");
  });
});
