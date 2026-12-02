/**
 * Which `tsc --pretty false` lines fail a strict-consumer case. The gate runs with
 * `skipLibCheck: false` so that a problem in what Comvi ships surfaces: the app's own files
 * (`index.ts`, the generated `comvi.d.ts`), every `@comvi/*` declaration (as installed, or the
 * workspace `packages/<name>/dist` it links to), a location-less error (a bad tsconfig) and a
 * tsc that fails without printing one all gate. Only other packages' declarations are noise:
 * `@comvi/nuxt`'s types pull in the Nuxt and Vue ecosystem, whose `.d.ts` files do not check
 * cleanly outside a real Nuxt project.
 */
const OWN = /^(?:index\.ts|comvi\.d\.ts)\(/;
const COMVI = /(?:^|[\\/])(?:@comvi[\\/][^\\/(]+|packages[\\/][a-z-]+[\\/]dist)[\\/][^(]*\(/;
const LOCATIONLESS = /^error TS\d+:/;

/** The gating lines of `output` (tsc exited with `status`), or `""`. */
export function gatingDiagnostics(output, status) {
  const lines = String(output).trim().split("\n").filter(Boolean);
  const gating = lines.filter((l) => OWN.test(l) || COMVI.test(l) || LOCATIONLESS.test(l));
  if (status !== 0 && lines.length === 0) return `tsc exited ${status} with no diagnostic`;
  return gating.join("\n");
}
