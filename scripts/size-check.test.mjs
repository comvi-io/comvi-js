// size-check.mjs: the design-ceiling branch (reference-i18n R3-10), the increment cap (the
// R3-10 binding cap) and the informational remaining-bytes line. None needs a build: the
// ceiling check runs before bundling, the increment cap on measured results.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyIncrementCaps,
  renderDesignCeilings,
  renderResults,
  runSizeCheck,
} from "./size-check.mjs";

const row = (over) => ({
  name: "row",
  entry: ["@comvi/core"],
  fixture: "never-read.ts",
  gzipBudgetBytes: 100,
  ...over,
});

test("a row whose budget exceeds its design ceiling fails before it is measured", async () => {
  const results = await runSizeCheck({
    budgets: { fixtures: [row({ gzipBudgetBytes: 2001, ceilingBytes: 2000 })] },
    fixturesDir: "/nonexistent",
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].status, "fail");
  assert.match(results[0].reason, /gzipBudgetBytes 2001 exceeds the design ceiling 2000/);
  assert.match(
    renderResults(results),
    /^x row: gzipBudgetBytes 2001 exceeds the design ceiling 2000$/,
  );
});

test("the remaining-bytes line reads the measured row", () => {
  const line = renderDesignCeilings(
    [{ name: "core + ICU (R3-10)", bytes: 3250, measuredBy: "a", missing: "the instance" }],
    [{ name: "a", status: "pass", gzipBytes: 2383 }],
  );
  assert.equal(
    line,
    "i core + ICU (R3-10) <= 3250 B: a measures 2383 B, 867 B left for the instance",
  );
  assert.match(
    renderDesignCeilings([{ name: "x", bytes: 1, measuredBy: "gone", missing: "y" }], []),
    /gone not measured/,
  );
});

test("an increment cap fails a row that adds more than its cap over the base row", () => {
  const fixtures = [
    { name: "base" },
    { name: "react", increment: { over: "base", maxBytes: 500 } },
  ];
  const measured = (react) => [
    { name: "base", status: "pass", gzipBytes: 4661, minBytes: 1, budget: 9999 },
    { name: "react", status: "pass", gzipBytes: react, minBytes: 1, budget: 9999 },
  ];
  const ok = applyIncrementCaps(fixtures, measured(5161));
  assert.equal(ok[1].status, "pass");
  assert.match(renderResults(ok), /\+500 B over base <= cap \+500 B/);
  const over = applyIncrementCaps(fixtures, measured(5162));
  assert.equal(over[1].status, "fail");
  assert.match(renderResults(over), /^x react: .*\+501 B over base vs cap \+500 B$/m);
});

test("an increment cap over a row that was not measured fails", () => {
  const results = applyIncrementCaps(
    [{ name: "react", increment: { over: "gone", maxBytes: 500 } }],
    [{ name: "react", status: "pass", gzipBytes: 1, minBytes: 1, budget: 9 }],
  );
  assert.equal(results[0].status, "fail");
  assert.match(results[0].reason, /not measured/);
});

test("a row's own conditions resolve its entries (the react-server build of a root)", async () => {
  const { resolveFixtureSpecifier, DEFAULT_PACKAGE_ROOTS, PRODUCTION_CONDITIONS } =
    await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@comvi/x",
      files: ["dist"],
      exports: { ".": { "react-server": "./dist/server.js", default: "./dist/client.js" } },
    }),
  );
  const roots = { ...DEFAULT_PACKAGE_ROOTS, "@comvi/x": dir };
  assert.equal(resolveFixtureSpecifier("@comvi/x", roots), path.join(dir, "dist/client.js"));
  assert.equal(
    resolveFixtureSpecifier("@comvi/x", roots, ["react-server", ...PRODUCTION_CONDITIONS]),
    path.join(dir, "dist/server.js"),
  );
  fs.rmSync(dir, { recursive: true });
});

test("a row reaches a published file by path only when it lists it in `files`", async () => {
  const { publishedFile } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.mkdirSync(path.join(dir, "dist/client"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dist/client/b.js"), "export {}");
  fs.writeFileSync(path.join(dir, "secret.js"), "export {}");
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "@comvi/x", files: ["dist"], exports: { ".": "./dist/client/b.js" } }),
  );
  const roots = { "@comvi/x": dir };
  const listed = ["@comvi/x/dist/client/b.js", "@comvi/x/secret.js"];
  assert.equal(
    publishedFile("@comvi/x/dist/client/b.js", roots, listed),
    path.join(dir, "dist/client/b.js"),
  );
  assert.equal(publishedFile("@comvi/x/dist/client/b.js", roots, []), undefined);
  assert.throws(() => publishedFile("@comvi/x/secret.js", roots, listed), /outside the published/);
  fs.rmSync(dir, { recursive: true });
});

test("a listed path that leaves the allowlist after normalizing (dist/../src) is refused", async () => {
  const { publishedFile } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/secret.js"), "export {}");
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "@comvi/x", files: ["dist"], exports: { ".": "./dist/a.js" } }),
  );
  const listed = ["@comvi/x/dist/../src/secret.js"];
  assert.throws(
    () => publishedFile(listed[0], { "@comvi/x": dir }, listed),
    /outside the published/,
  );
  fs.rmSync(dir, { recursive: true });
});

