import {
  choiceValue,
  readMessage,
  reservedReason,
  translationParams,
  type ReadMessage,
} from "@comvi/typegen";
import { DEFAULT_NAMESPACE } from "../defaults";
import { emptyDictionary, hasOwnKey } from "../utils/dictionary";
import type { TranslationData } from "../types";

/** Plural rules of `Intl` type `"cardinal"` (`plural`) or `"ordinal"` (`selectordinal`). */
export type PluralRuleType = "cardinal" | "ordinal";

export interface CatalogCheckOptions {
  /** Locale → namespace → key → message, as `TranslationSync.readTranslations` returns it. */
  translations: TranslationData;
  /** The locale every other catalog is compared against. */
  source: string;
  /** The locales to report on. Listed twice counts once; the source is never one of them. */
  targets: string[];
  /** The namespaces to compare. Listed twice counts once. */
  namespaces: string[];
  /** Report a target message equal to its source message (warning). */
  identical?: boolean;
  /** Fail on warnings too. */
  strict?: boolean;
  /**
   * The plural categories `locale` has, or `undefined` when the locale is
   * unknown. Defaults to `Intl.PluralRules` of the running Node.
   */
  pluralCategories?: (locale: string, type: PluralRuleType) => string[] | undefined;
}

export interface CatalogCheckParamsFinding {
  key: string;
  source: string[];
  target: string[];
  /**
   * The target's params another checked locale uses differently, so no one value is typed for
   * both: a select here and a plural there, or a tag there. Left out when there are none.
   */
  conflicts?: string[];
}

export interface CatalogCheckPluralFinding {
  key: string;
  argument: string;
  /**
   * `missing-other` (error): no `other` branch. `invalid-selector` (error): a
   * selector the locale does not have. `missing-category` (warning): a
   * category the locale has and the message does not write. Each plural of an
   * argument written twice is judged on its own. An exact selector core does
   * not compile (`=x`, `=1e3`) is an `unsupportedIcu` finding instead.
   */
  problem: "missing-other" | "invalid-selector" | "missing-category";
  categories: string[];
}

export interface CatalogCheckSelectFinding {
  key: string;
  argument: string;
  source: string[];
  target: string[];
}

export interface CatalogCheckTagsFinding {
  key: string;
  source: string[];
  target: string[];
}

export interface CatalogCheckAddedTagFinding {
  key: string;
  /** Each tag name of the target, once, sorted. */
  tags: string[];
}

export interface CatalogCheckSyntaxFinding {
  key: string;
  /** Why `@comvi/core` cannot compile the message (it renders the key instead). */
  message: string;
}

export interface CatalogCheckUnclosedTagFinding {
  key: string;
  /** Each opening tag never closed, by name, once per occurrence, in message order. */
  tags: string[];
}

export interface CatalogCheckReservedFinding {
  key: string;
  /** Each param or tag name of the message that is reserved, once, sorted. */
  names: string[];
}

export interface CatalogCheckTagParamFinding {
  key: string;
  /** Each name the message uses both as a `{param}` and as a `<tag>`, once, sorted. */
  names: string[];
}

export interface CatalogCheckUnsupportedIcuFinding {
  key: string;
  argumentType: string;
}

/** What is wrong with the source catalog itself, reported once. */
export interface CatalogCheckSourceReport {
  locale: string;
  /** Error: the source message is empty or blank. */
  emptySource: string[];
  /** The source's own plural groups, judged against the source locale's rules. */
  plural: CatalogCheckPluralFinding[];
  /**
   * Error: a message `@comvi/core` cannot compile — an unclosed `{`, a closing tag that
   * closes nothing, a select without `other` — so it renders the key.
   */
  syntax: CatalogCheckSyntaxFinding[];
  /**
   * Warning: an opening tag that is never closed. Core renders it as its own text (the
   * message is valid and its types accept it); most likely a typo, `<br>` for `<br/>`.
   */
  unclosedTag: CatalogCheckUnclosedTagFinding[];
  /** Error: an argument type `@comvi/core` does not compile. */
  unsupportedIcu: CatalogCheckUnsupportedIcuFinding[];
  /** Error: a param or tag with a reserved name ({@link CatalogCheckLocaleReport.reserved}). */
  reserved: CatalogCheckReservedFinding[];
  /** Error: a name that is both a param and a tag ({@link CatalogCheckLocaleReport.tagParam}). */
  tagParam: CatalogCheckTagParamFinding[];
  /** `Intl` does not know the source locale: only `other` was checked. */
  localeUnknown: boolean;
}

