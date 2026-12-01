import {
  ADAPTER_LATER_VALUES,
  checkRoutingOptions,
  DEFINE_ROUTING_KEYS,
  routingError,
} from "@comvi/locale-routing";

declare const __DEV__: boolean;

/**
 * The keys of `defineRouting` (routing contract 2.1): the shared list plus `use` (the plugins
 * are a key of the ROUTING object, so every URL producer reads them).
 */
export const ROUTING_KEYS: readonly string[] = [...DEFINE_ROUTING_KEYS, "use"];

/**
 * Keys this adapter implements that the shared check still answers `later` for. Each is checked
 * by its own function
 * (`checkLocalePrefixes`, `checkUse` and the `domains` plugin's check) or below.
 */
export const UNLOCKED: readonly string[] = [
  "localePrefixes",
  "domains",
  "use",
  "trustForwardedHost",
];

/**
 * The shared schema check of the options (`allowed`: the keys of `defineRouting` or of
 * `createMiddleware`), with what this adapter implements accepted although the shared check
 * still answers `later` for it, and
 * `trustForwardedHost` a boolean. Development and build only (its callers fold it out).
 */
export function checkOptions(config: object, allowed: readonly string[]): void {
  const view: Record<string, unknown> = { ...config };
  for (const key of UNLOCKED) if (allowed.includes(key)) delete view[key];
  // a mode the core still keeps `later` for this adapter is one of its four: valid here
  const later = (ADAPTER_LATER_VALUES["@comvi/next"] || {}).localePrefix || [];
  if (later.includes(view.localePrefix)) delete view.localePrefix;
  checkRoutingOptions(view, allowed, "@comvi/next");
  // `domains` of another shape than an array: the plugin's check (which validates the entries)
  // runs only with the plugin, and `use_missing` only for a non-empty list
  const domains = (config as { domains?: unknown }).domains;
  if (domains !== undefined && !Array.isArray(domains))
    throw routingError("@comvi/next", "domain_entry", "`domains`", ": write an array");
  const trust = (config as { trustForwardedHost?: unknown }).trustForwardedHost;
  if (allowed.includes("trustForwardedHost") && trust !== undefined && typeof trust !== "boolean")
    throw routingError("@comvi/next", "invalid_value", "`trustForwardedHost`", " true, false");
}

/**
 * Routing contract 5.4: `domains` with next.config `output: "export"` (static files, no
 * middleware to read the host) is a build error, `domain_export`.
 */
/** The sentence of `domain_export`, this package's own code (the README table lists it). */
export const DOMAIN_EXPORT =
  'needs a server: next.config `output: "export"` serves static files, where no middleware reads the host';

export function checkExport(domains: readonly unknown[] | undefined): void {
  if (
    !domains ||
    !domains.length ||
    String(process.env.__NEXT_CONFIG_OUTPUT as unknown) !== "export"
  )
    return;
  const error = new Error(
    "[@comvi/next] `domains` " +
      (__DEV__ ? DOMAIN_EXPORT + " (domain_export)" : "(domain_export)") +
      ".",
  ) as Error & { code: string };
  error.code = "domain_export";
  throw error;
}

/** The sentence of `reserved_segment`, this package's own code (the README table lists it). */
export const RESERVED_SEGMENT =
  "starts with a segment Next.js serves without the middleware (`api`, `_next…`): the routing would never answer its URLs";

/**
 * A custom prefix or a `pathnames` path whose first segment the middleware never sees: `api`
 * (any case: the prefix is read without case) and `_next…` (`shouldSkipPath`). Development and
 * build only.
 */
export function checkReserved(config: { localePrefixes?: unknown; pathnames?: unknown }): void {
  const reserved = (path: unknown) => {
    const first = typeof path === "string" ? path.split("/")[1] || "" : "";
    return first.toLowerCase() === "api" || first.startsWith("_next");
  };
  const fail = (where: string) => {
    const error = new Error(
      "[@comvi/next] " +
        where +
        " " +
        (__DEV__ ? RESERVED_SEGMENT + " (reserved_segment)" : "(reserved_segment)") +
        ".",
    ) as Error & { code: string };
    error.code = "reserved_segment";
    throw error;
  };
  const prefixes = config.localePrefixes;
  if (prefixes && typeof prefixes === "object")
    for (const [l, v] of Object.entries(prefixes))
      if (reserved(v)) fail('`localePrefixes["' + l + '"]`');
  const map = config.pathnames;
  if (map && typeof map === "object")
    for (const [key, page] of Object.entries(map)) {
      if (reserved(key)) fail('`pathnames["' + key + '"]`');
      if (page && typeof page === "object")
        for (const [l, v] of Object.entries(page))
          if (reserved(v)) fail('`pathnames["' + key + '"]["' + l + '"]`');
    }
}