test("a full measurement resolves a conditional transitive dependency with the row's conditions", async () => {
  // `@comvi/x`'s server build imports `guard`, which (like `server-only`) is empty under
  // `react-server` and throws by default. A react-server row must measure the empty half.
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  const pkg = path.join(dir, "node_modules/@comvi/x");
  const guard = path.join(dir, "node_modules/guard");
  fs.mkdirSync(path.join(pkg, "dist"), { recursive: true });
  fs.mkdirSync(guard, { recursive: true });
  fs.writeFileSync(
    path.join(pkg, "package.json"),
    JSON.stringify({
      name: "@comvi/x",
      files: ["dist"],
      exports: { ".": { "react-server": "./dist/server.js", default: "./dist/client.js" } },
    }),
  );
  fs.writeFileSync(path.join(pkg, "dist/server.js"), 'import "guard";\nexport const x = 1;\n');
  fs.writeFileSync(path.join(pkg, "dist/client.js"), "export const x = 2;\n");
  fs.writeFileSync(
    path.join(guard, "package.json"),
    JSON.stringify({
      name: "guard",
      exports: { ".": { "react-server": "./empty.js", default: "./index.js" } },
    }),
  );
  fs.writeFileSync(path.join(guard, "empty.js"), "");
  fs.writeFileSync(
    path.join(guard, "index.js"),
    `throw new Error("the default half ${"x".repeat(2000)}");\n`,
  );
  fs.writeFileSync(path.join(dir, "entry.js"), 'export { x } from "@comvi/x";\n');
  const results = await runSizeCheck({
    budgets: {
      fixtures: [
        {
          name: "server",
          entry: ["@comvi/x"],
          fixture: "entry.js",
          gzipBudgetBytes: 100,
          conditions: ["react-server", "production", "import", "module", "browser"],
        },
      ],
    },
    fixturesDir: dir,
    packageRoots: { "@comvi/x": pkg },
  });
  assert.equal(results[0].status, "pass", JSON.stringify(results[0]));
  assert.ok(results[0].minBytes < 100, `measured ${results[0].minBytes} B: the throwing half`);
  fs.rmSync(dir, { recursive: true });
});

test("a `files` entry must be imported by a server module of its package (a client reference)", async () => {
  const { serverImporters } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.mkdirSync(path.join(dir, "dist/client"), { recursive: true });
  fs.mkdirSync(path.join(dir, "dist/server"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "@comvi/x", files: ["dist"], exports: { ".": "./dist/a.js" } }),
  );
  fs.writeFileSync(path.join(dir, "dist/client/boundary.js"), '"use client";\nexport {};\n');
  fs.writeFileSync(path.join(dir, "dist/client/context.js"), '"use client";\nexport {};\n');
  fs.writeFileSync(
    path.join(dir, "dist/client/options.js"),
    '"use client";\nimport { c } from "./context.js";\nexport {};\n',
  );
  fs.writeFileSync(
    path.join(dir, "dist/server/provider.js"),
    'import { B } from "../client/boundary.js";\nexport {};\n',
  );
  const roots = { "@comvi/x": dir };
  assert.deepEqual(serverImporters("@comvi/x/dist/client/boundary.js", roots), [
    path.join(dir, "dist/server/provider.js"),
  ]);
  // Imported only by a client module: not a client reference.
  assert.deepEqual(serverImporters("@comvi/x/dist/client/context.js", roots), []);
  const results = runSizeCheck({
    budgets: {
      fixtures: [
        {
          ...row({ name: "by-hand" }),
          entry: ["@comvi/x/dist/client/context.js"],
          files: ["@comvi/x/dist/client/context.js"],
        },
      ],
    },
    fixturesDir: dir,
    packageRoots: roots,
  });
  await assert.rejects(results, /imported by no server module/);
  fs.rmSync(dir, { recursive: true });
});

test("a `files` entry may be a runtime file its package's module registers by a relative path (Nuxt)", async () => {
  const { moduleRegistered } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.mkdirSync(path.join(dir, "dist/runtime/utils"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@comvi/x",
      files: ["dist"],
      exports: { ".": { import: "./dist/module.mjs" } },
    }),
  );
  fs.writeFileSync(
    path.join(dir, "dist/module.mjs"),
    'addPlugin({ src: resolve("./runtime/plugin") });\nexport default {};\n',
  );
  fs.writeFileSync(path.join(dir, "dist/runtime/plugin.js"), "export default 1;\n");
  fs.writeFileSync(path.join(dir, "dist/runtime/utils/x.js"), "export {};\n");
  const roots = { "@comvi/x": dir };
  assert.equal(moduleRegistered("@comvi/x/dist/runtime/plugin.js", roots), true);
  // An internal file the module does not register is no entry of any app.
  assert.equal(moduleRegistered("@comvi/x/dist/runtime/utils/x.js", roots), false);
  const results = runSizeCheck({
    budgets: {
      fixtures: [
        {
          ...row({ name: "internal" }),
          entry: ["@comvi/x/dist/runtime/utils/x.js"],
          files: ["@comvi/x/dist/runtime/utils/x.js"],
        },
      ],
    },
    fixturesDir: dir,
    packageRoots: roots,
  });
  await assert.rejects(
    results,
    /imported by no server module of its package and registered by no module/,
  );
  fs.rmSync(dir, { recursive: true });
});
