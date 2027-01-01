/**
 * A saved catalog on a Vite dev server, put in place in the open page: no reload, no lost state.
 * `comviTypes()` of `@comvi/vite-plugin` and the Nuxt module run it over their catalogs.
 *
 * The rule: after a save, no instance on the page holds an earlier version of that file. The page
 * keeps, per file edited since it began, the earlier versions' fingerprints and the current
 * messages, and looks at every catalog of an instance on a save and on each later change: an
 * earlier version is replaced through `i18n.add()`, and what cannot be told reloads the page (one
 * slow to connect, a second time). A page that begins after the save has no edits, so it has
 * nothing to reload for.
 */
import fs from "node:fs";
import { flat, type CatalogInput } from "./v2/flat";
import { localeKey, type LocalSource } from "./v2/local";

const EVENT = "comvi:catalog";
const READY = "comvi:ready";
const SCRIPT = "\0virtual:comvi-hot";
/** Versions remembered per file: a page with an older one reloads. */
const VERSIONS = 10;
/** Longer than the 50 ms in which Vite's watcher may leave out a second write of a file. */
const SETTLE_MS = 60;
const SETTLE_READS = 10;

type Messages = Readonly<Record<string, string>>;

/** What a save sends the page. A pair is `localeKey(locale) + ":" + namespace`. */
export interface CatalogUpdate {
  pair: string;
  /** Left out for a file Vite has never served: the browser may not be allowed to read it. */
  messages?: Messages;
  /** The fingerprint of the messages. */
  sum: string;
  /** The fingerprints of the saved file's versions; none: Vite has never served it. */
  own: string[];
  /** `pair fingerprint` of each served file as it is now. */
  served: string[];
}

type Slot = { m: Messages; p?: Messages };
/** An instance as the core's development build lists it on `window.__COMVI_DEV__`. */
interface Entry {
  v: number;
  i: {
    add(locale: string, messages: Messages, ns: string): void;
    on(listener: () => void): unknown;
  };
  /** The catalogs by namespace and locale, the failed loads. */
  s(): { c: Record<string, Record<string, Slot>>; b: string[] };
}

/**
 * The messages as one short string, whatever the order of the keys. An empty message is an
 * untranslated one to the core, so it counts as absent.
 */
