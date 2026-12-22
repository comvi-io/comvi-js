import { hasOwnKey } from "../utils/dictionary";
import type { JsonStyle } from "../utils/jsonStyle";

/**
 * A catalog file as `comvi pull` and `comvi translate` edit it: its groups and strings in the
 * order of the file. A `Map`, not an object: an object puts integer-like keys ("404") first
 * and gives `__proto__` a meaning. A string that is not changed is written back as it was
 * spelled in the file (`"\u00fc"` stays escaped).
 */
export type Group = Map<string, Entry>;

export interface Entry {
  /** The property name as JSON text, quotes included. */
  name: string;
  /** `undefined` for a value no catalog may hold: an array, a number, a boolean. */
  value: string | null | undefined | Group;
  /** The value as JSON text; not used for a group. */
  text: string;
}

export function isGroup(value: Entry["value"]): value is Group {
  return value instanceof Map;
}

export function setValue(entry: Entry, value: string): void {
  entry.value = value;
  entry.text = JSON.stringify(value);
}

/** Read `text`, which `JSON.parse` has accepted as an object. Of a repeated property the last counts. */
export function parseTree(text: string): Group {
  const tokens = text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]]|[^\s,:{}[\]"]+/g);
  const next = () => tokens.next().value![0];

  const readValue = (token: string): Pick<Entry, "value" | "text"> => {
    if (token === "{") {
      const group: Group = new Map();
      for (let name = next(); name !== "}"; name = next()) {
        group.set(JSON.parse(name) as string, { name, ...readValue(next()) });
      }
      return { value: group, text: "" };
    }
    if (token === "[") {
      for (let item = next(); item !== "]"; item = next()) readValue(item);
      return { value: undefined, text: "" };
    }
    if (token === "null") return { value: null, text: token };
    return { value: token[0] === '"' ? (JSON.parse(token) as string) : undefined, text: token };
  };

  return readValue(next()).value as Group;
}

export function stringifyTree(root: Group, style: Required<JsonStyle>): string {
  const write = (group: Group, depth: number): string => {
    if (group.size === 0) return "{}";
    const lines = [...group.values()].map(
      ({ name, value, text }) =>
        `${style.indent.repeat(depth + 1)}${name}: ${isGroup(value) ? write(value, depth + 1) : text}`,
    );
    return `{${style.eol}${lines.join(`,${style.eol}`)}${style.eol}${style.indent.repeat(depth)}}`;
  };
  return write(root, 0) + (style.finalNewline ? style.eol : "");
}

/** Whether a file is written nested: it has a group. */
export function isNested(root: Group): boolean {
  return [...root.values()].some(({ value }) => isGroup(value));
}

/** A group whose path is a prefix of a key, and the rest of the key below it. */
interface Place {
  group: Group;
  rest: string;
}

/** Every group `key` could go in, the deepest first and `root` last. */
export function placesFor(root: Group, key: string): Place[] {
  const places: Place[] = [{ group: root, rest: key }];
  // The list grows while it is read: each group found is searched in turn.
  for (const { group, rest } of places) {
    for (let dot = rest.indexOf("."); dot >= 0; dot = rest.indexOf(".", dot + 1)) {
      const child = group.get(rest.slice(0, dot))?.value;
      if (isGroup(child)) places.push({ group: child, rest: rest.slice(dot + 1) });
    }
  }
  return places.sort((a, b) => a.rest.length - b.rest.length);
}

/** Write `rest` below `group`, one group per dot. Replaces what `group` has at its first segment. */
export function setNested(group: Group, rest: string, value: string): void {
  const segments = rest.split(".");
  const last = segments.pop()!;
  let node = group;
  for (const segment of segments) {
    const child: Group = new Map();
    node.set(segment, { name: JSON.stringify(segment), value: child, text: "" });
    node = child;
  }
  setLeaf(node, last, value);
}

function setLeaf(group: Group, prop: string, value: string): void {
  group.set(prop, { name: JSON.stringify(prop), value, text: JSON.stringify(value) });
}

/**
 * Make `root` hold exactly `catalog`, as a pull does. A key the file has keeps its place and
 * nesting; one the catalog lacks is removed, with every group that empties; a new one goes
 * to the end of the deepest group that is a prefix of it, or of the file.
 */
export function mirrorCatalog(root: Group, catalog: Record<string, string>): void {
  const nested = isNested(root);
  const added = new Set(Object.keys(catalog));

  const visit = (group: Group, prefix: string) => {
    for (const [prop, entry] of group) {
      const key = prefix + prop;
      if (isGroup(entry.value)) {
        const wasEmpty = entry.value.size === 0;
        visit(entry.value, `${key}.`);
        if (entry.value.size === 0 && !wasEmpty) group.delete(prop);
      } else if (!hasOwnKey(catalog, key)) {
        group.delete(prop);
      } else {
        added.delete(key);
        if (entry.value !== catalog[key]) setValue(entry, catalog[key]!);
      }
    }
  };
  visit(root, "");

  const moved: Moved = new Map();
  for (const key of added) addKey(root, key, catalog[key]!, nested, moved);
  if (moved.size > 0) insertMoved(root, moved);
}

/** The strings of each group a string replaced, by the name of that group. */
type Moved = Map<string, Array<[string, Entry]>>;

/**
 * A key that cannot nest, because a string is on its path or a group is where it goes, is
 * written dotted in the deepest group with room for it.
 */
function addKey(root: Group, key: string, value: string, nested: boolean, moved: Moved): void {
  const places = placesFor(root, key);
  const { group, rest } = places[0]!;
  if (nested && !group.has(rest.split(".", 1)[0]!)) {
    setNested(group, rest, value);
    return;
  }
  const free = places.find((place) => !place.group.has(place.rest));
  if (free) setLeaf(free.group, free.rest, value);
  else replaceGroup(root, key, value, moved);
}

/**
 * Put a string where `root` has a group. The group's strings go to `moved`, under their dotted
 * names, for `insertMoved` to place after it.
 */
function replaceGroup(root: Group, prop: string, value: string, moved: Moved): void {
  const entry = root.get(prop)!;
  const group = entry.value as Group;
  const strings: Array<[string, Entry]> = [];
  setValue(entry, value);
  moved.set(prop, strings);

  const collect = (from: Group, prefix: string) => {
    for (const [name, child] of from) {
      const key = prefix + name;
      if (isGroup(child.value)) collect(child.value, `${key}.`);
      // `{ "a": { "b": … }, "a.b": { … } }`: that group gives way in the same manner.
      else if (root.has(key)) replaceGroup(root, key, child.value as string, moved);
      else strings.push([key, { ...child, name: JSON.stringify(key) }]);
    }
  };
  collect(group, `${prop}.`);
}

/** One pass for every replaced group: a `Map` has no insertion in the middle. */
function insertMoved(root: Group, moved: Moved): void {
  const entries = [...root];
  root.clear();
  for (const [prop, entry] of entries) {
    root.set(prop, entry);
    for (const [key, string] of moved.get(prop) ?? []) root.set(key, string);
  }
}
