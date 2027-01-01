/**
 * Every combination of what decides a hydration's flags, instead of the ones somebody thought of:
 * the browser's first render must read what the server's render read, and no change of a flag may
 * go unpublished after the first mount.
 */
import { expect, it } from "vitest";
import type { I18n, I18nOptions, Plugin } from "../../src/instance";
import { available, coming, core } from "../../src/internal";
import { handover } from "../../src/ssr";
import { make, manualLoader } from "./helpers";

const cases = <T extends Record<string, readonly unknown[]>>(o: T) =>
  Object.entries(o).reduce<Record<string, unknown>[]>(
    (all, [k, vs]) => all.flatMap((c) => vs.map((v) => ({ ...c, [k]: v }))),
    [{}],
  ) as { [K in keyof T]: T[K][number] }[];

const flags = (i: I18n, n = "shop") => {
  const s = core(i).s();
  return `ready=${!!available(i, s, n)} fetching=${!!coming(i, s, n)}`;
};

const CASES = cases({
  /** What the server's loads gave `shop`: for `en`, for the fallback. */
  en: ["text", "failed"],
  fallback: [undefined, "en", "fr", "de"],
  fallbackLoad: ["text", "failed"],
  /** Is `shop` in the `namespaces` option? */
  pinned: [true, false],
  /** What the browser's plugin does during the creation. */
  plugin: ["none", "fr", "de", "fr, then en", "loads shop"],
  /** The order the browser's loads settle in, and whether the last of them fails. */
  order: ["first in first out", "last in first out"],
  failing: ["none", "all", "fr:shop", "fr:default"],
} as const);

it(`the first render in the browser reads the server's flags, and every later change is published (${CASES.length} cases)`, async () => {
  const wrong: string[] = [];
  for (const c of CASES) {
    const opts = {
      locale: "en",
      timeZone: "UTC",
      onError() {},
      ...(c.fallback && { fallbackLocale: c.fallback }),
      namespaces: c.pinned ? ["default", "shop"] : ["default"],
    } satisfies I18nOptions;
    const { i18n: server } = make({
      ...opts,
      loader: async (l: string, n: string) => {
        if (n == "shop" && (l == "en" ? c.en : c.fallbackLoad) == "failed") throw Error("down");
        return { title: `${l}:${n}` };
      },
    });
    await server.ready;
    await server.load("shop").catch(() => {});
    const served = flags(server);
    const payload = JSON.parse(JSON.stringify(handover(server)));

    const l = manualLoader();
    const plugin: Plugin = {
      name: "startup",
      setup: (i) => {
        if (c.plugin == "loads shop") void i.load("shop");
        else if (c.plugin != "none") void i.setLocale(c.plugin.slice(0, 2));
        if (c.plugin == "fr, then en") void i.setLocale("en");
      },
    };
    const { i18n } = make({ ...opts, loader: l.load, plugins: [plugin], ...payload });
    const name = JSON.stringify(c);
    // A switch with nothing to load (the payload has all of the fallback) lands at once: another
    // language from the first render on, so other flags too.
    if (i18n.locale == server.locale && flags(i18n) != served)
      wrong.push(`${name} first render: ${flags(i18n)}, server: ${served}`);

    let seen = flags(i18n);
    i18n.on(() => (seen = flags(i18n)));
    core(i18n).h("shop");
    const check = (at: string) => {
      if (seen != flags(i18n)) wrong.push(`${name} ${at}: published ${seen}, now ${flags(i18n)}`);
    };
    check("mount");
    while (l.pending.size) {
      const open = [...l.pending.keys()];
      const k = open[c.order == "first in first out" ? 0 : open.length - 1];
      await (c.failing == "all" || c.failing == k ? l.fail(k) : l.answer(k, { title: k }));
      check(`after ${k}`);
    }
    if (coming(i18n, core(i18n).s(), "shop")) wrong.push(`${name} end: still fetching`);
    i18n.destroy();
  }

  expect(wrong).toEqual([]);
});
