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