export interface CatalogCheckLocaleReport {
  /**
   * Error: a source key absent or empty in the target. A whitespace-only value
   * counts too — stricter than core, which renders it, blank.
   */
  missing: string[];
  /** Warning: a target key the source does not have. */
  stale: string[];
  /**
   * Error: the target lacks a param of the source, or has one the types cannot take. A param
   * only the target has is no error: the generated types ask the caller for it
   * (`translationParams` of `@comvi/typegen`) and `report.translationParams` lists it. It is one when
   * another checked target uses the name differently ({@link CatalogCheckParamsFinding.conflicts}).
   */
  params: CatalogCheckParamsFinding[];
  plural: CatalogCheckPluralFinding[];
  /** Error: the select selectors differ; a select the types take from the target is accepted. */
  select: CatalogCheckSelectFinding[];
  /** Error: the source uses tags and the target's tag names differ. */
  tags: CatalogCheckTagsFinding[];
  /**
   * Warning: the source has no tags and the target has. The code was written for the source, so
   * most likely nothing renders the tag and the app shows its text without it.
   */
  addedTag: CatalogCheckAddedTagFinding[];
  /** Error: a message `@comvi/core` cannot compile, so it renders the key. */
  syntax: CatalogCheckSyntaxFinding[];
  /** Warning: an opening tag that is never closed; core renders it as text. */
  unclosedTag: CatalogCheckUnclosedTagFinding[];
  /** Error: an argument type `@comvi/core` does not compile. */
  unsupportedIcu: CatalogCheckUnsupportedIcuFinding[];
  /**
   * Error: a param or tag with a reserved name (`ns`, `locale`, `markers`,
   * `default`, `i18nKey`, `components`, `key`, …), the list the type generator refuses. Each
   * message of the locale is judged on its own, a key the source lacks included.
   */
  reserved: CatalogCheckReservedFinding[];
  /**
   * Error: a name the message uses both as a `{param}` and as a `<tag>` (`{n} <n>more</n>`):
   * the type generator refuses it, one value cannot be a value and a tag handler.
   */
  tagParam: CatalogCheckTagParamFinding[];
  /** Warning (opt-in): the target message equals the source message. */
  identical: string[];
  /** `Intl` does not know the locale: only `other` and exact selectors were checked. */
  localeUnknown: boolean;
}

/** Findings per rule across the source and every target. */
export interface CatalogCheckSummary {
  missing: number;
  stale: number;
  emptySource: number;
  params: number;
  plural: number;
  select: number;
  tags: number;
  addedTag: number;
  syntax: number;
  unclosedTag: number;
  unsupportedIcu: number;
  reserved: number;
  tagParam: number;
  identical: number;
}

/** A param the generated types take from translations: a fact to read, not a finding. */
export interface CatalogCheckTranslationParam {
  param: string;
  /** The locales that ask for it, sorted. */
  locales: string[];
  /** The keys, sorted. */
  keys: string[];
}

export interface CatalogCheckReport {
  source: CatalogCheckSourceReport;
  /** Source keys across the compared namespaces. */
  keys: number;
  locales: Record<string, CatalogCheckLocaleReport>;
  /**
   * Every param the types take from translations, by name: one the source does not have, or a
   * select or plural the source writes as a plain `{x}`. Not counted and never fails the run: it
   * may be meant (`formality`) or a typo, and only a person can tell. One that cannot be typed
   * is a finding instead.
   */
  translationParams: CatalogCheckTranslationParam[];
  summary: CatalogCheckSummary;
  errors: number;
  warnings: number;
  ok: boolean;
}

