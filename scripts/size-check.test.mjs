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

test("a `files` entry must be a client reference of the package's production server root (lot 0e)", async () => {
  const { clientReferences } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  fs.mkdirSync(path.join(dir, "dist/client"), { recursive: true });
  fs.mkdirSync(path.join(dir, "dist/server"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@comvi/x",
      files: ["dist"],
      exports: {
        ".": {
          "react-server": {
            development: "./dist/index.server.dev.js",
            default: "./dist/index.server.js",
          },
          default: "./dist/index.js",
        },
        // A second server root: its client references count too.
        "./nav": { "react-server": "./dist/nav.server.js", default: "./dist/nav.js" },
        // An entry without a server build: not walked.
        "./plain": "./dist/plain.js",
      },
    }),
  );
  const w = (f, t) => fs.writeFileSync(path.join(dir, "dist", f), t);
  w("nav.server.js", 'export { R } from "./client/routed.js";\n');
  w("client/routed.js", '"use client";\nexport const R = 1;\n');
  w("plain.js", 'export { X } from "./client/plain.js";\n');
  w("client/plain.js", '"use client";\nexport const X = 1;\n');
  w("index.js", "export {};\n");
  w("index.server.dev.js", 'export { P } from "./server/old.js";\n');
  // The production server root renders the NEW boundary; an emitted module the root no longer
  // reaches (and the development build) still imports the old one.
  w("index.server.js", 'export { P } from "./server/provider.js";\n');
  w("server/provider.js", 'import { B } from "../client/boundary.js";\nexport const P = B;\n');
  w("server/old.js", 'import { B } from "../client/old.js";\nexport const P = B;\n');
  w(
    "client/boundary.js",
    '"use client";\nimport { c } from "./context.js";\nexport const B = c;\n',
  );
  w("client/old.js", '"use client";\nexport const B = 1;\n');
  w("client/context.js", '"use client";\nexport const c = 1;\n');
  const roots = { "@comvi/x": dir };
  assert.deepEqual(clientReferences("@comvi/x", roots), [
    path.join(dir, "dist/client/boundary.js"),
    path.join(dir, "dist/client/routed.js"),
  ]);
  const rejected = (file) =>
    runSizeCheck({
      budgets: { fixtures: [{ ...row({ name: "by-hand" }), entry: [file], files: [file] }] },
      fixturesDir: dir,
      packageRoots: roots,
    });
  // A boundary only a stale module imports, and a client module the boundary imports itself.
  await assert.rejects(
    rejected("@comvi/x/dist/client/old.js"),
    /no client reference of the production server root/,
  );
  await assert.rejects(
    rejected("@comvi/x/dist/client/context.js"),
    /no client reference of the production server root/,
  );
  // A server module the root imports is no client reference: it has no "use client".
  await assert.rejects(
    rejected("@comvi/x/dist/server/provider.js"),
    /no client reference of the production server root/,
  );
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
  await assert.rejects(results, /registered by no module/);
  fs.rmSync(dir, { recursive: true });
});

