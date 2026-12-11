declare const __DEV__: boolean;

/** The sentence of `reserved_segment`, this package's own code (the README table lists it). */
export const RESERVED_SEGMENT =
  "starts with a segment Next.js serves without the middleware (`api`, `_next`): the routing would never answer its URLs";

/**
 * A custom prefix or a `pathnames` path whose first segment the middleware never sees: `api`
 * (any case: the prefix is read without case) and `_next` exactly (`shouldSkipPath`, the
 * documented matcher). Development and
 * build only.
 */
export function checkReserved(config: { localePrefixes?: unknown; pathnames?: unknown }): void {
  const reserved = (path: unknown) => {
    const first = typeof path === "string" ? path.split("/")[1] || "" : "";
    return first.toLowerCase() === "api" || first === "_next";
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
