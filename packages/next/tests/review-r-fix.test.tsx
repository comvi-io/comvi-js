/**
 * The final review's fix round on `@comvi/next` (review R, 02.12.2026): one block per item,
 * each seen red before its fix.
 */
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { switchLocalePath } from "../src/routing/utils";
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
