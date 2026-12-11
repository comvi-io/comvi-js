import { test } from "node:test";
import assert from "node:assert/strict";
import { gatingDiagnostics } from "./diagnostics.mjs";

test("an error in the app's own files gates", () => {
  const out = "index.ts(3,1): error TS2345: Argument of type '\"missing\"' is not assignable.";
  assert.equal(gatingDiagnostics(out, 2), out);
});

test("an error inside a @comvi/* declaration gates (the reason skipLibCheck is off)", () => {
  const lines = [
    "node_modules/@comvi/react/dist/binding.d.ts(12,3): error TS2304: Cannot find name 'X'.",
    "../../../repo/packages/core/dist/types.d.ts(1,1): error TS1005: ';' expected.",
  ];
  assert.equal(gatingDiagnostics(lines.join("\n"), 2), lines.join("\n"));
});

test("a location-less error gates", () => {
  const out = "error TS5083: Cannot read file '/x/tsconfig.base.json'.";
  assert.equal(gatingDiagnostics(out, 1), out);
});

test("a failing tsc with nothing printed gates", () => {
  assert.match(gatingDiagnostics("", 1), /tsc exited 1 with no diagnostic/);
});

test("third-party declaration noise does not gate (Nuxt's and Vue's own .d.ts)", () => {
  const out = [
    "node_modules/.pnpm/nuxt@4.7.1/node_modules/nuxt/dist/app/index.d.ts(1,1): error TS2307: Cannot find module 'webpack'.",
    "node_modules/@vue/runtime-core/dist/runtime-core.d.ts(9,1): error TS2300: Duplicate identifier 'defineProps'.",
  ].join("\n");
  assert.equal(gatingDiagnostics(out, 2), "");
});

test("a clean run gates nothing", () => {
  assert.equal(gatingDiagnostics("", 0), "");
});

test("a compiler crash gates: an unrecognized line with a non-zero exit", () => {
  assert.match(gatingDiagnostics("Error: Debug Failure.", 1), /Debug Failure/);
  const trace = ["Error: Debug Failure. False expression.", "    at Object.assert (tsc.js:1:1)"];
  assert.notEqual(gatingDiagnostics(trace.join("\n"), 1), "");
});

test("a run killed by a signal or that never started gates (no exit status)", () => {
  assert.match(gatingDiagnostics("", null), /no exit status/);
  assert.match(gatingDiagnostics("partial", null), /no exit status/);
});

test("a third-party diagnostic's continuation lines stay with it (do not gate)", () => {
  const out = [
    "node_modules/@vue/runtime-core/dist/runtime-core.d.ts(9,1): error TS2322: Type 'A' is not assignable to type 'B'.",
    "  Types of property 'x' are incompatible.",
  ].join("\n");
  assert.equal(gatingDiagnostics(out, 2), "");
});

test("a first-party file outside the two names gates: only a third-party declaration is noise", () => {
  for (const out of [
    "src/helper.ts(1,1): error TS2304: Cannot find name X.",
    "types/env.d.ts(2,3): error TS2304: Cannot find name Y.",
    "node_modules/some-lib/index.ts(1,1): error TS2304: Cannot find name Z.",
  ])
    assert.equal(gatingDiagnostics(out, 2), out, out);
});

test("a checkout path with parentheses: a third-party diagnostic stays noise, a Comvi one gates", () => {
  const noise = [
    "../sdk (release)/node_modules/nuxt/dist/app/index.d.ts(1,1): error TS2307: Cannot find module 'webpack'.",
    "  Continued.",
  ].join("\n");
  assert.equal(gatingDiagnostics(noise, 2), "");
  const own = "../sdk (release)/node_modules/@comvi/nuxt/dist/module.d.ts(1,1): error TS2304: X.";
  assert.equal(gatingDiagnostics(own, 2), own);
  const app = "../sdk (release)/app/index.ts(1,1): error TS2304: Cannot find name X.";
  assert.equal(gatingDiagnostics(app, 2), app);
});