/** One message as `@comvi/core` reads it, in the terms the rules compare. */
interface Shape {
  /** The message as the types read it. */
  read: ReadMessage;
  params: string[];
  tags: string[];
  /** `select` argument → its selectors, merged over every use of the name. */
  selects: Record<string, string[]>;
  /** Every plural and selectordinal argument as written, one entry per use. */
  plurals: { argument: string; type: PluralRuleType; selectors: string[]; offset?: number }[];
  /** Opening tags never closed, which core renders as text. */
  unclosed: string[];
  /** The argument type core refuses. */
  unsupported?: string;
  /** Any other reason core refuses the message (a plural without `other` is a plural finding). */
  syntax?: string;
  /** Core stops reading at a refusal: what follows it is unknown, so nothing is compared. */
  broken: boolean;
}

/**
 * Reads `text` with `@comvi/core`'s own scanner (through `@comvi/typegen`'s reader), the
 * grammar that renders it and that the generated types come from.
 */
function shapeOf(text: string): Shape {
  const read = readMessage(text);
  const selects = emptyDictionary<string[]>();
  const plurals: Shape["plurals"] = [];
  for (const choice of read.choices) {
    if (choice.kind === "select") {
      const merged = (selects[choice.name] ??= []);
      for (const selector of choice.selectors)
        if (!merged.includes(selector)) merged.push(selector);
    } else {
      plurals.push({
        argument: choice.name,
        type: choice.kind === "selectordinal" ? "ordinal" : "cardinal",
        selectors: choice.selectors,
        offset: choice.offset,
      });
    }
  }
  const shape: Shape = {
    read,
    params: read.params.map((param) => param.name),
    tags: [...read.tags].sort(),
    selects,
    plurals: plurals.sort((a, b) => a.argument.localeCompare(b.argument)),
    broken: read.error !== undefined,
    unclosed: read.unclosed,
  };
  if (read.unsupported !== undefined) shape.unsupported = read.unsupported;
  else if (read.error !== undefined) {
    // A plural or selectordinal without `other` is reported by the plural rule.
    const pluralWithoutOther = plurals.some((p) => !p.selectors.includes("other"));
    if (!(pluralWithoutOther && /needs an `other` branch$/.test(read.error)))
      shape.syntax = read.error;
  }
  return shape;
}

function isBlank(value: string | undefined): boolean {
  return value === undefined || value.trim() === "";
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

function sorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort();
}

/**
 * `Intl.PluralRules` of the running Node. A locale `Intl` does not support is
 * `undefined`, where `@comvi/core` would silently fall back to the default
 * rules.
 */
function intlPluralCategories(): (locale: string, type: PluralRuleType) => string[] | undefined {
  const cache = new Map<string, string[] | undefined>();
  return (locale, type) => {
    const id = `${locale}\u0000${type}`;
    if (!cache.has(id)) {
      let categories: string[] | undefined;
      try {
        // `pt_BR.json` is pt-BR: BCP 47 separates subtags with `-` only.
        const tag = locale.replace(/_/g, "-");
        if (Intl.PluralRules.supportedLocalesOf(tag).length > 0) {
          categories = new Intl.PluralRules(tag, { type }).resolvedOptions().pluralCategories;
        }
      } catch {
        // A tag `Intl` cannot parse is a locale it does not know.
      }
      cache.set(id, categories);
    }
    return cache.get(id);
  };
}

/** Numbers probed for {@link selectsOnly}: ±0…200, with one and two fraction digits, and two large. */
const PROBES = Array.from({ length: 201 }, (_, i) => [i, -i, i + 0.5, -i - 0.5, i + 0.25]).flat();
PROBES.push(1e3, 1e6);
const onlyCache = new Map<string, boolean>();

/**
 * Whether `category` of `locale`'s `Intl` rules selects `n` and no other probed number, so an
 * exact selector `=n` renders every count of the category. False where `Intl` does not know the
 * locale.
 */
function selectsOnly(locale: string, type: PluralRuleType, category: string, n: number): boolean {
  const id = `${locale}\u0000${type}\u0000${category}\u0000${n}`;
  let only = onlyCache.get(id);
  if (only === undefined) {
    only = false;
    try {
      const tag = locale.replace(/_/g, "-");
      if (Intl.PluralRules.supportedLocalesOf(tag).length > 0) {
        const rules = new Intl.PluralRules(tag, { type });
        only =
          rules.select(n) === category &&
          PROBES.every((x) => x === n || rules.select(x) !== category);
      }
    } catch {
      // A tag `Intl` cannot parse is a locale it does not know.
    }
    onlyCache.set(id, only);
  }
  return only;
}

