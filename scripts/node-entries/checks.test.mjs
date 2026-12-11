import { test } from "node:test";
import assert from "node:assert/strict";
import { importProblem, nextRootProblem } from "./checks.mjs";

const CASE = {
  specifier: "@comvi/core/format",
  exports: ["a", "b"],
  probe: "m.a()",
  expected: "1",
};
const out = (keys, probe) => JSON.stringify({ keys, probe });

test("an entry that loads, with exactly its exports and the probe's value, passes", () => {
  assert.equal(importProblem(CASE, { status: 0, stdout: out(["a", "b"], "1") }), undefined);
});

test("a failed import, a missing or extra export, and a wrong probe value each fail", () => {
  assert.match(
    importProblem(CASE, { status: 1, stdout: "", stderr: "ERR_MODULE_NOT_FOUND" }),
    /cannot import/,
  );
  assert.match(importProblem(CASE, { status: 0, stdout: out(["a"], "1") }), /expected a, b/);
  assert.match(
    importProblem(CASE, { status: 0, stdout: out(["a", "b", "c"], "1") }),
    /expected a, b/,
  );
  assert.match(importProblem(CASE, { status: 0, stdout: out(["a", "b"], "2") }), /returned 2/);
});

test("the Next root: the default localePrefix is asserted, not printed (review N17)", () => {
  assert.equal(nextRootProblem("prod", { status: 0, stdout: '"as-needed"\n' }), undefined);
  assert.match(
    nextRootProblem("prod", { status: 0, stdout: '"always"\n' }),
    /expected "as-needed"/,
  );
  assert.match(nextRootProblem("dev", { status: 1, stdout: "", stderr: "boom" }), /cannot import/);
});
