import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { render as mount } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { vi } from "vitest";
import { createI18n, type Catalog, type I18n, type I18nError, type I18nOptions } from "../src";

/** An instance whose reports are collected instead of printed. */
export const make = (o: I18nOptions): { i18n: I18n; errors: I18nError[] } => {
  const errors: I18nError[] = [];
  const i18n = createI18n({ onError: (e) => errors.push(e), ...o });
  return { i18n, errors };
};

/** Mounts `ui` and flushes: its effects and `onSettled` callbacks (a hold) have run. */
export const render = (ui: Parameters<typeof mount>[0]) => {
  const result = mount(ui);
  flush();
  return result;
};

/** Lets every settled promise chain and the core's development idle-read check run. */
export const tick = () => new Promise((y) => setTimeout(y));

/**
 * A loader whose every request waits until the test answers it: `answer("de:shop")` resolves
 * with the table entry (or `{}`), `fail(key)` rejects; `requested` lists the `locale:ns`
 * requests in order.
 */
export const manualLoader = (table: Record<string, Catalog> = {}) => {
  const pending = new Map<string, { y: (c: Catalog) => void; n: (e: unknown) => void }>();
  const requested: string[] = [];
  const load = vi.fn((locale: string, ns: string, _signal: AbortSignal) => {
    const k = `${locale}:${ns}`;
    requested.push(k);
    return new Promise<Catalog>((y, n) => pending.set(k, { y, n }));
  });
  const one = async (
    k: string,
    f: (p: { y: (c: Catalog) => void; n: (e: unknown) => void }) => void,
  ) => {
    const p = pending.get(k);
    if (!p) throw new Error(`no pending request ${k} (have ${[...pending.keys()]})`);
    pending.delete(k);
    f(p);
    await tick();
  };
  return {
    load,
    requested,
    answer: (k: string, c: Catalog = table[k] || {}) => one(k, (p) => p.y(c)),
    fail: (k: string, e: unknown = new Error(`404 ${k}`)) => one(k, (p) => p.n(e)),
  };
};

/**
 * A browser that received `html`: a container with its elements, the inline scripts of the
 * server render run (they carry what `<Loading>` waited for) after the bootstrap that
 * `generateHydrationScript()` puts in the head. `complaints` is everything Solid printed:
 * a missed hydration key is a warning, not an error.
 */
export const received = (html: string) => {
  (globalThis as { _$HY?: unknown })._$HY = {
    events: [],
    completed: new WeakSet(),
    r: {},
    fe() {},
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = html;
  for (const script of container.querySelectorAll("script")) {
    script.remove();
    new Function(script.textContent!)();
  }
  const print = (...args: unknown[]) => void complaints.push(args.map(String).join(" "));
  const complaints: string[] = [];
  vi.spyOn(console, "error").mockImplementation(print);
  vi.spyOn(console, "warn").mockImplementation(print);
  return { container, complaints };
};

/** The page's own markup: no hydration keys, no hydration scripts. */
export const markup = (html: string) =>
  html
    .replace(/ _hk=\w+/g, "")
    .replace(/<script>.*?<\/script>/gs, "")
    .replace(/<!--.*?-->/g, "");

/** Runs a full garbage collection; what is unreachable is gone after it. */
export const collect = async () => {
  await tick();
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
  await tick();
};
