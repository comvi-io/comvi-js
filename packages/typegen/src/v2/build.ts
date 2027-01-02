/**
 * One key's wire entry from its messages in every locale — the platform's rule
 * (`buildWireKeyV2`, `platform/apps/api/src/modules/translations/typegen/schema-v2.ts`),
 * so a local directory and the platform route agree byte for byte:
 *
 * - the source locale's message decides params, kinds, select options, `other` and tags,
 *   except that a choice (`select`, `plural`, `selectordinal`) only a translation writes is a
 *   param of the key too ({@link translationParams}): the caller has to pass the value that
 *   locale chooses by (`formality` in German, which English does not have). Several
 *   translations' choices of one name merge as below. Any other difference from the source
 *   is a warning;
 * - a key with no source message takes the union of the other locales, in code-point
 *   order: a choice kind wins over a plain `{x}`; between two different non-string kinds
 *   the first locale's wins (a warning); select options merge, `other` only if all have it;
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
  /** The locales that write it as a choice, in code-point order. */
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

const isChoice = (p: ReadParam) =>
  p.kind === "select" || p.kind === "plural" || p.kind === "selectordinal";

/**
 * The params of `target` that the key takes from it although the source message does not
 * decide them so: a choice the source does not have, or has as a plain `{x}`. Not when
 *
 * - either message does not compile: what it asks for is unknown;
 * - the target adds a name and lacks one of the source's: a rename or a typo, not an addition;
 * - the name is reserved, or is a tag of the source: a translation must not stop generation.
 *
 * A plain `{x}` is never one of them: nothing tells it from a typo. `comvi check` accepts
 * these differences, unless the translations disagree on the kind (a warning here).
 */
export function translationParams(source: ReadMessage, target: ReadMessage): ReadParam[] {
  if (source.error !== undefined || target.error !== undefined) return [];
  const sourceKinds = new Map(source.params.map((p) => [p.name, p.kind]));
  const targetNames = new Set(target.params.map((p) => p.name));
  const complete = source.params.every((p) => targetNames.has(p.name));
  return target.params.filter((p) => {
    if (!isChoice(p) || source.tags.includes(p.name) || reservedReason(p.name)) return false;
    const kind = sourceKinds.get(p.name);
    return kind === undefined ? complete : kind === "string";
  });
}

/** Folds one more locale's `p` into `existing`, a param of the same name and kind. */
function mergeOptions(existing: ReadParam, p: ReadParam): void {
  if (existing.kind !== "select" || p.kind !== "select") return;
  existing.options ??= [];
  for (const o of p.options ?? []) if (!existing.options.includes(o)) existing.options.push(o);
  existing.other = existing.other === true && p.other === true;
}

const kindConflict = (p: ReadParam, kept: ReadParam, from: string | undefined) =>
  `{${p.name}} is ${p.kind} here but ${kept.kind} in ${from}; kept ${kept.kind}`;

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
      problems.push(`{${p.name}} is not in the source message`);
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

  if (!source) {
    if (codes.length === 0) return { entry: {}, warnings, fromTranslations: [] };
    warn(`no ${sourceLocale} (source) message; types come from the other locales`);
    const params = new Map<string, ReadParam>();
    const from = new Map<string, string>();
    const tags: string[] = [];
    for (const code of codes) {
      for (const p of messages[code].params) {
        const existing = params.get(p.name);
        if (!existing || (existing.kind === "string" && p.kind !== "string")) {
          params.set(p.name, clone(p));
          from.set(p.name, code);
        } else if (p.kind !== "string" && existing.kind !== p.kind) {
          warn(kindConflict(p, existing, from.get(p.name)), code);
        } else mergeOptions(existing, p);
      }
      for (const t of messages[code].tags) if (!tags.includes(t)) tags.push(t);
    }
    // The platform reports each locale's own problems before the kind conflicts.
    const conflicts = warnings.splice(1);
    for (const code of codes)
      for (const problem of ownProblems(messages[code])) warn(problem, code);
    warnings.push(...conflicts);
    return { entry: toWireKey([...params.values()], tags), warnings, fromTranslations: [] };
  }

  for (const problem of ownProblems(source)) warn(problem, sourceLocale);
  const added = new Map<string, { param: ReadParam; locales: string[] }>();
  for (const code of codes) {
    if (code === sourceLocale) continue;
    const accepted = translationParams(source, messages[code]);
    for (const problem of compareWithSource(source, messages[code], accepted)) warn(problem, code);
    for (const p of accepted) {
      const existing = added.get(p.name);
      if (!existing) {
        added.set(p.name, { param: clone(p), locales: [code] });
      } else if (existing.param.kind !== p.kind) {
        warn(kindConflict(p, existing.param, existing.locales[0]), code);
      } else {
        mergeOptions(existing.param, p);
        existing.locales.push(code);
      }
    }
  }
  const params = new Map(source.params.map((p) => [p.name, p]));
  for (const [name, { param }] of added) params.set(name, param);
  return {
    entry: toWireKey([...params.values()], source.tags),
    warnings,
    fromTranslations: [...added].map(([param, { locales }]) => ({ ...where, param, locales })),
  };
}
