import { DEFINE_ROUTING_KEYS } from "@comvi/locale-routing";

declare const __DEV__: boolean;

/**
 * The keys of `defineRouting` (routing contract 2.1): the shared list plus `use` (review S3 of
 * lot D1: the plugins are a key of the ROUTING object, so every URL producer reads them; core
 * request 2 of the lot D1-Next report adds it to `DEFINE_ROUTING_KEYS`).
 */
export const ROUTING_KEYS: readonly string[] = [...DEFINE_ROUTING_KEYS, "use"];

/**
 * Routing contract 5.4: `domains` with next.config `output: "export"` (static files, no
 * middleware to read the host) is a build error, `domain_export` (core request 3: the code joins
 * the shared table for `nuxt generate` too).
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