/**
 * Offline validation of local catalogs against the source locale: what is
 * missing, stale or empty, and whether each translation asks for the same
 * parameters, plural and select branches and tags as its source. Messages are
 * read with `@comvi/core`'s own scanner, the one the generated types come from,
 * so `check`, the types and the rendered message agree about every message.
 */
export class CatalogCheck {
  static run(options: CatalogCheckOptions): CatalogCheckReport {
    const { translations, source, identical = false, strict = false } = options;
    const pluralCategories = options.pluralCategories ?? intlPluralCategories();
    // Injected rules name categories, not the numbers they select: no `=N` stands for one.
    const only = options.pluralCategories ? () => false : selectsOnly;
    const namespaces = sorted(options.namespaces);
    const targets = sorted(options.targets).filter((target) => target !== source);

    const label = (namespace: string, key: string) =>
      namespace === DEFAULT_NAMESPACE ? key : `${namespace}:${key}`;
    const sourceCatalog = (namespace: string) => translations[source]?.[namespace] ?? {};

    // The source pass: each source message is scanned once, and what is wrong
    // with the source itself is reported once, with or without targets.
    const sourceReport: CatalogCheckSourceReport = {
      locale: source,
      emptySource: [],
      plural: [],
      syntax: [],
      unclosedTag: [],
      unsupportedIcu: [],
      reserved: [],
      tagParam: [],
      localeUnknown: pluralCategories(source, "cardinal") === undefined,
    };
    const sourceShapes = new Map<string, Shape>();
    let keys = 0;
    for (const namespace of namespaces) {
      const catalog = sourceCatalog(namespace);
      for (const key of Object.keys(catalog).sort()) {
        keys++;
        const id = label(namespace, key);
        if (isBlank(catalog[key])) {
          sourceReport.emptySource.push(id);
          continue;
        }
        const shape = shapeOf(catalog[key]);
        sourceShapes.set(`${namespace}\u0000${key}`, shape);
        if (shape.unsupported !== undefined) {
          sourceReport.unsupportedIcu.push({ key: id, argumentType: shape.unsupported });
        } else {
          sourceReport.plural.push(
            ...judgePlurals(id, shape, source, sourceReport.localeUnknown, pluralCategories, only),
          );
        }
        if (shape.syntax !== undefined) {
          sourceReport.syntax.push({ key: id, message: shape.syntax });
        }
        if (shape.unclosed.length > 0) {
          sourceReport.unclosedTag.push({ key: id, tags: shape.unclosed });
        }
        judgeNames(id, shape, sourceReport);
      }
    }

    const summary: CatalogCheckSummary = {
      missing: 0,
      stale: 0,
      emptySource: sourceReport.emptySource.length,
      params: 0,
      plural: sourceReport.plural.length,
      select: 0,
      tags: 0,
      addedTag: 0,
      syntax: sourceReport.syntax.length,
      unclosedTag: sourceReport.unclosedTag.length,
      unsupportedIcu: sourceReport.unsupportedIcu.length,
      reserved: sourceReport.reserved.length,
      tagParam: sourceReport.tagParam.length,
      identical: 0,
    };
    let errors =
      sourceReport.emptySource.length +
      sourceReport.unsupportedIcu.length +
      sourceReport.syntax.length +
      sourceReport.reserved.length +
      sourceReport.tagParam.length;
    let warnings = sourceReport.unclosedTag.length;
    for (const plural of sourceReport.plural) {
      if (plural.problem === "missing-category") warnings++;
      else errors++;
    }

    // Each target message is scanned once, here, before any is compared: whether a param
    // only translations have is accepted depends on every target that has it.
    const shapes = new Map<string, Map<string, Shape>>();
    /**
     * Such a param → how the targets use the name: as what kinds of choice, or as a tag.
     */
    const uses = new Map<string, Set<string>>();
    const addUse = (id: string, use: string) => uses.set(id, (uses.get(id) ?? new Set()).add(use));
    for (const target of targets)
      for (const namespace of namespaces) {
        const messages = translations[target]?.[namespace] ?? {};
        const read = new Map<string, Shape>();
        shapes.set(`${target}\u0000${namespace}`, read);
        for (const key of Object.keys(messages).sort()) {
          if (isBlank(messages[key])) continue;
          const shape = shapeOf(messages[key]);
          read.set(key, shape);
          const sourceShape = sourceShapes.get(`${namespace}\u0000${key}`);
          if (!sourceShape) continue;
          if (!shape.broken)
            for (const tag of shape.tags) addUse(`${namespace}\u0000${key}\u0000${tag}`, "tag");
          // Any value fits a plain `{x}`.
          for (const { name, kind } of translationParams(sourceShape.read, shape.read))
            if (kind !== "string")
              addUse(`${namespace}\u0000${key}\u0000${name}`, choiceValue(kind));
        }
      }

    const fromTranslations = new Map<string, { locales: Set<string>; keys: Set<string> }>();
    // Null prototype: a locale file named `__proto__.json` is an entry.
    const locales = emptyDictionary<CatalogCheckLocaleReport>();
    for (const target of targets) {
      const report: CatalogCheckLocaleReport = {
        missing: [],
        stale: [],
        params: [],
        plural: [],
        select: [],
        tags: [],
        addedTag: [],
        syntax: [],
        unclosedTag: [],
        unsupportedIcu: [],
        reserved: [],
        tagParam: [],
        identical: [],
        localeUnknown: pluralCategories(target, "cardinal") === undefined,
      };

      for (const namespace of namespaces) {
        const sourceMessages = sourceCatalog(namespace);
        const targetMessages = translations[target]?.[namespace] ?? {};

        const targetShapes = shapes.get(`${target}\u0000${namespace}`)!;
        for (const key of Object.keys(targetMessages).sort()) {
          if (!hasOwnKey(sourceMessages, key)) report.stale.push(label(namespace, key));
          // Every message the locale has, a key the source lacks included: the names a
          // translator wrote are judged where they were written.
          const shape = targetShapes.get(key);
          if (shape) judgeNames(label(namespace, key), shape, report);
        }

        for (const key of Object.keys(sourceMessages).sort()) {
          const sourceShape = sourceShapes.get(`${namespace}\u0000${key}`);
          // An empty source message is a source finding, not one per target.
          if (!sourceShape) continue;

          const id = label(namespace, key);
          const targetValue = hasOwnKey(targetMessages, key) ? targetMessages[key] : undefined;
          if (isBlank(targetValue)) {
            report.missing.push(id);
            continue;
          }

          compareMessages(id, sourceShape, targetShapes.get(key)!, target, report, {
            pluralCategories,
            only,
            conflict: ({ name, kind }) => {
              const used = uses.get(`${namespace}\u0000${key}\u0000${name}`);
              return !!used && (used.has("tag") || (kind !== "string" && used.size > 1));
            },
            typed: (name) => {
              // Two other targets disagree on it: an error there, and not in typegen's list.
              if ((uses.get(`${namespace}\u0000${key}\u0000${name}`)?.size ?? 0) > 1) return;
              const found = fromTranslations.get(name) ?? { locales: new Set(), keys: new Set() };
              fromTranslations.set(name, found);
              found.locales.add(target);
              found.keys.add(id);
            },
          });

          if (identical && targetValue === sourceMessages[key]) report.identical.push(id);
        }
      }

      for (const plural of report.plural) {
        if (plural.problem === "missing-category") warnings++;
        else errors++;
      }
      errors +=
        report.missing.length +
        report.params.length +
        report.select.length +
        report.tags.length +
        report.syntax.length +
        report.unsupportedIcu.length +
        report.reserved.length +
        report.tagParam.length;
      warnings +=
        report.stale.length +
        report.addedTag.length +
        report.unclosedTag.length +
        report.identical.length;

      summary.missing += report.missing.length;
      summary.stale += report.stale.length;
      summary.params += report.params.length;
      summary.plural += report.plural.length;
      summary.select += report.select.length;
      summary.tags += report.tags.length;
      summary.addedTag += report.addedTag.length;
      summary.syntax += report.syntax.length;
      summary.unclosedTag += report.unclosedTag.length;
      summary.unsupportedIcu += report.unsupportedIcu.length;
      summary.reserved += report.reserved.length;
      summary.tagParam += report.tagParam.length;
      summary.identical += report.identical.length;
      locales[target] = report;
    }

    return {
      source: sourceReport,
      keys,
      locales,
      translationParams: sorted(fromTranslations.keys()).map((param) => ({
        param,
        locales: sorted(fromTranslations.get(param)!.locales),
        keys: sorted(fromTranslations.get(param)!.keys),
      })),
      summary,
      errors,
      warnings,
      ok: errors === 0 && (!strict || warnings === 0),
    };
  }
}

