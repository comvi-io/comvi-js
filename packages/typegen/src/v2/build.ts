/**
 * One key's wire entry from its messages in every locale — the platform's rule
 * (`buildWireKeyV2`, `platform/apps/api/src/modules/translations/typegen/schema-v2.ts`),
 * so a local directory and the platform route agree byte for byte:
 *
 * - the source locale's message decides params, kinds, select options, `other` and tags,
 *   except that a param only a translation has is a param of the key too, and a choice
 *   (`select`, `plural`, `selectordinal`) wins over the source's plain `{x}`
 *   ({@link translationParams}): the caller has to pass the value that locale renders
 *   (`formality` in German, which English does not have). Several translations' params of one
 *   name merge as below. Any other difference from the source is a warning;
 * - a key with no source message takes the union of the other locales, in code-point
 *   order: a choice kind wins over a plain `{x}`; a select in one and a number kind in
 *   another is typed as a plain `{x}` (a warning: no one value fits both); select options
 *   merge, `other` only if all have it;
 * - every locale's own syntax error and diagnostics are passed on as warnings.
 */
import { reservedReason } from "./emit";
import type { ReadMessage, ReadParam } from "./read";
import { byCodeUnit, record, type WireKey, type WireParam } from "./wire";

export interface SchemaWarning {
  namespace: string;
  key: string;
  locale?: string;
  message: string;
}

/** A param whose type comes from translations, not from the source message. */
export interface TranslationParam {
  namespace: string;
  key: string;
  param: string;
  /** The locales that ask for it, in code-point order. */
  locales: string[];
}

const clone = (p: ReadParam): ReadParam => {
  const copy: ReadParam = { name: p.name, kind: p.kind };
  if (p.options) copy.options = [...p.options];
  if (p.other !== undefined) copy.other = p.other;
  return copy;
};

const ownProblems = (m: ReadMessage): string[] => [
  ...(m.error !== undefined ? [`syntax error: ${m.error}`] : []),
  ...m.diagnostics,
];

/** What decides the value a caller passes: `plural` and `selectordinal` both take a number. */
export const choiceValue = (kind: string) =>
  kind === "plural" || kind === "selectordinal" ? "number" : kind;

/**
 * The params of `target` that the key takes from it although the source message does not
 * decide them so: one the source does not have, or a choice it has as a plain `{x}`. Not when
 *
 * - either message does not compile: what it asks for is unknown;
 * - the name is reserved, or is a tag of either: a translation must not stop generation.
 *
 * No guess is made about what a translator meant: a misspelt `{nmae}` is a param too, since the
 * message asks for it until it is fixed. `comvi check` reports the `{name}` it replaced, and a
 * kind the translations disagree on (a warning here).
 */
export function translationParams(source: ReadMessage, target: ReadMessage): ReadParam[] {
  if (source.error !== undefined || target.error !== undefined) return [];
  const sourceKinds = new Map(source.params.map((p) => [p.name, p.kind]));
  return target.params.filter((p) => {
    if (source.tags.includes(p.name) || target.tags.includes(p.name)) return false;
    if (reservedReason(p.name)) return false;
    const kind = sourceKinds.get(p.name);
    return kind === undefined || (kind === "string" && p.kind !== "string");
  });
}

interface Taken {
  param: ReadParam;
  /** The locales that ask for it, in code-point order. */
  locales: string[];
  /** The locale the kind comes from. */
  from: string;
  /** Two locales ask for values no one value can be. */
  conflict?: boolean;
}

/**
 * Adds one locale's `p` to the params taken so far: a choice wins over a plain `{x}` and select
 * options merge. A select and a number kind are a conflict, returned once: the param is then
 * typed as a plain `{x}`, whichever locale comes first.
 */
function take(taken: Map<string, Taken>, p: ReadParam, locale: string): string | undefined {
  const had = taken.get(p.name);
  if (!had) {
    taken.set(p.name, { param: clone(p), locales: [locale], from: locale });
    return undefined;
  }
  had.locales.push(locale);
  if (had.conflict || p.kind === "string") return undefined;
  const { kind } = had.param;
  if (kind === "string") {
    had.param = clone(p);
    had.from = locale;
  } else if (choiceValue(kind) !== choiceValue(p.kind)) {
    had.param = { name: p.name, kind: "string" };
    had.conflict = true;
    return `{${p.name}} is ${p.kind} here but ${kind} in ${had.from}: no one value fits both`;
  } else if (p.kind === "select") {
    const options = (had.param.options ??= []);
    for (const o of p.options ?? []) if (!options.includes(o)) options.push(o);
    had.param.other = had.param.other === true && p.other === true;
  }
  return undefined;
}

