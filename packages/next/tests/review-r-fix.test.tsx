/**
 * The final review's fix round on `@comvi/next` (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createMiddleware } from "../src/middleware/createMiddleware";
import { createGetPathname, defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { cookieAfterNavigation } from "../src/routing/context";
// The server provider renders this client reference for a routing with a map: the cookie rule.
// O10: the map's cookie rule is opt-in: `<MapCookieRule/>` mounted for every test.
import { withMapCookieRule } from "./helpers/opt-ins";
withMapCookieRule();
import { domains } from "../src/routing/domains";
import { switchLocalePath, urlOf, withTable } from "./helpers/table";
import type { RoutingConfig } from "../src/routing/types";

describe("B1 (R2b S1): the switcher keeps the locale-code rule", () => {
  const routing = defineRouting({
    locales: ["en", "de"],
    defaultLocale: "en",
    pathnames: { "/[section]/help": {} },
  } as RoutingConfig);

  it('useSwitchLocalePath gives "" for the default locale where /en/de/help would land in German', () => {
    expect(switchLocalePath(routing, "/de/de/help", "de", "en")).toBe("");
    expect(switchLocalePath(routing, "/de/de/help", "de", "de")).toBe("/de/de/help");
  });
});

describe("B2 (R2b S3): the option shapes that misrouted or threw per request are configuration errors", () => {
  const codeOf = (run: () => unknown) => {
    try {
      run();
      return "accepted";
    } catch (error) {
      return (error as { code?: string }).code ?? `untyped: ${String(error)}`;
    }
  };
  it.each([
    ["createMiddleware({})", {}],
    ['locales: "en"', { locales: "en", defaultLocale: "en" }],
    ["locales with a number", { locales: ["en", 5], defaultLocale: "en" }],
    ["locales of objects", { locales: [{ code: "en" }], defaultLocale: "en" }],
    [
      "a cookie name with attributes",
      { locales: ["en"], defaultLocale: "en", localeCookie: "a=b; Domain=evil.com" },
    ],
  ])("%s: invalid_type in createMiddleware and defineRouting", (_, input) => {
    expect(codeOf(() => createMiddleware(input as never))).toBe("invalid_type");
    expect(codeOf(() => defineRouting(input as never))).toBe("invalid_type");
  });
  it("localeDetection: 7 in createMiddleware (a middleware key)", () => {
    const input = { locales: ["en"], defaultLocale: "en", localeDetection: 7 };
    expect(codeOf(() => createMiddleware(input as never))).toBe("invalid_type");
  });
});

describe("B4 (R2b S5): never + domains + a translated value: hreflang only for the locales the URL selects", () => {
  it("en-GB's own slug on example.com renders en without a cookie: no hreflang for it", () => {
    const routing = defineRouting({
      locales: ["en", "en-GB", "de"],
      defaultLocale: "en",
      localePrefix: "never",
      domains: [
        { domain: "example.com", defaultLocale: "en", locales: ["en", "en-GB"] },
        { domain: "example.de", defaultLocale: "de", locales: ["de"] },
      ],
      use: [domains()],
      pathnames: { "/blog/[slug]": {} },
    } as RoutingConfig);
    const out = getAlternates(routing, {
      locale: "en",
      href: { pathname: "/blog/[slug]", params: { slug: "color" } },
      params: { "en-GB": { slug: "colour" } },
    } as never);
    expect(Object.keys(out.languages ?? {}).sort()).toEqual(["de", "en", "x-default"]);
  });
});

describe("B5 (R2c S2): forcePrefix from a Server Action does not switch the language: the limit is named", () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  it("in the README's createRedirect section and in the JSDoc of forcePrefix", () => {
    expect(read("REFERENCE.md")).toMatch(/Server Action's redirect with a client-router fetch/);
    expect(read("src/routing/redirect.ts")).toMatch(
      /Server Action's redirect[\s\S]*set the cookie/,
    );
    expect(read("src/routing/redirect.ts")).not.toMatch(/Use it to change the visitor's language/);
  });
});

describe("B6 (R2c S3): never + domains: a helper's URL to another domain names the locale", () => {
  it("getPathname for fr from example.de is example.com/fr/…, which the destination records", () => {
    const routing = defineRouting({
      locales: ["en", "fr", "de"],
      defaultLocale: "en",
      localePrefix: "never",
      domains: [
        { domain: "example.com", defaultLocale: "en", locales: ["en", "fr"] },
        { domain: "example.de", defaultLocale: "de", locales: ["de"] },
      ],
      use: [domains()],
    } as RoutingConfig);
    const getPathname = createGetPathname(routing);
    expect(getPathname({ locale: "fr", href: "/blog/hello", domain: "example.de" })).toBe(
      "https://example.com/fr/blog/hello",
    );
    expect(getPathname({ locale: "fr", href: "/blog/hello", domain: "example.com" })).toBe(
      "/blog/hello",
    );
  });
});

describe("B7 (R2c S4): an object href with an origin is external for every URL producer", () => {
  const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" } as RoutingConfig);
  const getPathname = createGetPathname(routing);
  it.each([
    [{ protocol: "https:", host: "x.com", pathname: "/a" }, "https://x.com/a"],
    [
      { protocol: "https", hostname: "x.com", pathname: "/a", query: { q: "1" } },
      "https://x.com/a?q=1",
    ],
    // a host without a protocol is no explicit origin: it leaves the site, no URL (the href rule)
    [{ host: "x.com", pathname: "/a", hash: "h" }, ""],
  ])("%j → %s (never localized)", (href, want) => {
    expect(urlOf(routing, href as never, "de")).toBe(want);
    expect(getPathname({ locale: "de", href: href as never })).toBe(want);
  });
});

describe("B14 (R1 13.19): Next keeps the query as it is on a switch (the named limit)", () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  it("the README names it and the parity record no longer says both adapters rewrite it", () => {
    expect(read("REFERENCE.md")).toMatch(/`\?lang=en` stays on the `de` URL/);
    const parity = read("../../docs/design/next-nuxt-parity.md");
    expect(parity).toMatch(/The locale query parameter after a switch/);
    expect(parity).not.toMatch(/and sets the locale query parameter when\s+the URL carries it\)/);
  });
});

describe("owner 02.12: the plugins are calls, domains() like alternateLinks(); routing.use is always a list", () => {
  const D = [{ domain: "example.com", defaultLocale: "en", locales: ["en", "de"] }];
  const codeOf = (run: () => unknown) => {
    try {
      run();
      return "accepted";
    } catch (error) {
      return `${(error as { code?: string }).code}: ${(error as Error).message}`;
    }
  };
  it("use: [domains()] is the form", () => {
    expect(
      codeOf(() =>
        defineRouting({
          locales: ["en", "de"],
          defaultLocale: "en",
          domains: D,
          use: [domains()],
        } as RoutingConfig),
      ),
    ).toBe("accepted");
  });
  it("the uncalled function is a configuration error that shows the call", () => {
    expect(
      codeOf(() =>
        defineRouting({
          locales: ["en", "de"],
          defaultLocale: "en",
          domains: D,
          use: [domains as never],
        } as RoutingConfig),
      ),
    ).toBe("invalid_type: [@comvi/next] `use[0]` must be a called plugin: write `domains()`.");
  });
  it("defineRouting returns use as a list, empty without plugins, so ...routing.use needs no ?? []", () => {
    expect(defineRouting({ locales: ["en"], defaultLocale: "en" } as RoutingConfig).use).toEqual(
      [],
    );
  });
});

describe("owner 02.12 + orchestrator: the client's record of a landed navigation follows the core's cookie rule", () => {
  // the routing as the provider holds it: with its table
  const routing = withTable(
    defineRouting({
      locales: ["en", "de", "uk"],
      defaultLocale: "en",
      localePrefix: "always",
      pathnames: { "/about": { de: false, uk: "/pro-nas" }, "/contact": { de: "/kontakt" } },
    } as RoutingConfig),
  );
  it("cookie de, on /en/about, a switch to uk (the same page, another locale): uk is recorded", () => {
    expect(cookieAfterNavigation(routing, "en", "uk", "/uk/pro-nas", "/en/about", "de")).toBe("uk");
  });
  it("a plain link from another page to /en/about with a de cookie: de is kept", () => {
    expect(
      cookieAfterNavigation(routing, "de", "en", "/en/about", "/de/kontakt", "de"),
    ).toBeUndefined();
  });
  it("a plain link to the same page in another locale is a switch, whoever wrote it", () => {
    expect(cookieAfterNavigation(routing, "en", "uk", "/uk/pro-nas", "/en/about", "de")).toBe("uk");
  });
  it("a page with a German URL records as before", () => {
    expect(cookieAfterNavigation(routing, "de", "en", "/en/contact", "/de/kontakt", "de")).toBe(
      "en",
    );
  });
});

describe("C4 (R4, CRITIC): README statements a user relies on", () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
  const readme = read("REFERENCE.md");
  it("names what an app may read (and what is internal), with no promise about a later release", () => {
    for (const name of ["x-comvi-locale", "x-comvi-domain", "data-comvi-disabled", "comvi_locale"])
      expect(readme).toMatch(new RegExp(`What an app may read[\\s\\S]*${name}`));
    expect(readme).toMatch(/match on `error\.code`/);
    for (const phrase of ["compatibility promise", "kept compatible", "a minor release"])
      expect(readme).not.toContain(phrase);
  });
  it("gives the root not-found recipe with its own <html lang> from the request's locale", () => {
    expect(readme).toMatch(
      /title="src\/app\/global-not-found\.tsx"[\s\S]*instant = false[\s\S]*await getI18n\(\)[\s\S]*<html lang=\{locale\} dir=\{dir\}>/,
    );
    expect(readme).toMatch(/experimental: \{ globalNotFound: true \}/);
  });
  it('never concatenates a base URL with getPathname()\'s result ("" and absolute URLs break it)', () => {
    expect(readme).not.toMatch(/basePath \+ getPathname\(/);
    expect(read("src/routing/defineRouting.ts")).not.toMatch(/\$\{baseUrl\}\$\{getPathname/);
  });
  it("says output: export is checked during next build", () => {
    expect(readme).toMatch(
      /`output: "export"` has no middleware; its\s+`defineRouting` is checked during `next build`/,
    );
  });
});

describe("domains() without domains data, and the caller's use list", () => {
  it("use: [domains()] without `domains` is a configuration error (use_unused)", () => {
    expect(() =>
      defineRouting({ locales: ["en"], defaultLocale: "en", use: [domains()] } as RoutingConfig),
    ).toThrow(expect.objectContaining({ code: "use_unused" }));
  });
  it("the hint of use_missing shows the call", () => {
    expect(() =>
      defineRouting({
        locales: ["en", "de"],
        defaultLocale: "en",
        domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
      } as RoutingConfig),
    ).toThrow("`use: [domains()]`");
  });
  it("the development build freezes a copy, never the caller's own array", () => {
    const use = [domains()];
    const routing = defineRouting({
      locales: ["en", "de"],
      defaultLocale: "en",
      domains: [{ domain: "a.test", defaultLocale: "en", locales: ["en", "de"] }],
      use,
    } as RoutingConfig);
    expect(Object.isFrozen(use)).toBe(false);
    expect(routing.use).not.toBe(use);
  });
});
