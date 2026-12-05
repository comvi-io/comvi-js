// @vitest-environment happy-dom
/**
 * `@comvi/core/devtools` after R3-14 H1 / R3-15 (the thin hook): ONE queue entry
 * `{ v, i, x }` on `window.__COMVI__`, spliced out on `destroy()`, and the handle `x` =
 * `{ p: 2, kind: "comvi", read, state, mark, load }`. What moved to the extension and the
 * editor (CSP diagnostics, timeout, cross-copy dedupe, the cache salt, the v1 registry and
 * hook probes, `comvi-<n>` ids) is listed in `docs/design/editor-loader.md` ("The extension
 * owns the rest").
 *
 * happy-dom settles a `<script src>` synchronously on insertion; `hold()` inserts it with
 * its handlers detached, so a test fires `load` / `error` itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n, type I18n } from "../../src/instance";
import { state } from "../../src/internal";
import { devtools, VERSION, type ComviHandle, type ComviQueueEntry } from "../../src/devtools";
import pkg from "../../package.json";

const win = window as { __COMVI__?: unknown; ComviInContextEditor?: unknown };
const scripts = () => Array.from(document.querySelectorAll("script"));

const make = (plugins = [devtools()]) =>
  createI18n({ locale: "en", messages: { en: { hi: "Hi", name: "Hi {n}" } }, plugins });

const entryOf = (i18n: I18n) => (win.__COMVI__ as ComviQueueEntry[]).find((e) => e.i === i18n)!;
const handle = (i18n: I18n): ComviHandle => entryOf(i18n).x;

/** Inserts scripts for real, minus happy-dom's own synchronous settle. */
const hold = () => {
  const root = document.documentElement;
  const append = root.append.bind(root);
  vi.spyOn(root, "append").mockImplementation((...nodes) => {
    for (const node of nodes) {
      const s = node as HTMLScriptElement;
      const { onload, onerror } = s;
      s.onload = s.onerror = null;
      append(s);
      s.onload = onload;
      s.onerror = onerror;
    }
  });
};

// The default is an `error` plus a logged exception; tests settle scripts themselves.
const settings = (
  window as unknown as { happyDOM: { settings: { handleDisabledFileLoadingAsSuccess: boolean } } }
).happyDOM.settings;

const reset = () => {
  delete win.__COMVI__;
  delete win.ComviInContextEditor;
  for (const s of scripts()) s.remove();
};

beforeEach(() => {
  reset();
  settings.handleDisabledFileLoadingAsSuccess = true;
  hold();
});
afterEach(() => {
  settings.handleDisabledFileLoadingAsSuccess = false;
  vi.unstubAllGlobals();
  reset();
});

