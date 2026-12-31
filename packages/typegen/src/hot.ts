/**
 * A saved catalog on a Vite dev server, put in place in the open page: no reload, no lost state.
 * `comviTypes()` of `@comvi/vite-plugin` and the Nuxt module run it over their catalogs.
 *
 * The server remembers a fingerprint of every version of each catalog it has served. On a save it
 * sends the page the new messages and those fingerprints. The page's script updates the instances
 * through `i18n.add()`, but only when each catalog they hold is one of those versions, of that
 * very file: a loader that changes messages, merges files or reads a CDN does not pass, and the
 * page reloads, as it does without any instance the script can find (the core's production build).
 */
import fs from "node:fs";
import { flat, type CatalogInput } from "./v2/flat";
import { localeKey, type LocalSource } from "./v2/local";

const EVENT = "comvi:catalog";
const SCRIPT = "\0virtual:comvi-hot";

type Messages = Readonly<Record<string, string>>;

/** What a save sends the page. A pair is `localeKey(locale) + ":" + namespace`. */
export interface CatalogUpdate {
  pair: string;
  messages: Messages;
  /** By pair, the fingerprint of every version served. */
  served: Record<string, string[]>;
}

/** An instance as the core's development build lists it on `window.__COMVI_DEV__`. */
interface Entry {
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
  hot: { on(event: string, listener: (update: CatalogUpdate) => void): void },
  sum: typeof fingerprint,
  key: typeof localeKey,
  page: { __COMVI_DEV__?: Set<Entry>; location: { reload(): void } },
): void {
  let served: CatalogUpdate["served"] = {};
  /** The last saved messages of each edited pair, and their fingerprint. */
  const saved = new Map<string, { messages: Messages; sum: string }>();
  const pairOf = (locale: string, ns: string) => `${key(locale)}:${ns}`;
  const slots = (entry: Entry) =>
    Object.entries(entry.s().c).flatMap(([ns, locales]) =>
      Object.entries(locales).map(([locale, slot]) => {
        return { ns, locale, messages: { ...slot.m, ...slot.p }, pair: pairOf(locale, ns) };
      }),
    );
  /** Replaces every earlier version of an edited catalog in the instance with the last one. */
  const update = (entry: Entry) => {
    if (!saved.size) return;
    for (const slot of slots(entry)) {
      const last = saved.get(slot.pair);
      const now = last && sum(slot.messages);
      if (!now || now === last.sum || !served[slot.pair]?.includes(now)) continue;
      const patch: Record<string, string> = Object.create(null);
      // `add()` takes no key away: an empty message is what the core reads as a missing one.
      for (const k of Object.keys(slot.messages)) if (!last.messages[k]) patch[k] = "";
      for (const k of Object.keys(last.messages))
        if (slot.messages[k] !== last.messages[k]) patch[k] = last.messages[k];
      entry.i.add(slot.locale, patch, slot.ns);
    }
  };
  // An instance created after a save, or a load that ends after it, may bring the version the
  // page's module cache still has.
  const follow = (entry: Entry) => {
    update(entry);
    entry.i.on(() => update(entry));
  };
  const entries = (page.__COMVI_DEV__ ||= new Set());
  const add = entries.add;
  entries.add = (entry) => {
    add.call(entries, entry);
    follow(entry);
    return entries;
  };
  entries.forEach(follow);

  hot.on("comvi:catalog", ({ pair, messages, served: now }) => {
    served = now;
    // Without a prototype: a key may be called `constructor`.
    saved.set(pair, {
      messages: Object.assign(Object.create(null), messages),
      sum: sum(messages),
    });
    const known =
      entries.size > 0 &&
      [...entries].every(
        (entry) =>
          // A pair that failed to load is asked for again by a reload only.
          !entry
            .s()
            .b.some((failed) => pairOf(...(failed.split("\0") as [string, string])) === pair) &&
          slots(entry).every((slot) => served[slot.pair]?.includes(sum(slot.messages))),
      );
    if (known) entries.forEach(update);
    else page.location.reload();
  });
}