test("zero bytes (routing 5.12): `absentText` fails a row whose bundle has the text, `presentText` one that lacks it", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  const pkg = path.join(dir, "node_modules/@comvi/x");
  fs.mkdirSync(path.join(pkg, "dist"), { recursive: true });
  fs.writeFileSync(
    path.join(pkg, "package.json"),
    JSON.stringify({ name: "@comvi/x", files: ["dist"], exports: { ".": "./dist/index.js" } }),
  );
  fs.writeFileSync(
    path.join(pkg, "dist/index.js"),
    'export const plugin = { name: "domains" };\nexport const other = 1;\n',
  );
  fs.writeFileSync(path.join(dir, "uses.js"), 'export { plugin } from "@comvi/x";\n');
  fs.writeFileSync(path.join(dir, "without.js"), 'export { other } from "@comvi/x";\n');
  const fixture = (name, file, over) => ({
    name,
    entry: ["@comvi/x"],
    fixture: file,
    gzipBudgetBytes: 1000,
    ...over,
  });
  const results = await runSizeCheck({
    budgets: {
      fixtures: [
        fixture("leaks", "uses.js", { absentText: ['name:"domains"'] }),
        fixture("clean", "without.js", { absentText: ['name:"domains"'] }),
        fixture("control", "uses.js", { presentText: ['name:"domains"'] }),
        fixture("blind", "without.js", { presentText: ['name:"domains"'] }),
      ],
    },
    fixturesDir: dir,
    packageRoots: { "@comvi/x": pkg },
  });
  const by = Object.fromEntries(results.map((r) => [r.name, r]));
  assert.equal(by.leaks.status, "fail");
  assert.match(by.leaks.reason, /the bundle has `name:"domains"`, which this row must not ship/);
  assert.equal(by.clean.status, "pass", JSON.stringify(by.clean));
  assert.equal(by.control.status, "pass", JSON.stringify(by.control));
  assert.equal(by.blind.status, "fail");
  assert.match(by.blind.reason, /the bundle lacks `name:"domains"`/);
  fs.rmSync(dir, { recursive: true });
});

test("a browser row folds esm-env and Solid's isServer as a production bundler does: the dev and server branches are not measured", async () => {
  // esbuild inlines an imported constant but keeps the branch it guards; Rollup and Rolldown
  // drop it. A dev-only message behind `DEV && !BROWSER` and a server-only branch behind
  // `isServer` (solid-js/web, left external) must not reach a browser row's bundle.
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "size-check-"));
  const pkg = path.join(dir, "node_modules/@comvi/x");
  fs.mkdirSync(path.join(pkg, "dist"), { recursive: true });
  fs.writeFileSync(
    path.join(pkg, "package.json"),
    JSON.stringify({ name: "@comvi/x", files: ["dist"], exports: { ".": "./dist/index.js" } }),
  );
  fs.writeFileSync(
    path.join(pkg, "dist/index.js"),
    [
      'import { BROWSER, DEV as D } from "esm-env";',
      'import { Dynamic, isServer } from "solid-js/web";',
      "export const set = (i) => {",
      '  if (D && !BROWSER) throw Error("dev-only message: set once per request");',
      '  if (isServer) i.wait = () => "server-only branch";',
      "  return [i, Dynamic];",
      "};",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(path.join(dir, "entry.js"), 'export { set } from "@comvi/x";\n');
  // The real esm-env, so an unfolded import resolves (to `false` for DEV) as it did before.
  const esmEnv = fs.realpathSync(
    new URL("../packages/svelte/node_modules/esm-env", import.meta.url),
  );
  fs.cpSync(esmEnv, path.join(dir, "node_modules/esm-env"), { recursive: true });
  const fixture = (name, over) => ({
    name,
    entry: ["@comvi/x"],
    fixture: "entry.js",
    gzipBudgetBytes: 1000,
    external: ["solid-js", "solid-js/*"],
    ...over,
  });
  const results = await runSizeCheck({
    budgets: {
      fixtures: [
        fixture("browser", { absentText: ["dev-only message", "server-only branch"] }),
        // The control: a row without the browser condition keeps both branches, so the
        // assertion above is seen to read what the fold removes.
        fixture("node", {
          conditions: ["production", "import", "module", "node"],
          presentText: ["server-only branch"],
        }),
        fixture("dev", {
          conditions: ["development", "import", "module", "node"],
          presentText: ["dev-only message"],
        }),
      ],
    },
    fixturesDir: dir,
    packageRoots: { "@comvi/x": pkg },
  });
  for (const r of results) assert.equal(r.status, "pass", JSON.stringify(r));
  fs.rmSync(dir, { recursive: true });
});

