/**
 * Compilation and the process-level compile cache (design §2.2, R4-1/R4-2).
 *
 * `compile(template)` turns a catalog string into either
 * - the string itself, when it holds no syntax — a static entry costs nothing more
 *   than the catalog's own string (R4-1c; `typeof === "string"` on the hot path), or
 * - a render function `(params, locale, env) => string | unknown[]`.
 *
 * The cache is `WeakMap<Catalog, Record<key, Compiled>>`: keyed by the IDENTITY of
 * an immutable catalog object, so every instance (and every SSR request) that holds
 * a reference to the same catalog shares one compiled record, and a catalog that is
 * dropped takes its record with it. The grammar has one configuration, so nothing
 * else keys the record; per-instance data such as tag renderers is read from the
 * parameters at render time (R4-2). A second syntax configuration would add a key
 * here (R3-13).
 *
 * Callers resolve the record ONCE when they attach a catalog (`recordFor`) and then
 * read `lookup(record, catalog, key)`; the hot path never touches the WeakMap.
 */
import { devWarn } from "../errors";
import { arg, message, report, run, SYNTAX, type Env, type Params, type Scan } from "./scanner";

declare const __DEV__: boolean;

/** A flat catalog: keys to ICU message strings. Treated as immutable once attached. */
export type Catalog = Readonly<Record<string, string>>;

/** What a compiled message renders: a string, or rich parts when a value is not a string. */
export type Rendered = string | unknown[];
export type Render = (params: Params | undefined, locale: string, env?: Env) => Rendered;
export type Compiled = string | Render;
export type CompiledRecord = Record<string, Compiled>;

/** Development: what a never-closed `<br>` was probably meant to be. Not read in production. */
const BR_HINT =
  "; write `<br/>` instead. It renders nothing without a `br` handler or `components` entry";

/** Characters that can start syntax at the top level; a template without them is static. */
const SYNTAX_START = /[{'<]/;

/**
 * Compiles one template. `key` names the message in reports; a template that fails
 * to compile renders `key` (or the template itself without one) and hands a `syntax`
 * report to the env of every render; an instance reports it once (lot K1 D1), a render
 * without an env prints it each time in development.
 */
export const compile = (template: string, key?: string): Compiled => {
  if (!SYNTAX_START.test(template)) return template;
  const P: Scan = { s: template, i: 0, k: key };
  let parts;
  try {
    parts = message(P, false, false, 0);
  } catch (e) {
    if (e != SYNTAX) throw e;
    // Development: the parser's explanation. Production: only the messages that ship
    // (the useFormat() hint for `{x, number|date|time}`), otherwise `undefined`.
    const text = SYNTAX.m;
    const fallback = key ?? template;
    return (_p, l, x) => {
      report(x, { code: "syntax", key, locale: l, ns: x?.n, message: text });
      return fallback;
    };
  }
  // Development: one warning per never-closed tag (B12), in message order, when the message
  // compiles. Nothing else remembers it: the compiled entry is cached with its catalog
  // (`lookup`), so a repeat `t()` does not compile, and does not warn, again. The message is
  // named by at most 60 characters of its key (or of the template, without one), so the
  // text printed stays linear in the message however many tags it holds.
  if (__DEV__ && P.u) {
    let label = key ?? template;
    if (label.length > 60) label = label.slice(0, 60) + "…";
    for (const [name] of P.u.sort((a, b) => a[3]! - b[3]!)) {
      console.warn(
        `[@comvi/core] \`<${name}>\` in "${label}" is never closed and renders as text` +
          (name == "br" ? BR_HINT : ""),
      );
    }
  }
  // Quoting was the only syntax: the unquoted text is static.
  if (parts.length < 2 && typeof parts[0] !== "function") return parts[0] || "";
  // No params: `arg` reads none from `undefined`.
  const render: Render = (p, l, x) => run(parts, p as Params, l, x, NaN);
  if (__DEV__ && P.w) {
    return (p, l, x) => {
      devWarn(
        "#\0" + key + "\0" + l,
        `\`#\` inside a \`select\` nested in a \`plural\` is a literal \`#\` in ICU ("${key ?? template}"); ` +
          "move the select outside: {g, select, female {{n, plural, …}} …}",
      );
      return render(p, l, x);
    };
  }
  return render;
};

/** Renders a compiled message. */
export const render = (
  compiled: Compiled,
  params: Params | undefined,
  locale: string,
  env?: Env,
): Rendered => (typeof compiled === "string" ? compiled : compiled(params, locale, env));

const records = new WeakMap<Catalog, CompiledRecord>();

/** The compiled record of `catalog`, created empty on first use. */
export const recordFor = (catalog: Catalog): CompiledRecord => {
  let record = records.get(catalog);
  if (!record) records.set(catalog, (record = Object.create(null) as CompiledRecord));
  return record;
};

/**
 * The compiled message for `key`, compiling it into `record` on first use. `undefined`
 * when the catalog has no own string under `key` (inherited properties and non-string
 * values are not messages).
 */
export const lookup = (
  record: CompiledRecord,
  catalog: Catalog,
  key: string,
): Compiled | undefined => {
  const hit = record[key];
  if (hit != null) return hit;
  const template = arg(catalog, key);
  return typeof template === "string" ? (record[key] = compile(template, key)) : undefined;
};

/**
 * The record for `next`, a catalog derived from `prev` (copy-on-write `add()`), that
 * reuses every compiled entry of `prev` whose template string is unchanged: adding one
 * key to a fully compiled 10K catalog compiles one message, not 10K. `keys`
 * limits the walk to the keys of another object (a patch: O(patch), not O(catalog)).
 */
export const inherit = (
  prev: Catalog,
  prevRecord: CompiledRecord,
  next: Catalog,
  keys: object = prevRecord,
): CompiledRecord => {
  const record = recordFor(next);
  for (const key in keys) {
    if (record[key] === undefined && arg(next, key) === prev[key] && prev[key] !== undefined) {
      record[key] = prevRecord[key];
    }
  }
  return record;
};
