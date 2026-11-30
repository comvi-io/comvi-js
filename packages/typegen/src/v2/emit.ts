/**
 * The one emitter of the 0.8 declaration (`comvi.d.ts`, design §3.8 + rev 3 R3-2a): the
 * `Catalogs` interface of `@comvi/core`, one member per namespace, one property per key,
 * whose type is the key's params DIRECTLY (no `{ params }` wrapper, `p-flat-u2i`):
 *
 *   import type { Tag } from '@comvi/react';
 *   declare module '@comvi/react' {
 *     interface Catalogs {
 *       "default": {
 *         "cart.items": { "count": number };
 *         "gender": { "g": "female" | "male" | (string & {}) };
 *         "hello": { "brand": string | number; "name": string | number };  // every param required
 *         "terms": { "link": Tag };          // a Tag-typed param: the key renders rich parts
 *         "title": never;                    // no params
 *       };
 *     }
 *   }
 *
 * Every source (platform route, local directory, the CLI, the Vite plugin, Next, Nuxt)
 * ends here, so equal schemas give equal bytes. Rules the type gates rely on (R3-19): flat
 * string keys, no template-literal path types, one inline object type per namespace (the
 * key union is `keyof` of it, cached by core's mapped `KeysOf`), params read by indexed
 * access, nothing repeated per locale.
 *
 * No Node built-ins and no runtime imports (only `import type`): `scripts/types-bench`
 * loads this file with Node's own type stripping to generate its probes with the emitter
 * that ships.
 */
// Type-only: erased by Node's type stripping, so this file loads with no other module.
import type { WireParam, WireSchema } from "./wire";

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface EmitCatalogsOptions {
  /**
   * The module the declarations augment: the Comvi package the app declares
   * (`resolveAugmentationTarget`). It must export `Catalogs` and, when a key has a tag,
   * `Tag`. @default '@comvi/core'
   */
  augment?: string;
}

/**
 * Why each name is reserved. The list is a portability rule: a message works the same
 * through `t()` and `<T>`, so a name `<T>` keeps for itself is refused although `t()`
 * alone would pass it (`t("k", { key: "K" })` renders `{key}`).
 */
const OPTION = "is an option of t(), which never passes it to the message";
const BOTH = "<T> cannot pass it to the message (t() can, but a message must work with both)";
const PROP = `is a prop of <T>: ${BOTH}`;
const FRAMEWORK = `is taken by React or Vue on <T>: ${BOTH}`;
const RESERVED: Record<string, string> = {
  // R3-1, R3-14 H9: `t("k", { ns, locale, markers })` never passes them to the message.
  ns: OPTION,
  locale: OPTION,
  markers: OPTION,
  // COM-214 (owner, 26.11.2026): kept for a default text, `t("k", { default: "…" })`.
  default: "is reserved for a future option of t() (a default text)",
  i18nKey: PROP,
  // Vue reads `<T>`'s attributes camelized: `i18n-key="…"` is the `i18nKey` prop.
  "i18n-key": PROP,
  components: PROP,
  key: FRAMEWORK,
  ref: FRAMEWORK,
  // Vue keeps these off a component's attributes (`isReservedProp`, @vue/shared).
  ref_for: FRAMEWORK,
  ref_key: FRAMEWORK,
  onVnodeBeforeMount: FRAMEWORK,
  onVnodeMounted: FRAMEWORK,
  onVnodeBeforeUpdate: FRAMEWORK,
  onVnodeUpdated: FRAMEWORK,
  onVnodeBeforeUnmount: FRAMEWORK,
  onVnodeUnmounted: FRAMEWORK,
};

/**
 * The names no message param or tag may have (COM-214), one list for `t()` and `<T>`: the
 * options of `t()` (and `default`, kept for a future one), the props of `<T>` and the
 * attributes React and Vue keep for themselves, which `<T>` cannot pass to a message.
 * `comvi check` reports the same names.
 */
export const RESERVED_PARAMS: readonly string[] = Object.keys(RESERVED);

/** Why `name` may not be a param or tag, or `undefined` when it may. */
export const reservedReason = (name: string): string | undefined =>
  Object.hasOwn(RESERVED, name) ? RESERVED[name] : undefined;

/** Header line 3; the bytes do not depend on the tool or the source that wrote the file. */
export const HEADER_NOTICE = "DO NOT EDIT — this file is generated from your translation schema";

const MODULE_SPECIFIER = /^[A-Za-z0-9_@#./:~+-]+$/;

/** A schema the declarations cannot express. Every problem is listed, not only the first. */
export class EmitError extends Error {
  /** One line per problem. (A plain field: Node's type stripping loads this file.) */
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Cannot generate Comvi types:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EmitError";
    this.problems = problems;
  }
}

