/**
 * Production (`__DEV__` false): the values the cookie rule reads are those the page being left
 * gave on its visit. The provider's own canonical replace (the `as-needed` strip of `/en/…`) is
 * the same visit; a landing page that gives values for the same stripped path does not drop the
 * departing page's values before the decision; a locale the departing page gave an unusable
 * value for (its switch URL is `""`) is never a switch target.
 */
import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "../helpers/payload";

vi.mock("next/navigation.js", () => ({ usePathname: () => window.location.pathname }));
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

import { RoutedProvider as I18nProvider } from "../../src/routing/Boundary";
import { MapCookieRule } from "../../src/client/MapCookieRule";
import { LocaleParams } from "../../src/routing/LocaleParams";
import { resetCommittedLocale } from "../../src/routing/context";
import type { LocaleParamsValue, RoutingConfig } from "../../src/routing/types";
import { asData } from "../helpers/table";

const page = (routing: RoutingConfig, locale: string, values?: LocaleParamsValue) => (
  <>
    <React.Suspense>
      <MapCookieRule />
    </React.Suspense>
    <I18nProvider payload={payloadFor(locale)} routing={routing}>
      {values ? <LocaleParams value={values} /> : <p>page</p>}
    </I18nProvider>
  </>
);
const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];

beforeEach(() => {
  resetCommittedLocale();
});

it("as-needed: the provider's strip of /en/blog/hello is the same visit; the switch to /de/artikel/hallo records de", async () => {
  document.cookie = "comvi_locale=uk; Path=/";
  const routing: RoutingConfig = asData({
    locales: ["en", "de", "uk"],
    defaultLocale: "en",
    localePrefix: "as-needed",
    pathnames: { "/about": {}, "/blog/[slug]": { de: "/artikel/[slug]", uk: false } },
  });
  const V = { de: { slug: "hallo" } };
  window.history.replaceState(null, "", "/de/about");
  const view = render(page(routing, "de"));
  // the document's first replace waits a task (the App Router's root effects)
  await new Promise((r) => setTimeout(r));
  window.history.pushState(null, "", "/en/blog/hello");
  view.rerender(page(routing, "en", V));
  expect(window.location.pathname).toBe("/blog/hello");
  // Next's router renders again after a native history.replaceState
  view.rerender(page(routing, "en", V));
  window.history.pushState(null, "", "/de/artikel/hallo");
  view.rerender(page(routing, "de", V));
  expect(cookie()).toBe("de");
  view.unmount();
});

const NO_DE: RoutingConfig = asData({
  locales: ["en", "de", "uk"],
  defaultLocale: "en",
  localePrefix: "always",
  pathnames: { "/blog/[slug]": { de: false } },
});

it("a landing page with values for the same stripped path keeps the departing page's: /en/blog/hello (uk: pryvit) → /uk/blog/hello keeps de", () => {
  document.cookie = "comvi_locale=de; Path=/";
  window.history.replaceState(null, "", "/en/blog/hello");
  const view = render(page(NO_DE, "en", { uk: { slug: "pryvit" } }));
  window.history.pushState(null, "", "/uk/blog/hello");
  view.rerender(page(NO_DE, "uk", { en: { slug: "hi" } }));
  expect(cookie()).toBe("de");
  view.unmount();
});

it("a locale the departing page gave an unusable value is no switch target: /en/blog/hello (uk: '') → /uk/blog/hello keeps de", () => {
  document.cookie = "comvi_locale=de; Path=/";
  window.history.replaceState(null, "", "/en/blog/hello");
  const view = render(page(NO_DE, "en", { uk: { slug: "" } }));
  window.history.pushState(null, "", "/uk/blog/hello");
  view.rerender(page(NO_DE, "uk"));
  expect(cookie()).toBe("de");
  view.unmount();
});

it("the switch the departing page names still records: /en/blog/hello (uk: pryvit) → /uk/blog/pryvit records uk", () => {
  document.cookie = "comvi_locale=de; Path=/";
  window.history.replaceState(null, "", "/en/blog/hello");
  const view = render(page(NO_DE, "en", { uk: { slug: "pryvit" } }));
  window.history.pushState(null, "", "/uk/blog/pryvit");
  view.rerender(page(NO_DE, "uk", { en: { slug: "hello" } }));
  expect(cookie()).toBe("uk");
  view.unmount();
});

it("two on the page: a new value for the outer one leaves the visit the values the switcher shows", () => {
  document.cookie = "comvi_locale=de; Path=/";
  const two = (de: string) => (
    <>
      <MapCookieRule />
      <I18nProvider payload={payloadFor("en")} routing={NO_DE}>
        <LocaleParams value={{ uk: { slug: de } }}>
          <LocaleParams value={{ uk: { slug: "pryvit" } }}>x</LocaleParams>
        </LocaleParams>
      </I18nProvider>
    </>
  );
  window.history.replaceState(null, "", "/en/blog/hello");
  const view = render(two("alt"));
  view.rerender(two("neu"));
  window.history.pushState(null, "", "/uk/blog/pryvit");
  view.rerender(
    <>
      <MapCookieRule />
      <I18nProvider payload={payloadFor("uk")} routing={NO_DE}>
        <p>page</p>
      </I18nProvider>
    </>,
  );
  expect(cookie()).toBe("uk");
  view.unmount();
});