const cleanUrl = (id: string): string => id.replace(/[?#].*$/, "");

/** A file event of either hot-update hook of Vite, as far as this file reads it. */
interface Update {
  file: string;
  timestamp: number;
  modules: readonly unknown[];
  read(): unknown;
}

/** The last file event each channel was sent a message for: one per event, however many plugins. */
const sent = new WeakMap<object, string>();
export function once(
  channel: object,
  { file, timestamp }: Pick<Update, "file" | "timestamp">,
): boolean {
  const event = `${timestamp}:${file}`;
  if (sent.get(channel) === event) return false;
  sent.set(channel, event);
  return true;
}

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

/** Whether a web worker imports a module: it has instances of its own, which no page can reach. */
function inWorker(modules: Iterable<Mod>, seen = new Set<Mod>()): boolean {
  for (const mod of modules) {
    if (seen.has(mod)) continue;
    seen.add(mod);
    if (/[?&]worker_file\b/.test(mod.url) || inWorker(mod.importers, seen)) return true;
  }
  return false;
}

type Message =
  { type: "custom"; event: string; data: CatalogUpdate } | { type: "full-reload"; path: "*" };
const RELOAD = { type: "full-reload", path: "*" } as const;

/**
 * The server's side, for the catalogs `layouts` names. `hooks` go into a plugin that comes before
 * the others (`enforce: "pre"`); `save()` is for its hot-update hook.
 */
export function catalogHot(
  layouts: () => readonly LocalSource[],
  onError?: (file: string, message: string) => void,
) {
  /** By file: its pair, and the fingerprint of every version served since the start. */
  const files = new Map<string, { pair: string; sums: Set<string> }>();
  let script: Promise<string | undefined> | undefined;

  const refOf = (file: string) => {
    for (const layout of layouts()) {
      const ref = layout.namespaceOf(file);
      if (ref) return ref;
    }
    return undefined;
  };
  const read = (file: string): Messages => {
    const json: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof json !== "object" || json === null || Array.isArray(json))
      throw new Error("a catalog is a JSON object of keys to messages");
    return flat(json as CatalogInput);
  };
  /** Notes that `file` was served; a file that does not parse was served too, with no version. */
  const serve = (file: string): void => {
    const ref = file.endsWith(".json") && refOf(file);
    if (!ref) return;
    let entry = files.get(file);
    if (!entry)
      files.set(
        file,
        (entry = { pair: `${localeKey(ref.locale)}:${ref.ns}`, sums: new Set<string>() }),
      );
    try {
      entry.sums.add(fingerprint(read(file)));
    } catch {
      // Vite reports it to whoever imports it.
    }
  };

  const hooks = {
    resolveId(id: string) {
      if (id === SCRIPT.slice(1)) return SCRIPT;
    },
    load(id: string) {
      if (id === SCRIPT)
        return `(${hotClient})(import.meta.hot, ${fingerprint}, ${localeKey}, window);\n`;
    },
    async transform(this: Resolver, code: string, id: string, options?: { ssr?: boolean }) {
      const file = cleanUrl(id);
      serve(file);
      if (options?.ssr) return;
      // Vite's client is the one module every page of a dev server loads, a server-rendered page
      // too. Imported when it has run: the script's `import.meta.hot` is made by it.
      script ??= this.resolve("/@vite/client").then((found) => found?.id);
      if (cleanUrl((await script) ?? "") !== file) return;
      return { code: `${code}\nimport("${SCRIPT.slice(1)}");\n`, map: null };
    },
  };

  /**
   * A saved file, for the browser behind `channel`: `false` leaves it to Vite's own update.
   * `rendered`: a server render has imported a catalog.
   */
  async function save(
    channel: { send(message: Message): void },
    update: Update,
    rendered = false,
  ): Promise<boolean> {
    const { file } = update;
    const modules = update.modules as readonly Mod[];
    if (!refOf(file)) return false;
    // Never served: no page has it, though a module that would load it is in the graph.
    if (!files.has(file)) return true;
    // The app handles this file's update itself.
    if (
      !rendered &&
      modules.some(
        (mod) =>
          mod.isSelfAccepting || [...mod.importers].some((by) => by.acceptedHmrDeps.has(mod)),
      )
    )
      return false;
    const send = (message: Message) => {
      if (once(channel, update)) channel.send(message);
      return true;
    };
    if (inWorker(modules)) return send(RELOAD);
    // Settles once the file is written whole.
    await update.read();
    let messages: Messages;
    try {
      // Read again at once with the send: of two saves in a row, the last sent has the last content.
      messages = read(file);
    } catch (error) {
      // The page keeps what it shows.
      onError?.(file, (error as Error).message);
      return true;
    }
    const { pair: own, sums: versions } = files.get(file)!;
    versions.add(fingerprint(messages));
    const served: CatalogUpdate["served"] = Object.create(null);
    for (const [other, { pair, sums }] of files) {
      // Two files of one catalog: which of them the page has cannot be told.
      if (pair === own && other !== file) return send(RELOAD);
      (served[pair] ||= []).push(...sums);
    }
    return send({ type: "custom", event: EVENT, data: { pair: own, messages, served } });
  }

  /** A deleted catalog is no longer one of two files of a pair. */
  const forget = (file: string): void => void files.delete(file);

  return { hooks, save, forget };
}
