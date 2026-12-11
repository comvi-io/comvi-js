import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleProblems, sideEffectsProblem } from "./checks.mjs";

const DEV = "is defined both as a flat key and through nesting";
const base = { bundler: "vite", label: "vite × production × core", devMarker: DEV };

test("a clean production bundle has no problem", () => {
  assert.deepEqual(
    bundleProblems({ ...base, mode: "production", testCase: {}, content: "x", moduleIds: [] }),
    [],
  );
});

test("the development build of core in production is a problem; its absence in development is one", () => {
  assert.equal(
    bundleProblems({ ...base, mode: "production", testCase: {}, content: DEV, moduleIds: [] })
      .length,
    1,
  );
  assert.equal(
    bundleProblems({ ...base, mode: "development", testCase: {}, content: "x", moduleIds: [] })
      .length,
    1,
  );
  // A case without core asserts its condition on module IDs instead.
  assert.deepEqual(
    bundleProblems({
      ...base,
      mode: "development",
      testCase: { noCore: true },
      content: "x",
      moduleIds: [],
    }),
    [],
  );
});

test("devOnlyText: shipped in production, or missing in development, is a problem", () => {
  const testCase = { devOnlyText: ["[@comvi/react] warn"] };
  assert.equal(
    bundleProblems({
      ...base,
      mode: "production",
      testCase,
      content: "[@comvi/react] warn",
      moduleIds: [],
    }).length,
    1,
  );
  assert.equal(
    bundleProblems({ ...base, mode: "development", testCase, content: DEV, moduleIds: [] }).length,
    1,
  );
});

test("absentModules found, or presentModules missing, per bundler:mode", () => {
  const testCase = {
    absentModules: { default: ["next/headers"], "vite:development": [] },
    presentModules: ["@comvi/react/dist/chunks/binding"],
  };
  const problems = bundleProblems({
    ...base,
    mode: "production",
    testCase,
    content: "x",
    moduleIds: ["node_modules/next/headers.js"],
  });
  assert.deepEqual(
    problems.map((p) => p.split(":")[1].trim().split(" ").slice(0, 3).join(" ")),
    ["modules expected absent,", "modules expected present,"],
  );
  assert.deepEqual(
    bundleProblems({
      ...base,
      mode: "development",
      testCase,
      content: DEV,
      moduleIds: ["x/@comvi/react/dist/chunks/binding-1.js", "node_modules/next/headers.js"],
    }),
    [],
  );
});

test("the packed core must be side-effect free", () => {
  assert.equal(sideEffectsProblem(false), undefined);
  assert.match(sideEffectsProblem(["./dist/chunks/tags.js"]), /sideEffects/);
  assert.match(sideEffectsProblem(undefined), /sideEffects/);
});