/**
 * Every message of `translations` that `@comvi/core` renders as its key: what `check` reports
 * under `syntax`, and a plural or selectordinal without `other` (a `plural` error there). An
 * argument type core does not compile (`unsupportedIcu`) is not one of them. Locale, namespace
 * and key sorted.
 */
export function syntaxErrors(
  translations: TranslationData,
): { locale: string; namespace: string; key: string; message: string }[] {
  const found = [];
  for (const locale of sorted(Object.keys(translations)))
    for (const namespace of sorted(Object.keys(translations[locale])))
      for (const key of Object.keys(translations[locale][namespace]).sort()) {
        const value = translations[locale][namespace][key];
        const shape = isBlank(value) ? undefined : shapeOf(value);
        const message =
          shape?.syntax ??
          (shape?.unsupported === undefined &&
          shape?.plurals.some((p) => !p.selectors.includes("other"))
            ? "a plural or selectordinal without `other`"
            : undefined);
        if (message !== undefined) found.push({ locale, namespace, key, message });
      }
  return found;
}

/** The names a message may not use: reserved ones, and one both a param and a tag. */
function judgeNames(
  key: string,
  shape: Shape,
  report: Pick<CatalogCheckLocaleReport, "reserved" | "tagParam">,
): void {
  const reserved = sorted([...shape.params, ...shape.tags].filter(reservedReason));
  if (reserved.length > 0) report.reserved.push({ key, names: reserved });
  const both = sorted(shape.tags.filter((tag) => shape.params.includes(tag)));
  if (both.length > 0) report.tagParam.push({ key, names: both });
}

