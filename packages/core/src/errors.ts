/**
 * Error codes and the default reporter.
 *
 * Every problem the runtime can hit is reported as an {@link I18nError} with a
 * stable `code`. The default reporter prints what the instance reports in
 * development and is silent in production: the production graph holds no
 * console call at all (contract test `tests/contracts/prod-graph.test.ts`).
 * Rendering never depends on which reporter is installed — dev and prod print
 * the same text.
 */

declare const __DEV__: boolean;

/**
 * A successful fallback is not one: a key a fallback locale answers reaches no `onError`
 * (development warns, see `fallbackLocale`).
 */
export type I18nErrorCode =
  "missing_key" | "missing_param" | "syntax" | "load_failed" | "invalid_locale";

export interface I18nError {
  code: I18nErrorCode;
  key?: string;
  locale?: string;
  ns?: string;
  /** `missing_param`: the parameter that had no usable value. */
  param?: string;
  /**
   * Human-readable explanation. Development builds; in production only the `syntax`
   * report of `{x, number|date|time}` carries one (the useFormat() hint), others are
   * `undefined`.
   */
  message?: string;
  cause?: unknown;
}

export type OnError = (error: I18nError) => void;

/** Dedupe set for the development warnings of the compiler (`devWarn`): one line per id. */
const seen = new Set<string>();

const once = (id: string): boolean => !seen.has(id) && !!seen.add(id);

/** Does nothing; shared so production code carries one empty function. */
export const noop = (): void => {};

/** A load failure's cause for the console: an Error's message, else the value as a string. */
const printable = (cause: unknown): string => {
  try {
    return String(cause instanceof Error ? cause.message : cause);
  } catch {
    return "(cause not printable)";
  }
};

/** The package an app installed, which every report names: a binding or adapter names itself. */
let R = "@comvi/core";
/** The adapter that wraps a binding (`@comvi/react` → `@comvi/next`), by the binding's name. */
const over: Record<string, string> = {};
/**
 * The reporting package's name; with `name`, sets it (the last package loaded wins) for the
 * core's own reports. `wraps`: the binding this adapter is built on, whose errors then carry
 * the adapter's name ({@link named}).
 */
export const reporter = (name?: string, wraps?: string): string => {
  if (wraps) over[wraps] = name!;
  return name ? (R = name) : R;
};
/** The name a binding's OWN errors carry: the adapter that wraps it, else the binding itself. */
export const named = (binding: string): string => over[binding] || binding;

/**
 * The reporter used when none is configured: development `console.error` for every report it
 * receives — the instance reports a read diagnostic once and a load failure per event, so
 * nothing is remembered here: a server's next request prints its own; production silent.
 */
export const defaultOnError: OnError = !__DEV__
  ? noop
  : (error) =>
      console.error(
        `[${R}] ${error.code}` +
          (error.key === undefined ? "" : ` "${error.key}"`) +
          (error.locale === undefined
            ? ""
            : error.code == "load_failed"
              ? ` (${error.locale}, namespace "${error.ns}")`
              : ` (${error.locale})`) +
          (error.code == "load_failed"
            ? `: ${printable(error.cause)}`
            : error.message
              ? `: ${error.message}`
              : ""),
      );

/** Development-only warning, printed once per `id`. Folds out of production builds. */
export const devWarn = (id: string, message: string): void => {
  if (__DEV__ && once("w\0" + id)) console.warn(`[${R}] ${message}`);
};

/** Test seam: forget which development warnings (`devWarn`) were already printed. */
export const _resetDevWarnings = (): void => seen.clear();
