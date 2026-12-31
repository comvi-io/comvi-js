/**
 * A saved catalog on a Vite dev server, put in place in the open page: no reload, no lost state.
 * `comviTypes()` of `@comvi/vite-plugin` and the Nuxt module run it over their catalogs.
 *
 * The server remembers a fingerprint of every version of each catalog it has served. On a save it
 * sends the new messages and those fingerprints to every page whose script said it is ready, and
 * a reload to the others. The page's script updates the instances through `i18n.add()`, but only
 * when each catalog they hold is one of those versions, of that very file: a loader that changes
 * messages, merges files or reads a CDN does not pass, and the page reloads, as it does without
 * any instance the script can find (no Comvi on the page, or the core's production build).
 *
 * No save is sent again to a page that comes later, so a reload is never the cause of another.
 */
import fs from "node:fs";
import { flat, type CatalogInput } from "./v2/flat";
import { localeKey, type LocalSource } from "./v2/local";

const EVENT = "comvi:catalog";
const READY = "comvi:ready";
const SCRIPT = "\0virtual:comvi-hot";
/** Versions remembered per file: a page with an older one reloads. */
const VERSIONS = 50;
/** Longer than the 50 ms in which Vite's watcher may leave out a second write of a file. */
const SETTLE_MS = 60;
const SETTLE_READS = 10;

type Messages = Readonly<Record<string, string>>;

/** What a save sends the page. A pair is `localeKey(locale) + ":" + namespace`. */
export interface CatalogUpdate {
  pair: string;
  messages: Messages;
  /** The fingerprints of the saved file's versions; none: Vite has never served it. */
  own: string[];
  /** Those of the other files, by pair. */
  others: Record<string, string[]>;
}

/** An instance as the core's development build lists it on `window.__COMVI_DEV__`. */
interface Entry {
  v: number;
  i: {
    add(locale: string, messages: Messages, ns: string): void;
    on(listener: () => void): unknown;
  };
  s(): {
    c: Record<string, Record<string, { m: Messages; p?: Messages }>>;
    b: string[];
  };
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
  const saved = new Map<string, CatalogUpdate>();
  /** The saved pairs an instance has been brought to: what the app does to them later is its own. */
  const settled = new WeakMap<Entry, Set<string>>();
  /** Whatever cannot be told or done ends in a reload, never in an old text. */
  const orReload = (work: () => boolean) => {
    try {
      if (work()) return;
    } catch {
      // As below.
    }
    page.location.reload();
  };
  const pairOf = (locale: string, ns: string) => `${key(locale)}:${ns}`;
  const slots = (entry: Entry) =>
    Object.entries(entry.s().c).flatMap(([ns, locales]) =>
      Object.entries(locales).map(([locale, slot]) => {
        const messages: Messages = { ...slot.m, ...slot.p };
        return { ns, locale, messages, pair: pairOf(locale, ns), sum: sum(messages) };
      }),
    );
  /** Brings each saved pair the instance has not been brought to yet; `false`: it cannot be. */
  const settle = (entry: Entry): boolean => {
    const done = settled.get(entry)!;
    const open = [...saved.values()].filter(({ pair }) => !done.has(pair));
    if (!open.length) return true;
    const failed = entry.s().b.map((k) => pairOf(...(k.split("\0") as [string, string])));
    const held = slots(entry);
    return open.every(({ pair, messages, own, others }) => {
      if (failed.includes(pair)) return false;
      const mine = held.filter((slot) => slot.pair === pair);
      // Not loaded: a load that ends later may still bring the version from before the save.
      if (mine.length) done.add(pair);
      const now = sum(messages);
      return mine.every((slot) => {
        if (slot.sum === now) return true;
        const twin = !!others[pair]?.includes(slot.sum);
        // Two files of one pair: this is the other one, or it cannot be told.
        if (own.includes(slot.sum) === twin) return false;
        if (twin) return true;
        const patch: Record<string, string> = Object.create(null);
        // `add()` takes no key away: an empty message is what the core reads as a missing one.
        for (const k of Object.keys(slot.messages)) patch[k] = "";
        for (const [k, message] of Object.entries(messages)) patch[k] = message;
        entry.i.add(slot.locale, patch, slot.ns);
        return true;
      });
    });
  };
  const follow = (ref: WeakRef<Entry>) =>
    orReload(() => {
      const entry = ref.deref();
      if (!entry) return true;
      if (entry.v !== 1) return false;
      settled.set(entry, new Set());
      entry.i.on(() => orReload(() => settle(entry)));
      return settle(entry);
    });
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
      const { pair, own, others } = update;
      saved.set(pair, update);
      const entries = [...refs].flatMap((ref) => ref.deref() ?? []);
      return (
        entries.length > 0 &&
        // A catalog that is no version of its own file may be this file, changed by a loader or
        // under another locale.
        (!own.length ||
          entries.every((entry) =>
            slots(entry).every(
              (slot) => slot.pair === pair || others[slot.pair]?.includes(slot.sum),
            ),
          )) &&
        entries.every((entry) => {
          settled.get(entry)!.delete(pair);
          return settle(entry);
        })
      );
    }),
  );
  ready();
}

