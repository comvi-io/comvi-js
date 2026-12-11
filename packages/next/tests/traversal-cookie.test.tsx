/**
 * Back and Forward in the browser under `as-needed`: a traversal that lands on the default
 * locale's unprefixed URL (where a named switch to it landed) records the locale the page shows,
 * as a traversal to another locale's prefixed URL does. A plain link to that URL records nothing.
 */
import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { payloadFor } from "./helpers/payload";
import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { resetCommittedLocale } from "../src/routing/context";
import type { RoutingConfig } from "../src/routing/types";

const page = (routing: RoutingConfig, locale: string) => (
  <I18nProvider payload={payloadFor(locale)} routing={routing}>
    <p>page</p>
  </I18nProvider>
);
const cookie = () => /(?:^|; )comvi_locale=([^;]*)/.exec(document.cookie)?.[1];
const setCookie = (value: string) => {
  document.cookie = `comvi_locale=${value}; Path=/`;
};

/** A document load, then navigations: a push (a link) or a traversal (Back, Forward). */
function visit(routing: RoutingConfig, first: string, locale: string) {
  window.history.replaceState(null, "", first);
  const view = render(page(routing, locale));
  return {
    push(path: string, next: string) {
      window.history.pushState(null, "", path);
      view.rerender(page(routing, next));
    },
    /** Back or Forward, the page rendered after the `popstate` event. */
    traverse(path: string, next: string) {
      window.history.replaceState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      view.rerender(page(routing, next));
    },
    /** Back or Forward, the page rendered inside a `popstate` listener that runs first (Next's). */
    traverseInside(path: string, next: string) {
      window.history.replaceState(null, "", path);
      // The test DOM has no `window.event`; a browser sets it while a listener runs.
      const render = (event: Event) => {
        Object.defineProperty(window, "event", { value: event, configurable: true });
        try {
          view.rerender(page(routing, next));
        } finally {
          delete (window as { event?: Event }).event;
        }
      };
      window.addEventListener("popstate", render, { capture: true, once: true });
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
  };
}

beforeEach(() => {
  resetCommittedLocale();
  document.cookie = "comvi_locale=; Path=/; Max-Age=0";
});

describe.each(["as-needed", "prefix-and-default"] as const)("%s", (localePrefix) => {
  const routing: RoutingConfig = { locales: ["en", "de", "uk"], defaultLocale: "en", localePrefix };

  it("a switch to de, to en, Back, Forward: the cookie follows the page", () => {
    const go = visit(routing, "/uk/about", "uk");
    go.push("/de/about", "de");
    expect(cookie()).toBe("de");
    // the named switch to en: the middleware records en on /en/about and redirects to /about
    setCookie("en");
    go.push("/about", "en");
    go.traverse("/de/about", "de");
    expect(cookie()).toBe("de");
    go.traverse("/about", "en");
    expect(cookie()).toBe("en");
  });

  it("the same when the page renders inside a `popstate` listener that runs first", () => {
    const go = visit(routing, "/de/about", "de");
    setCookie("en");
    go.push("/about", "en");
    go.traverseInside("/de/about", "de");
    expect(cookie()).toBe("de");
    go.traverseInside("/about", "en");
    expect(cookie()).toBe("en");
  });

  it("however the entry was first reached: a plain link to /pricing keeps de, Back to it from /de/contact records en", () => {
    const go = visit(routing, "/de/about", "de");
    setCookie("de");
    go.push("/pricing", "en");
    expect(cookie()).toBe("de");
    go.push("/de/contact", "de");
    go.traverse("/pricing", "en");
    expect(cookie()).toBe("en");
  });

  it("a plain link to the unprefixed URL records nothing", () => {
    const go = visit(routing, "/de/about", "de");
    setCookie("de");
    go.push("/about", "en");
    expect(cookie()).toBe("de");
  });
});

it("`never`: a traversal records nothing (no URL names a locale)", () => {
  const routing: RoutingConfig = {
    locales: ["en", "de"],
    defaultLocale: "en",
    localePrefix: "never",
  };
  setCookie("de");
  const go = visit(routing, "/about", "de");
  go.push("/contact", "de");
  go.traverse("/about", "en");
  expect(cookie()).toBe("de");
});