describe("the queue entry (H1)", () => {
  it("pushes { v, i, x } onto a fresh queue array", () => {
    const i18n = make();
    const q = win.__COMVI__ as ComviQueueEntry[];
    expect(Array.isArray(q)).toBe(true);
    expect(q).toHaveLength(1);
    expect(Object.keys(q[0]).sort()).toEqual(["i", "v", "x"]);
    expect(q[0].v).toBe(pkg.version);
    expect(VERSION).toBe(pkg.version);
    expect(q[0].i).toBe(i18n);
  });

  it("the handle has exactly p, kind, read, state, mark and load; p is 2, kind 'comvi'", () => {
    const x = handle(make());
    expect(Object.keys(x).sort()).toEqual(["kind", "load", "mark", "p", "read", "state"]);
    expect(x.p).toBe(2);
    expect(x.kind).toBe("comvi");
  });

  it("appends to an existing queue (or a consumer's array) instead of replacing it", () => {
    const seen: unknown[] = [];
    const q = Object.assign([] as unknown[], { push: (e: unknown) => seen.push(e) });
    win.__COMVI__ = q;
    const i18n = make();
    expect(win.__COMVI__).toBe(q);
    expect(seen).toHaveLength(1);
    expect((seen[0] as ComviQueueEntry).i).toBe(i18n);
  });

  it("destroy() splices its own entry out and leaves the others", () => {
    const a = make();
    const b = make();
    const other = { v: "0.0.1" };
    (win.__COMVI__ as unknown[]).unshift(other);
    a.destroy();
    expect((win.__COMVI__ as ComviQueueEntry[]).map((e) => e.i)).toEqual([undefined, b]);
    a.destroy();
    expect(win.__COMVI__).toHaveLength(2);
    b.destroy();
    expect(win.__COMVI__).toEqual([other]);
  });

  it("destroy() removes nothing when its entry is gone already", () => {
    const i18n = make();
    const others = [{ v: "1" }, { v: "2" }];
    win.__COMVI__ = [...others];
    i18n.destroy();
    expect(win.__COMVI__).toEqual(others);
  });

  it("a garbage or throwing global breaks neither construction nor destroy", () => {
    win.__COMVI__ = 42;
    expect(() => make().destroy()).not.toThrow();
    expect(win.__COMVI__).toBe(42);
    Object.defineProperty(window, "__COMVI__", {
      configurable: true,
      get() {
        throw new Error("hostile");
      },
    });
    expect(() => make().destroy()).not.toThrow();
  });

  it("without a window (SSR) it does nothing", () => {
    vi.stubGlobal("window", undefined);
    const i18n = make();
    vi.unstubAllGlobals();
    expect(win.__COMVI__).toBeUndefined();
    expect(() => i18n.destroy()).not.toThrow();
  });

  it("a bare instance never touches the global", () => {
    make([]).destroy();
    expect(win.__COMVI__).toBeUndefined();
  });

  it("the instance gets no instanceId and keeps its 12 own keys (R3-14: instanceId removed; setDefaultParams removed 2026-11-11)", () => {
    const i18n = make();
    expect("instanceId" in i18n).toBe(false);
    expect(Object.getOwnPropertyNames(i18n)).toHaveLength(12);
    expect(JSON.stringify(Object.keys(entryOf(i18n)))).not.toMatch(/instanceId/);
  });

  it("nothing is left on globalThis but the queue (no loader slot, no id counter)", () => {
    const before = Object.getOwnPropertySymbols(globalThis);
    make();
    expect(Object.getOwnPropertySymbols(globalThis)).toEqual(before);
  });
});

describe("no request until the extension asks", () => {
  /**
   * Every way a page can start a request is replaced by a recorder: the fetch and beacon
   * calls, the request constructors, and the elements that load a URL (created through
   * `createElement`, `createElementNS` or `new Image()`). `requests()` lists what was
   * attempted, plus any element in the document that carries a URL.
   */
  const watchRequests = () => {
    const seen: string[] = [];
    const record =
      (what: string) =>
      (...args: unknown[]) => {
        seen.push(`${what} ${String(args[0])}`);
      };
    const ctor = (what: string) =>
      vi.fn(function (this: object, ...args: unknown[]) {
        record(what)(...args);
      });
    vi.stubGlobal("fetch", vi.fn(record("fetch")));
    vi.stubGlobal("XMLHttpRequest", ctor("XMLHttpRequest"));
    vi.stubGlobal("WebSocket", ctor("WebSocket"));
    vi.stubGlobal("EventSource", ctor("EventSource"));
    vi.stubGlobal("Image", ctor("Image"));
    vi.spyOn(navigator, "sendBeacon").mockImplementation((url) => {
      record("sendBeacon")(url);
      return true;
    });
    const loaders = /^(script|link|img|iframe|frame|object|embed|audio|video|source)$/i;
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (loaders.test(tag)) record("createElement")(tag);
      return create(tag);
    }) as typeof document.createElement);
    const createNS = document.createElementNS.bind(document);
    vi.spyOn(document, "createElementNS").mockImplementation(((ns: string, tag: string) => {
      if (loaders.test(tag)) record("createElementNS")(tag);
      return createNS(ns, tag);
    }) as typeof document.createElementNS);
    return () => [
      ...seen,
      ...Array.from(
        document.querySelectorAll("[src],[href]"),
        (el) => `in the document ${el.outerHTML}`,
      ),
    ];
  };

  it("setup, read, state, mark and destroy start no request of any kind", async () => {
    const requests = watchRequests();
    const i18n = make();
    const x = handle(i18n);
    x.read("default", "en");
    x.state();
    x.mark((out) => out);
    i18n.t("hi");
    x.mark(null);
    await new Promise((r) => setTimeout(r, 0));
    i18n.destroy();
    await new Promise((r) => setTimeout(r, 0));
    expect(requests()).toEqual([]);
  });

  it("x.load() is the first request, and the recorder sees it", () => {
    const requests = watchRequests();
    const x = handle(make());
    expect(requests()).toEqual([]);
    void x.load("1.2.3").catch(() => {});
    // (happy-dom's createElement goes through createElementNS, so both recorders fire.)
    expect(requests()).toEqual(
      expect.arrayContaining([
        "createElement script",
        expect.stringContaining('src="https://cdn.jsdelivr.net/npm/@comvi/editor@1.2.3/'),
      ]),
    );
  });
});