const cleanUrl = (id: string): string => id.replace(/[?#].*$/, "");

/** The plugin context, as far as `transform` needs it: the wrappers have a Vite of their own. */
interface Resolver {
  resolve(id: string): Promise<{ id: string } | null>;
}

/** A module of either Vite module graph (Vite 5's one, Vite 6's per environment). */
interface Mod {
  url: string;
  isSelfAccepting?: boolean;
  importers: Set<Mod>;
  acceptedHmrDeps: Set<Mod>;
}

type Message =
  { type: "custom"; event: string; data?: CatalogUpdate } | { type: "full-reload"; path: "*" };
const RELOAD = { type: "full-reload", path: "*" } as const;

interface Client {
  send(message: Message): void;
}
interface Graph {
  onFileChange(file: string): void;
}
/** A dev server of Vite 5 to 8. */
interface Server {
  ws: {
    clients: Set<Client>;
    // `never`: the two Vite versions of the workspace overload it each in its own way.
    on(event: string, listener: never): unknown;
  };
  moduleGraph: Graph;
  environments?: Record<string, { moduleGraph: Graph }>;
}

/** By file: its pair, and the fingerprints of the versions served, the oldest first. */
type Files = Map<string, { pair: string; sums: Set<string> }>;

/** What the plugins of one server share, by the server's websocket. */
const servers = new WeakMap<
  object,
  { files: Files; ready: WeakSet<Client>; newest: Map<string, number>; sent: number }
>();

/** Whether a web worker imports a module: it has instances of its own, which no page can reach. */
function inWorker(modules: Iterable<Mod>, seen = new Set<Mod>()): boolean {
  for (const mod of modules) {
    if (seen.has(mod)) continue;
    seen.add(mod);
    if (/[?&]worker_file\b/.test(mod.url) || inWorker(mod.importers, seen)) return true;
  }
  return false;
}

/** `undefined`: there is no such file. */
function realPath(file: string): string | undefined {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return undefined;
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
  let files: Files = new Map();
  let client: string | undefined;

  const pairOf = (file: string): string | undefined => {
    for (const layout of layouts) {
      const ref = layout.namespaceOf(file);
      if (ref) return `${localeKey(ref.locale)}:${ref.ns}`;
    }
    return undefined;
  };

  const hooks = {
    resolveId(id: string) {
      if (id === SCRIPT.slice(1)) return SCRIPT;
    },
    load(id: string) {
      if (id === SCRIPT)
        return `(${hotClient})(import.meta.hot, ${fingerprint}, ${localeKey}, globalThis);\n`;
    },
    async transform(this: Resolver, code: string, id: string, options?: { ssr?: boolean }) {
      if (!layouts.length) return;
      const file = cleanUrl(id);
      const pair = file.endsWith(".json") && pairOf(file);
      if (pair) {
        let entry = files.get(file);
        if (!entry) files.set(file, (entry = { pair, sums: new Set() }));
        // A restarted server keeps its websocket, and may have another file template.
        entry.pair = pair;
        try {
          remember(entry.sums, parse(code));
        } catch {
          // Served without a version, so no page that has it passes. Vite reports the syntax.
        }
      }
      if (options?.ssr) return;
      // Vite's client is the one module every page of a dev server loads, a server-rendered page
      // too. Imported when it has run: the script's `import.meta.hot` is made by it.
      client ??= (await this.resolve("/@vite/client").catch(() => null))?.id;
      if (!client || cleanUrl(client) !== file) return;
      return { code: `${code}\nimport("${SCRIPT.slice(1)}");\n`, map: null };
    },
  };

  /** Before the server serves anything. The plugins of one server share what it has served. */
  function open({ ws }: Pick<Server, "ws">): void {
    const known = servers.get(ws);
    if (known) {
      files = known.files;
      return;
    }
    const server = {
      files,
      ready: new WeakSet<Client>(),
      newest: new Map<string, number>(),
      sent: 0,
    };
    servers.set(ws, server);
    ws.on(READY, ((age: number | undefined, page: Client) => {
      if (age === undefined) return page.send({ type: "custom", event: READY });
      server.ready.add(page);
      // A page that began before the last save and was not connected then. The page after the
      // reload began after it, by less than the clocks are rounded: 2 ms is no time to have
      // loaded a catalog in.
      if (Date.now() - age < server.sent - 2) page.send(RELOAD);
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
    if (!pair) return false;
    // The app handles this file's update itself.
    if (
      !rendered &&
      mods.some(
        (mod) =>
          mod.isSelfAccepting || [...mod.importers].some((by) => by.acceptedHmrDeps.has(mod)),
      )
    )
      return false;

    const shared = servers.get(server.ws)!;
    // Another plugin over the same catalogs has done it.
    if (shared.newest.get(file) === timestamp) return true;
    shared.newest.set(file, timestamp);
    // The event may come before the file is written whole, and a write right after it may have none.
    let messages: Messages | undefined;
    let error: unknown;
    let last: string | undefined;
    for (let reads = 0; reads < SETTLE_READS; reads++) {
      let text: string | undefined;
      try {
        text = fs.readFileSync(file, "utf8");
        messages = parse(text);
      } catch (e) {
        messages = undefined;
        error = e;
      }
      if (messages && text === last) break;
      last = text;
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      // A later save of the file sends its own.
      if (shared.newest.get(file) !== timestamp) return true;
    }
    // An import may spell the path in another case than the disk.
    const real = realPath(file);
    const names = new Set([file]);
    for (const name of files.keys()) {
      const path = realPath(name);
      if (!path) files.delete(name);
      else if (path === real) names.add(name);
    }
    // What was served since the event may be what the file held before that last write.
    for (const { moduleGraph } of Object.values(server.environments ?? { server }))
      for (const name of names) moduleGraph.onFileChange(name);
    if (!messages) {
      // The page keeps what it shows. A file that is gone has an event of its own.
      if (real) onError?.(file, (error as Error).message);
      return true;
    }

    const own: string[] = [];
    const others: CatalogUpdate["others"] = Object.create(null);
    for (const [name, entry] of files) {
      if (names.has(name)) remember(entry.sums, messages);
      (names.has(name) ? own : (others[entry.pair] ||= [])).push(...entry.sums);
    }
    const worker = inWorker(mods);
    const data: CatalogUpdate = { pair, messages, own, others };
    shared.sent = Date.now();
    for (const page of server.ws.clients)
      page.send(
        worker || !shared.ready.has(page) ? RELOAD : { type: "custom", event: EVENT, data },
      );
    return true;
  }

  return { hooks, open, save };
}