const q = JSON.stringify;

/** The TypeScript type of one param. */
function paramType(p: WireParam): string {
  switch (p.kind) {
    // A plain `{x}` prints String(value) (R3-17): numbers are fine there (COM-168).
    case "string":
      return "string | number";
    case "number":
    case "plural":
    case "selectordinal":
      return "number";
    case "select": {
      const options = (p.options ?? []).map((o) => q(o));
      // No options and no `other` (only a platform schema says so; core refuses such a
      // message): `string` keeps the key callable, and generation warns (selectsWithoutOptions).
      if (!options.length) return "string";
      if (p.other !== false) options.push("(string & {})");
      return options.join(" | ");
    }
    // Messages core refuses (R3-8): typed by what they ask for; generation reports them.
    case "date":
    case "time":
      return "Date | number";
  }
}

/** Every `select` param with neither options nor `other`, as `[namespace, key, param]`. */
export function selectsWithoutOptions(schema: WireSchema): Array<[string, string, string]> {
  const found: Array<[string, string, string]> = [];
  for (const [ns, keys] of Object.entries(schema.namespaces))
    for (const [key, entry] of Object.entries(keys))
      for (const [name, p] of Object.entries(entry.params ?? {}))
        if (p.kind === "select" && !p.options?.length && p.other === false)
          found.push([ns, key, name]);
  return found;
}

/**
 * The declaration file for `schema`. Throws {@link EmitError} for a param or tag with a
 * reserved name ({@link RESERVED_PARAMS}) and for an `augment` that is not a module specifier.
 */
export function emitCatalogs(schema: WireSchema, options: EmitCatalogsOptions = {}): string {
  const augment = options.augment ?? "@comvi/core";
  const problems: string[] = [];
  if (!MODULE_SPECIFIER.test(augment))
    problems.push(
      `\`augment\` must be a module specifier (letters, digits and @ # . / : ~ + - _), received ${q(augment)}`,
    );

  let usesTag = false;
  const body: string[] = [];
  for (const ns of Object.keys(schema.namespaces).sort(byCodeUnit)) {
    const keys = schema.namespaces[ns];
    const names = Object.keys(keys).sort(byCodeUnit);
    if (names.length === 0) {
      body.push(`    ${q(ns)}: {};`);
      continue;
    }
    body.push(`    ${q(ns)}: {`);
    for (const key of names) {
      const entry = keys[key];
      // Tags are params too: core calls the param of the tag's name with the children.
      const members = new Map<string, string>();
      const reserved = (name: string, what: string, noun: string) => {
        const why = reservedReason(name);
        if (why)
          problems.push(
            `${q(ns)} ${q(key)}: the ${what} has a reserved name: \`${name}\` ${why} — rename the ${noun}`,
          );
      };
      for (const [name, p] of Object.entries(entry.params ?? {})) {
        reserved(name, `parameter {${name}}`, "parameter");
        members.set(name, paramType(p));
      }
      for (const tag of entry.tags ?? []) {
        reserved(tag, `tag <${tag}>`, "tag");
        // Core calls the param of the tag's name with the children: a name that is also a
        // `{param}` would need to be a value and a handler at once.
        const p = entry.params && Object.hasOwn(entry.params, tag) ? entry.params[tag] : undefined;
        if (p)
          problems.push(
            `${q(ns)} ${q(key)}: \`${tag}\` is both a parameter ({${tag}${p.kind === "string" ? "" : `, ${p.kind}`}}) and a tag (<${tag}>) — rename the tag or the parameter`,
          );
        members.set(tag, "Tag");
        usesTag = true;
      }
      if (members.size === 0) {
        body.push(`      ${q(key)}: never;`);
        continue;
      }
      const props = [...members.keys()]
        .sort(byCodeUnit)
        .map((name) => `${q(name)}: ${members.get(name)}`);
      body.push(`      ${q(key)}: { ${props.join("; ")} };`);
    }
    body.push("    };");
  }
  if (problems.length) throw new EmitError(problems);

  return [
    "/**",
    ` * Comvi translation catalogs, augmenting '${augment}'`,
    ` * ${HEADER_NOTICE}`,
    " */",
    "",
    // The import is load-bearing: without it, an unresolved specifier makes the block
    // below declare a NEW ambient module and every key would type-check against nothing.
    usesTag ? `import type { Tag } from '${augment}';` : `import '${augment}';`,
    "",
    `declare module '${augment}' {`,
    "  interface Catalogs {",
    ...body,
    "  }",
    "}",
    "",
    "export {};",
    "",
  ].join("\n");
}
