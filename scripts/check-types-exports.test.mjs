import { test } from "node:test";
import assert from "node:assert/strict";
import { collectTypesEntries, declarationIsEmpty, probeNode16 } from "./check-types-exports.mjs";

const enc = (text) => new TextEncoder().encode(text);

test("an `export {}` stub or a comment-only declaration is empty; a reference-only one is not", () => {
  assert.equal(declarationIsEmpty("export {};\n"), true);
  assert.equal(declarationIsEmpty("/* nothing */\n// still nothing\nexport {}"), true);
  assert.equal(declarationIsEmpty('/// <reference types="./x" />'), false);
  assert.equal(declarationIsEmpty("export declare const a: 1;"), false);
});

test("every branch of a nested conditional `types` is collected", () => {
  const entries = collectTypesEntries({
    exports: {
      ".": { types: { production: "./dist/p.d.ts", default: "./dist/index.d.ts" } },
      "./x": { types: "./dist/x.d.ts", default: "./dist/x.js" },
    },
  });
  assert.deepEqual(entries.sort(), ["./dist/index.d.ts", "./dist/p.d.ts", "./dist/x.d.ts"]);
});

test("node16: an extensionless relative specifier is unresolvable; a .js one maps to its .d.ts", () => {
  const files = {
    "/node_modules/@comvi/x/dist/index.d.ts": enc(
      'export * from "./a";\nexport { b } from "./b.js";\n',
    ),
    "/node_modules/@comvi/x/dist/a.d.ts": enc("export declare const a: 1;"),
    "/node_modules/@comvi/x/dist/b.d.ts": enc("export declare const b: 1;"),
  };
  assert.deepEqual(probeNode16(files, "@comvi/x", ["./dist/index.d.ts"]), [
    { file: "dist/index.d.ts", specifier: "./a", kind: "star" },
  ]);
});
