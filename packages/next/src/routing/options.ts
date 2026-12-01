declare const __DEV__: boolean;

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