/**
 * On `/en/blog/hello`, cookie `de`: the page shows `before`, then `after` without a navigation,
 * and the visitor goes to `to` (a plain link). The change can be the click's own (a menu that
 * closes): what the page gave before it is still a switch.
 */
function afterChange(before: React.ReactNode, after: React.ReactNode, to: string) {
  resetCommittedLocale();
  document.cookie = "comvi_locale=de; Path=/";
  const on = (locale: string, children: React.ReactNode) => (
    <>
      <MapCookieRule />
      <I18nProvider payload={payloadFor(locale)} routing={NO_DE}>
        {children}
      </I18nProvider>
    </>
  );
  window.history.replaceState(null, "", "/en/blog/hello");
  const view = render(on("en", before));
  view.rerender(on("en", after));
  window.history.pushState(null, "", to);
  view.rerender(on("uk", <p>page</p>));
  const recorded = cookie();
  view.unmount();
  return recorded;
}
const outer = (children: React.ReactNode) => (
  <LocaleParams value={{ uk: { slug: "alt" } }}>{children}</LocaleParams>
);
const inner = (value: LocaleParamsValue | null) => <LocaleParams value={value}>x</LocaleParams>;
const pryvit = { uk: { slug: "pryvit" } };

it.each([
  ["unmounted", outer("x")],
  ["given `null`", outer(inner(null))],
])(
  "the inner of two is %s: the switch is to the outer one's values, or was to its own",
  (_n, after) => {
    expect(afterChange(outer(inner(pryvit)), after, "/uk/blog/alt")).toBe("uk");
    expect(afterChange(outer(inner(pryvit)), after, "/uk/blog/pryvit")).toBe("uk");
    expect(afterChange(outer(inner(pryvit)), after, "/uk/blog/hello")).toBe("de");
  },
);

it.each([
  ["unmounted", <p key="p">page</p>],
  ["given `null`", inner(null)],
])("the only one is %s: the switch is to the slug on screen, or was to its values", (_n, after) => {
  expect(afterChange(inner(pryvit), after, "/uk/blog/hello")).toBe("uk");
  expect(afterChange(inner(pryvit), after, "/uk/blog/pryvit")).toBe("uk");
  expect(afterChange(inner(pryvit), after, "/uk/blog/other")).toBe("de");
});

/** Another provider on the page, with its own `<LocaleParams>`. */
const second = (children: React.ReactNode) => (
  <I18nProvider payload={payloadFor("en")} routing={NO_DE}>
    {children}
  </I18nProvider>
);

it.each([
  ["around one another", outer(inner(pryvit))],
  [
    "of two providers",
    <>
      {inner(pryvit)}
      {second(inner({ uk: { slug: "alt" } }))}
    </>,
  ],
])("two on the page, %s: a switch to the values of each one is a switch", (_n, page) => {
  // A switcher inside the outer one uses its values, one outside both the inner one's
  for (const [slug, cookie] of [
    ["alt", "uk"],
    ["pryvit", "uk"],
    ["hello", "de"],
    ["other", "de"],
  ])
    expect([slug, afterChange(page, page, `/uk/blog/${slug}`)]).toEqual([slug, cookie]);
});

it.each(["alt", "pryvit"])(
  "two on the page that stay mounted under another URL of it: a switch to /uk/blog/%s records uk",
  (slug) => {
    document.cookie = "comvi_locale=de; Path=/";
    window.history.replaceState(null, "", "/blog/hello");
    const at = (locale: string, children: React.ReactNode) => (
      <>
        <MapCookieRule />
        <I18nProvider payload={payloadFor(locale)} routing={NO_DE}>
          {children}
        </I18nProvider>
      </>
    );
    const both = outer(inner(pryvit));
    const view = render(at("en", both));
    window.history.pushState(null, "", "/en/blog/hello");
    view.rerender(at("en", both));
    window.history.pushState(null, "", `/uk/blog/${slug}`);
    view.rerender(at("uk", <p>page</p>));
    expect(cookie()).toBe("uk");
    view.unmount();
  },
);

it("an instance that never had values, in another provider, changes nothing", () => {
  const before = (
    <>
      {inner(pryvit)}
      {second("x")}
    </>
  );
  const after = (
    <>
      {inner(pryvit)}
      {second(inner(null))}
    </>
  );
  expect(afterChange(before, after, "/uk/blog/pryvit")).toBe("uk");
  expect(afterChange(before, after, "/uk/blog/hello")).toBe("de");
});
