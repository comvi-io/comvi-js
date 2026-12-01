/**
 * What node-entries asserts on each plain-Node import, as pure functions over the child's
 * result, so each has a test with its violation planted (checks.test.mjs).
 */

/** An entry imported in plain Node: it loads, exports exactly `exports`, and `probe` gives `expected`. */
export function importProblem({ specifier, exports, probe, expected }, { status, stdout, stderr }) {
  if (status !== 0) return `plain Node cannot import ${specifier}:\n${String(stderr).trim()}`;
  const { keys, probe: actual } = JSON.parse(stdout);
  if (JSON.stringify(keys) !== JSON.stringify(exports))
    return `${specifier} exports ${keys.join(", ")}; expected ${exports.join(", ")}`;
  if (actual !== expected) return `${specifier}: ${probe} returned ${actual}, expected ${expected}`;
  return undefined;
}

/** The `@comvi/next` root's `defineRouting()` in plain Node: the default `localePrefix`. */
export function nextRootProblem(label, { status, stdout, stderr }) {
  if (status !== 0)
    return `plain Node cannot import the @comvi/next root (${label}):\n${String(stderr).trim()}`;
  if (String(stdout).trim() !== '"as-needed"')
    return `the @comvi/next root (${label}): defineRouting().localePrefix is ${String(stdout).trim()}, expected "as-needed"`;
  return undefined;
}