describe("x.read and x.state", () => {
  it("read(ns, locale) gives the pair's messages as written, the added ones included", () => {
    const i18n = make();
    i18n.add("en", { hi: "Hello" });
    const x = handle(i18n);
    x.mark((out) => `[${out}]`);
    expect(x.read("default", "en")).toEqual({ hi: "Hello", name: "Hi {n}" });
    expect(x.read("default", "de")).toEqual({});
    expect(x.read("shop", "en")).toEqual({});
  });

  it("read() takes two parameters: a third one cannot stand in for the pair", () => {
    const x = handle(make());
    expect(x.read.length).toBe(2);
    const fake = { m: { evil: "E" } };
    expect((x.read as (...a: unknown[]) => unknown)("default", "en", fake)).toEqual({
      hi: "Hi",
      name: "Hi {n}",
    });
  });

  it("state() is the published state as of the call, with the active namespaces", () => {
    const i18n = make();
    const x = handle(i18n);
    const s = x.state();
    expect(s).toMatchObject({ ...state(i18n) });
    expect(s.ns).toEqual(["default"]);
    i18n.add("en", { x: "X" });
    expect(x.state().rev).toBe(state(i18n).rev);
    expect(x.state().c).toBe(state(i18n).c);
  });

  it("state().ns lists every active namespace: empty, failed and loading ones too", async () => {
    let fail = true;
    const i18n = createI18n({
      locale: "en",
      namespaces: ["default", "shop"],
      onError: () => {},
      loader: (_l, ns) =>
        ns == "shop" && fail ? Promise.reject(new Error("down")) : Promise.resolve({}),
      plugins: [devtools()],
    });
    const x = handle(i18n);
    // Two namespaces, neither with a catalog yet (both loading).
    expect(x.state().ns).toEqual(["default", "shop"]);
    await i18n.ready;
    // `shop` failed; it is still active.
    expect(x.state().c.shop).toBeUndefined();
    expect(x.state().ns).toEqual(["default", "shop"]);
    fail = false;
    // Activated with nothing to load and nothing published: still listed.
    const bare = createI18n({ locale: "en", plugins: [devtools()] });
    void bare.load("help");
    expect(handle(bare).state().ns).toEqual(["default", "help"]);
    // The active set growing is a published change, even with nothing to load (protocol 2);
    // activating it again, with nothing to load, is not.
    expect(handle(bare).state().rev).toBe(1);
    void bare.load("help");
    void bare.load("default");
    expect(handle(bare).state().rev).toBe(1);
    // The handle of an instance whose namespaces differ only by an empty one differs.
    const one = createI18n({ locale: "en", plugins: [devtools()] });
    expect(handle(one).state().ns).toEqual(["default"]);
  });
});

describe("x.mark guards", () => {
  it("a value that is not a function clears the hook instead of breaking t()", () => {
    const i18n = make();
    const x = handle(i18n);
    x.mark((out) => `[${out}]`);
    expect(i18n.t("hi")).toBe("[Hi]");
    for (const v of ["x", 42, {}, undefined] as unknown[]) {
      x.mark(v as never);
      expect(state(i18n).mk).toBeNull();
      expect(i18n.t("hi")).toBe("Hi");
    }
  });

  it("after destroy() mark() changes nothing: no new state, t() unmarked", () => {
    const i18n = make();
    const x = handle(i18n);
    const s = state(i18n);
    i18n.destroy();
    x.mark((out) => `[${out}]`);
    expect(state(i18n)).toBe(s);
    expect(i18n.t("hi")).toBe("Hi");
  });
});