/** What differs from the source and is not in `accepted` ({@link translationParams}). */
function compareWithSource(
  source: ReadMessage,
  target: ReadMessage,
  accepted: readonly ReadParam[],
): string[] {
  const problems: string[] = [];
  const sourceParams = new Map(source.params.map((p) => [p.name, p]));
  const targetNames = new Set(target.params.map((p) => p.name));
  // A message cut short by a syntax error has unread params, not missing ones.
  if (target.error === undefined)
    for (const name of sourceParams.keys())
      if (!targetNames.has(name)) problems.push(`{${name}} is missing here`);
  for (const p of target.params) {
    if (accepted.includes(p)) continue;
    const expected = sourceParams.get(p.name);
    if (!expected) {
      const why = reservedReason(p.name)
        ? "the name is reserved"
        : source.error !== undefined || target.error !== undefined
          ? "a message does not compile"
          : "a message of the key uses the name as a tag";
      problems.push(`{${p.name}} is not in the source message and not typed from here: ${why}`);
      continue;
    }
    if (expected.kind !== p.kind) {
      problems.push(`{${p.name}} is ${p.kind} here but ${expected.kind} in the source`);
      continue;
    }
    if (p.kind === "select") {
      const extra = (p.options ?? []).filter((o) => !(expected.options ?? []).includes(o));
      if (extra.length > 0)
        problems.push(`{${p.name}} has options not in the source: ${extra.join(", ")}`);
    }
  }
  const extraTags = target.tags.filter((t) => !source.tags.includes(t));
  if (extraTags.length > 0)
    problems.push(`tags not in the source: ${extraTags.map((t) => `<${t}>`).join(", ")}`);
  problems.push(...ownProblems(target));
  return problems;
}

function toWireKey(params: ReadParam[], tags: string[]): WireKey {
  const entry: WireKey = {};
  if (params.length > 0) {
    const wire = record<WireParam>();
    for (const p of params) {
      const out: WireParam = { kind: p.kind };
      if (p.kind === "select") {
        out.options = [...(p.options ?? [])];
        out.other = p.other === true;
      }
      wire[p.name] = out;
    }
    entry.params = wire;
  }
  if (tags.length > 0) entry.tags = [...tags];
  return entry;
}

/** The wire entry of one key, plus what the source-locale rule found. */
export function buildWireKey(
  messages: Record<string, ReadMessage>,
  sourceLocale: string,
  where: { namespace: string; key: string },
): { entry: WireKey; warnings: SchemaWarning[]; fromTranslations: TranslationParam[] } {
  const warnings: SchemaWarning[] = [];
  const warn = (message: string, locale?: string) =>
    warnings.push(locale === undefined ? { ...where, message } : { ...where, locale, message });
  const codes = Object.keys(messages).sort(byCodeUnit);
  const source = Object.hasOwn(messages, sourceLocale) ? messages[sourceLocale] : undefined;
  const taken = new Map<string, Taken>();

  if (!source) {
    if (codes.length === 0) return { entry: {}, warnings, fromTranslations: [] };
    warn(`no ${sourceLocale} (source) message; types come from the other locales`);
    const tags = new Set<string>();
    // The platform reports each locale's own problems before the kind conflicts.
    for (const code of codes)
      for (const problem of ownProblems(messages[code])) warn(problem, code);
    for (const code of codes) {
      for (const p of messages[code].params) {
        const conflict = take(taken, p, code);
        if (conflict) warn(conflict, code);
      }
      for (const t of messages[code].tags) tags.add(t);
    }
    const params = [...taken.values()].map((t) => t.param);
    return { entry: toWireKey(params, [...tags]), warnings, fromTranslations: [] };
  }

  for (const problem of ownProblems(source)) warn(problem, sourceLocale);
  // `<T>` takes one value per name: a string for a choice would replace another locale's tag.
  const tags = new Set(codes.flatMap((c) => (messages[c].error ? [] : messages[c].tags)));
  for (const code of codes) {
    if (code === sourceLocale) continue;
    const accepted = translationParams(source, messages[code]).filter((p) => !tags.has(p.name));
    for (const problem of compareWithSource(source, messages[code], accepted)) warn(problem, code);
    for (const p of accepted) {
      const conflict = take(taken, p, code);
      if (conflict) warn(conflict, code);
    }
  }
  const params = new Map(source.params.map((p) => [p.name, p]));
  for (const [name, { param }] of taken) params.set(name, param);
  return {
    entry: toWireKey([...params.values()], source.tags),
    warnings,
    fromTranslations: [...taken]
      .filter(([, { conflict }]) => !conflict)
      .map(([param, { locales }]) => ({ ...where, param, locales })),
  };
}
