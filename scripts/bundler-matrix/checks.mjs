/**
 * What a bundler-matrix combination (bundler × mode × case) checks on the bundle it built, as
 * pure functions over the bundle's text and module IDs, so each check has a test that plants
 * its violation (checks.test.mjs). `run.mjs` builds, executes and reports.
 */

/** A value for the whole matrix, or a map keyed by `"<bundler>:<mode>"` with a `default`. */
export function perMode(value, bundler, mode) {
  if (value === undefined || typeof value === "string" || Array.isArray(value)) return value;
  return value[`${bundler}:${mode}`] ?? value.default;
}

/** The packed core is side-effect free in 0.8 (no registration chunk); else what is wrong. */
export function sideEffectsProblem(sideEffects) {
  return sideEffects === false
    ? undefined
    : `packed @comvi/core sideEffects must be false (0.8 has no registration chunk), got: ${JSON.stringify(sideEffects)}`;
}

/**
 * The problems of one bundle: the export condition (core's `devMarker` in the development
 * bundle and not in the production one; a `noCore` case asserts its condition on module IDs),
 * the case's `devOnlyText` in the same two directions, `absentModules` absent and
 * `presentModules` present (module-ID fragments, matched as substrings).
 */
export function bundleProblems({ testCase, bundler, mode, label, content, moduleIds, devMarker }) {
  const problems = [];
  const hasDevMarker = content.includes(devMarker);
  if (!testCase.noCore && mode === "development" && !hasDevMarker)
    problems.push(`${label}: development condition not resolved (dev marker missing)`);
  if (mode === "production" && hasDevMarker)
    problems.push(`${label}: production bundle contains the development build of core`);
  const devTextWrong = (testCase.devOnlyText ?? []).filter(
    (text) => content.includes(text) !== (mode === "development"),
  );
  if (devTextWrong.length > 0)
    problems.push(
      mode === "development"
        ? `${label}: development bundle is MISSING dev-only text ${devTextWrong.map((t) => JSON.stringify(t)).join(", ")} — the "development" artifact of the binding was not resolved, so its IS_DEV diagnostics are dead`
        : `${label}: production bundle CONTAINS dev-only text ${devTextWrong.map((t) => JSON.stringify(t)).join(", ")}`,
    );
  const leaked = (perMode(testCase.absentModules, bundler, mode) ?? []).flatMap((fragment) =>
    moduleIds.filter((id) => id.includes(fragment)),
  );
  if (leaked.length > 0)
    problems.push(`${label}: modules expected absent, found ${leaked.join(", ")}`);
  const absent = (perMode(testCase.presentModules, bundler, mode) ?? []).filter(
    (fragment) => !moduleIds.some((id) => id.includes(fragment)),
  );
  if (absent.length > 0)
    problems.push(`${label}: modules expected present, none matched ${absent.join(", ")}`);
  return problems;
}
