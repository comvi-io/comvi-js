/** The tags of each message, read from the app's catalogs. */
import fs from "node:fs";
import path from "node:path";
import { LocalSource, parseWireSchema } from "@comvi/typegen";

export interface CatalogOptions {
  from: string;
  fileTemplate?: string;
}

export interface MessageTags {
  /** Every tag, in any language. */
  tags: Set<string>;
  /** Names that are no tag of a message that renders, yet not the caller's mistake: a tag left open. */
  unclosed: Set<string>;
  /** Whether every language's message could be read. */
  complete: boolean;
}

export interface Catalogs {
  message(namespace: string, key: string): MessageTags | undefined;
}

interface Entry {
  catalogs?: Catalogs;
  error?: Error;
  source?: LocalSource;
  stamp?: string;
  checked: number;
}

const cache = new Map<string, Entry>();
/** An editor lints on every key press, a run lints thousands of files: look at the disk once a second. */
const FRESH = 1000;

const stampOf = (file: string) => {
  const { mtimeMs, size, ino } = fs.statSync(file);
  return `${mtimeMs}:${size}:${ino}`;
};

function fromDirectory(source: LocalSource): Catalogs {
  return {
    message(namespace, key) {
      const out: MessageTags = { tags: new Set(), unclosed: new Set(), complete: true };
      let found = false;
      for (const messages of source.messages(namespace)?.values() ?? []) {
        if (!Object.hasOwn(messages, key)) continue;
        found = true;
        const { tags, unclosed, error } = messages[key];
        for (const tag of tags) out.tags.add(tag);
        for (const tag of unclosed) out.unclosed.add(tag);
        if (error !== undefined) out.complete = false;
      }
      return found ? out : undefined;
    },
  };
}

function fromSchema(file: string): Catalogs {
  const { namespaces } = parseWireSchema(JSON.parse(fs.readFileSync(file, "utf8")));
  return {
    message(namespace, key) {
      const keys = Object.hasOwn(namespaces, namespace) ? namespaces[namespace] : {};
      if (!Object.hasOwn(keys, key)) return undefined;
      return { tags: new Set(keys[key].tags), unclosed: new Set(), complete: true };
    },
  };
}

/** The catalogs of `from`, re-read when a file changed. Throws when they cannot be read. */
export function readCatalogs(cwd: string, { from, fileTemplate }: CatalogOptions): Catalogs {
  const target = path.resolve(cwd, from);
  const id = JSON.stringify([target, fileTemplate]);
  let entry = cache.get(id);
  if (!entry) cache.set(id, (entry = { checked: -Infinity }));
  const now = Date.now();
  if (now - entry.checked >= FRESH) {
    entry.checked = now;
    try {
      if (fs.statSync(target).isDirectory()) {
        const source = (entry.source ??= new LocalSource({ dir: target, fileTemplate }));
        const stamp = JSON.stringify([...source.stamps()]);
        if (stamp !== entry.stamp || !entry.catalogs) {
          source.refresh();
          entry.catalogs = fromDirectory(source);
          entry.stamp = stamp;
        }
      } else {
        const stamp = stampOf(target);
        if (stamp !== entry.stamp || !entry.catalogs) {
          entry.catalogs = fromSchema(target);
          entry.stamp = stamp;
        }
      }
      entry.error = undefined;
    } catch (error) {
      entry.error = error as Error;
      entry.stamp = undefined;
    }
  }
  if (entry.error) throw entry.error;
  return entry.catalogs!;
}
