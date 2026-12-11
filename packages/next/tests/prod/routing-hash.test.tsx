// @vitest-environment node
/**
 * Production: the routed server provider hands the browser no routing hash (the staleness check
 * is development's, `tests/routing-staleness.test.tsx`).
 */
import { type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { createI18n } from "@comvi/core";
import { I18nProvider } from "../../src/server/RoutedProvider";
import type { ServerInstance } from "../../src/server/getI18n";

describe("production: the routed server provider", () => {
  it("hands the boundary payload, settings and children only (no `h`)", () => {
    const i18n = createI18n({ locale: "en", timeZone: "UTC" }) as ServerInstance;
    const routing = { locales: ["en"], defaultLocale: "en", pathnames: {}, use: [] } as never;

    const el = I18nProvider({ i18n, routing, children: "x" }) as ReactElement<object>;

    expect(Object.keys(el.props).sort()).toEqual(["children", "payload", "settings"]);
  });
});