export function fingerprint(messages: Messages): string {
  const text = JSON.stringify(
    Object.keys(messages)
      .filter((key) => messages[key])
      .sort()
      .map((key) => [key, messages[key]]),
  );
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${hash >>> 0}`;
}

/** The page's side. Served as its own source (`toString()`), so it names nothing outside itself. */
export function hotClient(
  hot: {
    on(event: "comvi:catalog", listener: (update: CatalogUpdate) => void): void;
    on(event: "comvi:ready", listener: () => void): void;
    send(event: string, data?: number): void;
  },
  sum: typeof fingerprint,
  key: typeof localeKey,
  page: {
    __COMVI_DEV__?: Set<WeakRef<Entry>>;
    document?: unknown;
    location: { reload(): void };
  },
): void {
  const ready = () => {
    // Asked back for its age: a message sent before the connection is up waits for it.
    hot.on("comvi:ready", () => hot.send("comvi:ready", performance.now()));
    hot.send("comvi:ready");
  };
  // A module worker loads Vite's client too; the server reloads the page for it.
  if (!page.document) return ready();
  /** By pair: a file edited since the page began, its earlier versions in `old`. */
  const edits = new Map<string, { messages?: Messages; sum: string; old: Set<string> }>();
  let served = new Set<string>();
  /**
   * The base of each catalog an instance held when last looked at. Another one is a new arrival:
   * `add()` leaves the base as it is, a load that ends makes a new one under what was added.
   */
  const seen = new WeakMap<Entry, Map<string, Messages>>();
  const sums = new WeakMap<Slot, string>();
  let off = false;
  const orReload = (work: () => boolean) => {
    try {
      if (work()) return;
    } catch {
      // As below.
    }
    page.location.reload();
  };
  const pairOf = (locale: string, ns: string) => `${key(locale)}:${ns}`;
  /** `false`: the instance holds what may be an earlier version. `saved`: the save just made. */
  const check = (entry: Entry, saved?: CatalogUpdate): boolean => {
    const { c, b } = entry.s();
    if (b.some((k) => edits.has(pairOf(...(k.split("\0") as [string, string]))))) return false;
    const before = seen.get(entry);
    const held = new Map<string, Messages>();
    for (const [ns, locales] of Object.entries(c))
      for (const [locale, slot] of Object.entries(locales)) {
        const id = `${locale}:${ns}`;
        const pair = pairOf(locale, ns);
        const now = sums.get(slot) ?? sum({ ...slot.m, ...slot.p });
        sums.set(slot, now);
        held.set(id, slot.m);
        const edit = edits.get(pair);
        if (edit?.old.has(now)) {
          if (!edit.messages) return false;
          const patch: Record<string, string> = Object.create(null);
          // `add()` takes no key away: an empty message is what the core reads as a missing one.
          for (const k of Object.keys({ ...slot.m, ...slot.p })) patch[k] = "";
          for (const [k, message] of Object.entries(edit.messages)) patch[k] = message;
          entry.i.add(locale, patch, ns);
          // A large patch makes a new base too: look again, at what the instance holds now.
          return check(entry, saved);
        } else if (
          now !== edit?.sum &&
          !served.has(`${pair} ${now}`) &&
          // After a save of a served file any catalog no file explains may come from it, through a
          // loader. Later: a new one of an edited pair, or an earlier version under another pair.
          ((saved && (saved.own.length || pair === saved.pair)) ||
            (edit && before?.get(id) !== slot.m) ||
            [...edits.values()].some(({ old }) => old.has(now)))
        )
          return false;
      }
    seen.set(entry, held);
    return true;
  };
  const follow = (ref: WeakRef<Entry>) => {
    const entry = ref.deref();
    if (!entry) return;
    try {
      if (entry.v !== 1) throw new Error(`entry version ${entry.v}`);
      entry.i.on(() => edits.size && orReload(() => check(entry)));
    } catch (error) {
      if (!off)
        console.warn("[@comvi] a saved catalog reloads this page: no in-place updates.", error);
      off = true;
      return;
    }
    if (edits.size) orReload(() => check(entry));
  };
  const refs = (page.__COMVI_DEV__ ||= new Set());
  const add = refs.add;
  refs.add = (ref) => {
    add.call(refs, ref);
    follow(ref);
    return refs;
  };
  refs.forEach(follow);

  hot.on("comvi:catalog", (update) =>
    orReload(() => {
      const { pair, messages, own, sum: now } = update;
      const last = edits.get(pair);
      const old = new Set([...(last ? [...last.old, last.sum] : []), ...own]);
      old.delete(now);
      edits.set(pair, { messages, sum: now, old });
      served = new Set(update.served);
      const entries = [...refs].flatMap((ref) => ref.deref() ?? (refs.delete(ref), []));
      return !off && entries.length > 0 && entries.every((entry) => check(entry, update));
    }),
  );
  ready();
}

const cleanUrl = (id: string): string => id.replace(/[?#].*$/, "");

/** A module of either Vite module graph (Vite 5's one, Vite 6's per environment). */
interface Mod {
  url: string;
  isSelfAccepting?: boolean;
  importers: Set<Mod>;
  acceptedHmrDeps: Set<Mod>;
}
const RELOAD = { type: "full-reload", path: "*" } as const;
interface Client {
  send(message: typeof RELOAD | { type: "custom"; event: string; data?: CatalogUpdate }): void;
}
type Graph = { moduleGraph: { onFileChange(file: string): void } };
/** A dev server of Vite 5 to 8. */
interface Server extends Graph {
  // `never`: the two Vite versions of the workspace overload it each in its own way.
  ws: { clients: Set<Client>; on(event: string, listener: never): unknown };
  environments?: Record<string, Graph>;
}

const newState = () => ({
  /** By path: a served file's pair and versions, the oldest first. */
  files: new Map<string, { pair: string; sums: Set<string> }>(),
  /** The timestamps of each file's last events, in order. */
  events: new Map<string, number[]>(),
  /** When each page was asked for its age. */
  asked: new WeakMap<Client, number>(),
  ready: new WeakSet<Client>(),
  /** When the last save was sent. */
  sent: -Infinity,
});
/** What the plugins of one server share, by the server's websocket: a restart makes a new one. */
const servers = new WeakMap<object, ReturnType<typeof newState>>();

/** Whether a web worker imports a module: it has instances of its own, which no page can reach. */
function inWorker(modules: Iterable<Mod>, seen = new Set<Mod>()): boolean {
  for (const mod of modules) {
    if (seen.has(mod)) continue;
    seen.add(mod);
    if (/[?&]worker_file\b/.test(mod.url) || inWorker(mod.importers, seen)) return true;
  }
  return false;
}

/** One file can have two names: a watcher reports a save under a symlink too. */
function realPath(file: string): string {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

function parse(text: string): Messages {
  const json: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (typeof json !== "object" || json === null || Array.isArray(json))
    throw new Error("a catalog is a JSON object of keys to messages");
  return flat(json as CatalogInput);
}

function remember(sums: Set<string>, messages: Messages): void {
  const sum = fingerprint(messages);
  sums.delete(sum);
  sums.add(sum);
  if (sums.size > VERSIONS) sums.delete(sums.values().next().value!);
}

/**
 * The server's side, for the catalogs `layouts` names. `hooks` go into a plugin that comes before
 * the others (`enforce: "pre"`), `open()` into its `configureServer`; `save()` is for its
 * hot-update hook.
 */
export function catalogHot(
  layouts: readonly LocalSource[],
  onError?: (file: string, message: string) => void,
) {
  let { files } = newState();
  let client: string | undefined;

  const pairOf = (file: string): string | undefined => {
    for (const layout of layouts) {
      const ref = layout.namespaceOf(file);
      if (ref) return `${localeKey(ref.locale)}:${ref.ns}`;
    }
    return undefined;
  };

  const hooks = {
    resolveId: (id: string) => (id === SCRIPT.slice(1) ? SCRIPT : undefined),
    load: (id: string) =>
      id === SCRIPT
        ? `(${hotClient})(import.meta.hot, ${fingerprint}, ${localeKey}, globalThis);\n`
        : undefined,
    async transform(
      this: { resolve(id: string): Promise<{ id: string } | null> },
      code: string,
      id: string,
      options?: { ssr?: boolean },
    ) {
      if (!layouts.length) return;
      const file = cleanUrl(id);
      const pair = file.endsWith(".json") && pairOf(file);
      if (pair) {
        const sums = files.get(file)?.sums ?? new Set<string>();
        files.set(file, { pair, sums });
        try {
          remember(sums, parse(code));
        } catch {
          // Served without a version, so no page that has it passes. Vite reports the syntax.
        }
      }
      // Vite's client is the one module every page of a dev server loads, a server-rendered page
      // too. Imported when it has run: the script's `import.meta.hot` is made by it. A server
      // environment may resolve it to another id (Nitro: a `file:` URL).
      if (options?.ssr) return;
      client ??= (await this.resolve("/@vite/client").catch(() => null))?.id;
      if (!client || cleanUrl(client) !== file) return;
      return { code: `${code}\nimport("${SCRIPT.slice(1)}");\n`, map: null };
    },
  };

  /** Before the server serves anything. */
  function open({ ws }: Pick<Server, "ws">): void {
    const known = servers.get(ws);
    if (known) {
      files = known.files;
      return;
    }
    const state = { ...newState(), files };
    servers.set(ws, state);
    ws.on(READY, ((age: number | undefined, page: Client) => {
      if (age === undefined) {
        state.asked.set(page, performance.now());
        return page.send({ type: "custom", event: READY });
      }
      state.ready.add(page);
      // Began before the last save and was not connected then. The page began at this moment or
      // later: a slow answer may reload it in vain, and the next page began that much later.
      if ((state.asked.get(page) ?? 0) - age < state.sent) page.send(RELOAD);
    }) as never);
  }

  /**
   * A saved file: `false` leaves it to Vite's own update.
   * `rendered`: a server render has imported a catalog.
   */
  async function save(
    server: Server,
    { file, modules, timestamp }: { file: string; modules: readonly unknown[]; timestamp: number },
    rendered = false,
  ): Promise<boolean> {
    const mods = modules as readonly Mod[];
    const pair = pairOf(file);
    const accepts = (mod: Mod) =>
      mod.isSelfAccepting || [...mod.importers].some((by) => by.acceptedHmrDeps.has(mod));
    // The app may handle this file's update itself.
    if (!pair || (!rendered && mods.some(accepts))) return false;

    const { ws } = server;
    const state = servers.get(ws)!;
    const events = state.events.get(file) ?? [];
    // Another plugin over the same catalogs has it.
    if (events.includes(timestamp)) return true;
    state.events.set(file, events);
    events.push(timestamp);
    if (events.length > VERSIONS) events.shift();
    const worker = inWorker(mods);
    // The event may come before the file is written whole, and a write right after it may have none:
    // read until two reads are equal.
    let text: string | undefined;
    let messages: Messages | undefined;
    let error: unknown;
    let stable = false;
    for (let reads = 0; !stable && reads < SETTLE_READS; reads++) {
      if (reads) await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      // A later save of the file sends its own; a restarted server has pages of its own.
      if (events.at(-1) !== timestamp || server.ws !== ws) return true;
      const last = text;
      text = messages = undefined;
      try {
        text = fs.readFileSync(file, "utf8");
        messages = parse(text);
        stable = text === last;
      } catch (e) {
        error = e;
      }
    }
    const same = [...state.files.keys()].filter((name) => state.files.get(name)!.pair === pair);
    // What was served since the event may be what the file held before that last write.
    for (const { moduleGraph } of Object.values(server.environments ?? { server }))
      for (const name of new Set([file, ...same])) moduleGraph.onFileChange(name);
    if (!messages) {
      // The page keeps what it shows. A file that is gone has an event of its own.
      if (fs.existsSync(file)) onError?.(file, (error as Error).message);
      return true;
    }

    const real = realPath(file);
    const own = new Set<string>();
    for (const name of same) {
      if (realPath(name) !== real) continue;
      const { sums } = state.files.get(name)!;
      remember(sums, messages);
      for (const sum of sums) own.add(sum);
    }
    const served = [...state.files.values()].map((of) => `${of.pair} ${[...of.sums].at(-1)}`);
    const data: CatalogUpdate = { pair, sum: fingerprint(messages), own: [...own], served };
    if (own.size) data.messages = messages;
    // Two files of one pair: which one a page has cannot be told.
    const twin = same.some((name) => realPath(name) !== real && fs.existsSync(name));
    const reload = worker || twin || !stable;
    state.sent = performance.now();
    for (const page of ws.clients)
      page.send(reload || !state.ready.has(page) ? RELOAD : { type: "custom", event: EVENT, data });
    return true;
  }

  return { hooks, open, save };
}