function compareMessages(
  key: string,
  source: Shape,
  target: Shape,
  locale: string,
  report: CatalogCheckLocaleReport,
  context: {
    pluralCategories: NonNullable<CatalogCheckOptions["pluralCategories"]>;
    only: typeof selectsOnly;
    /** Another target uses the name differently ({@link CatalogCheckParamsFinding.conflicts}). */
    conflict: (param: ReadMessage["params"][number]) => boolean;
    /** Called with each param the types take from this target. */
    typed: (name: string) => void;
  },
): void {
  if (target.unsupported !== undefined) {
    report.unsupportedIcu.push({ key, argumentType: target.unsupported });
  }

  // A tag counts once it closes, so a target that stops before its closing tag lists no tags
  // there: only a target read to the end is compared (a broken source still is).
  if (source.tags.length > 0 && !target.broken && !sameSet(source.tags, target.tags)) {
    report.tags.push({ key, source: source.tags, target: target.tags });
  }
  // A broken source may have a tag after the point where core stopped reading it.
  if (source.tags.length === 0 && !source.broken && !target.broken && target.tags.length > 0) {
    report.addedTag.push({ key, tags: target.tags });
  }
  if (target.syntax !== undefined) {
    report.syntax.push({ key, message: target.syntax });
  }
  if (target.unclosed.length > 0) {
    report.unclosedTag.push({ key, tags: target.unclosed });
  }

  // Core stops reading at what it refuses, so the rest of that message is unknown:
  // comparing what is left would report a difference nobody wrote. The target's plurals
  // are still judged (a plural without `other` is how a target breaks most often),
  // unless either side uses an argument type core does not implement.
  if (source.broken || target.broken) {
    if (source.unsupported === undefined && target.unsupported === undefined)
      report.plural.push(
        ...judgePlurals(
          key,
          target,
          locale,
          report.localeUnknown,
          context.pluralCategories,
          context.only,
        ),
      );
    return;
  }

  const sourceParams = sorted(source.params);
  const targetParams = sorted(target.params);
  const typed = translationParams(source.read, target.read);
  const fromTarget = typed.map((p) => p.name);
  const conflicts = sorted(typed.filter(context.conflict).map((p) => p.name));
  const missing = sourceParams.some((name) => !targetParams.includes(name));
  const refused = targetParams.some(
    (name) => !sourceParams.includes(name) && !fromTarget.includes(name),
  );
  if (missing || refused || conflicts.length > 0) {
    report.params.push({
      key,
      source: sourceParams,
      target: targetParams,
      ...(conflicts.length > 0 ? { conflicts } : {}),
    });
  }

  // A name the target itself uses as a select and as a plural is no one value either.
  const both = (name: string) =>
    name in target.selects && target.plurals.some((p) => p.argument === name);
  for (const name of fromTarget) if (!conflicts.includes(name) && !both(name)) context.typed(name);

  for (const argument of sorted([...Object.keys(source.selects), ...Object.keys(target.selects)])) {
    // The source has no such select to compare with: the types take the target's, or the
    // params rule has refused the name.
    const added = fromTarget.includes(argument) || !source.params.includes(argument);
    if (added && !both(argument)) continue;
    const sourceSelectors = sorted(source.selects[argument] ?? []);
    const targetSelectors = sorted(target.selects[argument] ?? []);
    if (!sameSet(sourceSelectors, targetSelectors)) {
      report.select.push({ key, argument, source: sourceSelectors, target: targetSelectors });
    }
  }

  report.plural.push(
    ...judgePlurals(
      key,
      target,
      locale,
      report.localeUnknown,
      context.pluralCategories,
      context.only,
    ),
  );

  // A source plural the target wrote as a plain `{count}`: the param still matches, and no
  // plural is left to judge, so every category the locale has but `other` is missing.
  for (const { argument, type } of source.plurals) {
    if (target.plurals.some((p) => p.argument === argument && p.type === type)) continue;
    const categories = report.localeUnknown ? undefined : context.pluralCategories(locale, type);
    const absent = sorted((categories ?? []).filter((category) => category !== "other"));
    if (absent.length > 0)
      report.plural.push({ key, argument, problem: "missing-category", categories: absent });
  }
}

