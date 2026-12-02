/**
 * Which `tsc --pretty false` lines fail a strict-consumer case. The gate runs with
 * `skipLibCheck: false` so that a problem in what Comvi ships surfaces: the app's own files
 * (`index.ts`, the generated `comvi.d.ts`), every `@comvi/*` declaration (as installed, or the
 * workspace `packages/<name>/dist` it links to), a location-less error (a bad tsconfig), any
 * line that is not a located diagnostic (a crash), a run without an exit status and a tsc that
 * fails without printing one all gate. Only other packages' declarations (a `.d.ts` file under
 * `node_modules`, not `@comvi/*`) are noise:
 * `@comvi/nuxt`'s types pull in the Nuxt and Vue ecosystem, whose `.d.ts` files do not check
 * cleanly outside a real Nuxt project.
 */
// Both read the diagnostic's FILE (the part before `(line,col)`), which may itself hold
// parentheses (a checkout at `../sdk (release)/`).
const COMVI = /(?:^|[\\/])(?:@comvi[\\/][^\\/]+|packages[\\/][a-z-]+[\\/]dist)[\\/]/;
/** Positively another package's declaration: a `.d.ts` file under `node_modules`. */
const THIRD_PARTY = /(?:^|[\\/])node_modules[\\/].*\.d\.[cm]?ts$/;
/** A located diagnostic: `file(line,col): error TSnnnn: …`. */
const LOCATED = /^(.+?)\(\d+,\d+\): error TS\d+:/;

/**
 * The gating lines of `output` (tsc exited with `status`; `null` when it was killed by a signal
 * or never started), or `""`. Only a POSITIVELY identified diagnostic in another package's
 * declaration (and its indented continuation lines) is dropped; every other line gates, so a
 * compiler crash (`Error: Debug Failure.`) or a launch error is never read as clean.
 */
export function gatingDiagnostics(output, status) {
  if (status === null || status === undefined)
    return `tsc ended with no exit status (killed by a signal, or it did not start)${output ? `:\n${output}` : ""}`;
  const lines = String(output).trim().split("\n").filter(Boolean);
  if (status !== 0 && lines.length === 0) return `tsc exited ${status} with no diagnostic`;
  const gating = [];
  let noise = false;
  for (const line of lines) {
    // An indented line continues the diagnostic above it (a chained message).
    if (/^\s/.test(line) && gating.length + (noise ? 1 : 0) > 0) {
      if (!noise) gating.push(line);
      continue;
    }
    const file = LOCATED.exec(line)?.[1];
    noise = file !== undefined && THIRD_PARTY.test(file) && !COMVI.test(file);
    if (!noise) gating.push(line);
  }
  return gating.join("\n");
}