describe("x.load(version?) — the editor on the page (R3-15)", () => {
  const BASE = "https://cdn.jsdelivr.net/npm/@comvi/editor@";

  it.each([
    // No version: the editor of this core's own version, never a moving `latest` (lot K1 item 4).
    [undefined, VERSION],
    ["latest", "latest"],
    ["1.2.3", "1.2.3"],
    ["0.8.0-rc.1", "0.8.0-rc.1"],
    ["0.0.0", "0.0.0"],
    ["10.20.30", "10.20.30"],
    ["1.0.0-alpha.0.x-y", "1.0.0-alpha.0.x-y"],
    ["1.0.0-0a.1", "1.0.0-0a.1"],
    // Exactly 64 characters: the longest version accepted.
    ["1.2.3-" + "a".repeat(58), "1.2.3-" + "a".repeat(58)],
  ])("version %j → one script for the fixed host and path", (v, as) => {
    void handle(make())
      .load(v)
      .catch(() => {});
    expect(scripts().map((s) => s.src)).toEqual([`${BASE}${as}/dist/standalone.iife.js`]);
  });

  it("resolves with the editor global once the script ran", async () => {
    const p = handle(make()).load("1.2.3");
    const editor = { activate() {} };
    win.ComviInContextEditor = editor;
    scripts()[0].onload!(new Event("load"));
    await expect(p).resolves.toBe(editor);
  });

  it("rejects when the script ran but left no editor", async () => {
    const p = handle(make()).load();
    scripts()[0].onload!(new Event("load"));
    await expect(p).rejects.toThrow(/\[@comvi\/core\/devtools\] no editor/);
  });

  it("rejects with an Error when the script fails", async () => {
    const p = handle(make()).load();
    scripts()[0].onerror!(new Event("error"));
    await expect(p).rejects.toThrow(/\[@comvi\/core\/devtools\] load failed/);
    await expect(p).rejects.toBeInstanceOf(Error);
  });

  it.each([
    "https://evil.example/x.js",
    "//evil.example/x.js",
    "../../evil",
    "1.2.3/../../x",
    "1.2.3?x=1",
    "1.2.3#x",
    "1.2.3%2F..",
    "1.2",
    "",
    "latest/x",
    " 1.2.3",
    "LATEST",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "1.2.3-",
    "1.2.3-..",
    "1.2.3-a..b",
    "1.2.3-a_b",
    "1.2.3-01",
    "1.2.3-rc.01",
    "1.2.3+build",
    "1.2.3.4",
    // Well formed but past 64 characters: refused before the pattern runs.
    "1.2.3-" + "a".repeat(59),
  ])("never a URL: %j rejects and creates no script", async (v) => {
    const x = handle(make());
    let threw = false;
    let p: Promise<unknown> | undefined;
    try {
      p = x.load(v);
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
    const e = await p!.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TypeError);
    expect((e as Error).message).toBe(`[@comvi/core/devtools] bad version ${v}`);
    expect(scripts()).toEqual([]);
  });

  it("a value that is not a string is read once, as a string", async () => {
    let reads = 0;
    const sneaky = {
      toString: () => (reads++ ? "https://evil.example/x" : "1.2.3"),
    } as unknown as string;
    void handle(make())
      .load(sneaky)
      .catch(() => {});
    expect(reads).toBe(1);
    expect(scripts()[0].src).toBe(`${BASE}1.2.3/dist/standalone.iife.js`);
  });

  it("a synchronous throw on the src assignment (Trusted Types) rejects, never throws", async () => {
    const real = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = real(tag);
      Object.defineProperty(el, "src", {
        set() {
          throw new TypeError("This document requires 'TrustedScriptURL' assignment.");
        },
      });
      return el;
    });
    const x = handle(make());
    let p: Promise<unknown> | undefined;
    expect(() => (p = x.load("1.2.3"))).not.toThrow();
    await expect(p).rejects.toThrow(/TrustedScriptURL/);
    expect(scripts()).toEqual([]);
  });

  it("no document element rejects, never throws", async () => {
    const x = handle(make());
    vi.spyOn(document, "documentElement", "get").mockReturnValue(null as never);
    let p: Promise<unknown> | undefined;
    expect(() => (p = x.load())).not.toThrow();
    await expect(p).rejects.toThrow();
  });

  it("nothing is cached: a second call loads again", () => {
    const x = handle(make());
    void x.load().catch(() => {});
    void x.load().catch(() => {});
    expect(scripts()).toHaveLength(2);
  });
});