/**
 * Each plural and selectordinal group of one message against `locale`'s
 * rules: `other` everywhere, categories only where `Intl` knows the locale.
 */
function judgePlurals(
  key: string,
  shape: Shape,
  locale: string,
  localeUnknown: boolean,
  pluralCategories: NonNullable<CatalogCheckOptions["pluralCategories"]>,
  only: typeof selectsOnly,
): CatalogCheckPluralFinding[] {
  const findings: CatalogCheckPluralFinding[] = [];
  for (const { argument, type, selectors, offset } of shape.plurals) {
    if (!selectors.includes("other")) {
      findings.push({ key, argument, problem: "missing-other", categories: ["other"] });
    }
    // In a locale `Intl` does not know, only `other` is judged. An `=`
    // selector here is always one core compiles: the scanner reports any other
    // as an unsupported argument, and callers skip such a message.
    const categories = localeUnknown ? undefined : pluralCategories(locale, type);
    if (categories === undefined) continue;

    const invalid = sorted(
      selectors.filter((selector) => !selector.startsWith("=") && !categories.includes(selector)),
    );
    if (invalid.length > 0) {
      findings.push({ key, argument, problem: "invalid-selector", categories: invalid });
    }

    // `=0` writes ar `zero` out: that category selects 0 and nothing else. Not under an
    // `offset:`, which picks the category from the value minus the offset.
    const exact = offset
      ? []
      : selectors.filter((s) => s.startsWith("=")).map((s) => Number(s.slice(1)));
    const absent = sorted(
      categories.filter(
        (category) =>
          category !== "other" &&
          !selectors.includes(category) &&
          !exact.some((n) => only(locale, type, category, n)),
      ),
    );
    if (absent.length > 0) {
      findings.push({ key, argument, problem: "missing-category", categories: absent });
    }
  }
  return findings;
}