test("the Svelte and Solid browser rows gate the dev and server text the fold removes", async () => {
  const { readFileSync } = await import("node:fs");
  const budgets = JSON.parse(readFileSync(new URL("./size-budgets.json", import.meta.url), "utf8"));
  const absent = (name) => budgets.fixtures.find((r) => r.name === name)?.absentText ?? [];
  for (const name of [
    "svelte-icu-cdn",
    "fw-svelte-default",
    "fw-svelte-full-composite",
    "fw-svelte-format",
  ])
    assert.ok(absent(name).includes("second server render"), name);
  for (const name of ["solid-icu-cdn", "fw-solid-default", "fw-solid-full-composite"])
    assert.ok(absent(name).includes("deferStream"), name);
});

test("a row whose note records ceiling = budget declares that ceiling", async () => {
  const { readFileSync } = await import("node:fs");
  const budgets = JSON.parse(readFileSync(new URL("./size-budgets.json", import.meta.url), "utf8"));
  const missing = budgets.fixtures
    .filter((r) => /ceiling = budget|budget = (?:the )?ceiling/.test(r.note ?? ""))
    .filter((r) => r.ceilingBytes !== r.gzipBudgetBytes)
    .map((r) => `${r.name}: budget ${r.gzipBudgetBytes}, ceiling ${r.ceilingBytes}`);
  assert.deepEqual(missing, []);
});

test("readmeSizeFindings: a README's kB figures are its rows' current figures", async () => {
  const { readmeSizeFindings } = await import("./size-check.mjs");
  const results = [
    { name: "a", gzipBytes: 5398 },
    { name: "b", gzipBytes: 6123 },
  ];
  const rows = { "R.md": ["a", "b"], "P.md": ["a"] };
  const files = {
    "R.md": "badge min%2Bgzip-5.4%20kB and text 5.4 kB, React 6.1 kB",
    "P.md": "5.4 kB min+gzip",
  };
  assert.deepEqual(
    readmeSizeFindings(results, (f) => files[f], rows),
    [],
  );
  // A row grew: the old figure is reported, and so is the new one the file does not print.
  const grown = [{ name: "a", gzipBytes: 5500 }, results[1]];
  assert.deepEqual(
    readmeSizeFindings(grown, (f) => files[f], rows),
    [
      { file: "R.md", figure: "5.4 kB", expected: ["5.5 kB", "6.1 kB"] },
      { file: "R.md", figure: "5.4 kB", expected: ["5.5 kB", "6.1 kB"] },
      { file: "R.md", figure: null, expected: ["5.5 kB"] },
      { file: "P.md", figure: "5.4 kB", expected: ["5.5 kB"] },
      { file: "P.md", figure: null, expected: ["5.5 kB"] },
    ],
  );
  // A figure of a row the file does not name is refused, and a missing row is an error.
  assert.equal(readmeSizeFindings(results, () => "6.5 kB and 5.4 kB", { "P.md": ["a"] }).length, 1);
  // The old unit (KB of 1024 bytes) and a second decimal are refused, though the bytes match.
  assert.deepEqual(
    readmeSizeFindings(results, () => "5.4 kB, 5.27 KB, 5.40 kB", { "P.md": ["a"] }).map(
      (f) => f.figure,
    ),
    ["5.27 KB", "5.40 kB"],
  );
  assert.throws(
    () => readmeSizeFindings(results, () => "", { "P.md": ["nope"] }),
    /no measured row/,
  );
});

test("README_SIZE_ROWS: the READMEs that print a size are the ones the gate checks", async () => {
  const { README_SIZE_ROWS } = await import("./size-check.mjs");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
  const printing = [
    "README.md",
    ...fs.readdirSync(path.join(root, "packages")).map((p) => `packages/${p}/README.md`),
  ]
    .filter((f) => fs.existsSync(path.join(root, f)))
    .filter((f) =>
      /\d+\.\d+(?:%20| )(?:kB|KB)\b/.test(fs.readFileSync(path.join(root, f), "utf8")),
    );
  assert.deepEqual(printing.sort(), Object.keys(README_SIZE_ROWS).sort());
});
