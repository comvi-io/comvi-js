// Runs the gate on a package written here, so each direction of a difference is seen failing.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { TYPED_PACKAGES } from "../tooling/typed-packages.mjs";
import {
  BARREL_CLASHES,
  CORE_USER_TYPES,
  barrelDiagnostics,
  checkPackages,
  rootTypeGaps,
} from "./check-export-names.mjs";

function fixture(js, dts, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-export-names-"));
  fs.mkdirSync(path.join(dir, "dist"));
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@fixture/pkg",
      exports: {
        ".": {
          types: "./dist/index.d.ts",
          development: "./dist/index.dev.js",
          default: "./dist/index.js",
        },
        "./runtime/*": "./dist/*.js",
      },
    }),
  );
  fs.writeFileSync(path.join(dir, "dist", "index.js"), js);
  fs.writeFileSync(path.join(dir, "dist", "index.dev.js"), extra.dev ?? js);
  fs.writeFileSync(path.join(dir, "dist", "index.d.ts"), dts);
  return dir;
}

const JS = "const a = 1;\nexport { a };\n";
const DTS = "export declare const a: number;\nexport type B = string;\nexport interface C {}\n";

test("equal names pass, and type-only exports do not count", async () => {
  const { failures, checked } = await checkPackages([fixture(JS, DTS)]);
  assert.deepEqual(failures, []);
  assert.equal(checked, 2);
});

test("a runtime export the declarations do not name fails, on the condition that has it", async () => {
  const dev = `${JS}export const leak = 2;\n`;
  const { failures } = await checkPackages([fixture(JS, DTS, { dev })]);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /\[development\].*in the dist, not in the \.d\.ts: leak/);
});

test("a development-only tombstone passes under `development` only", async () => {
  const tomb = `${JS}export const moved = () => { throw new Error("moved"); };\n`;
  const allowed = { "@fixture/pkg": { ".": ["moved"] } };
  const dev = await checkPackages([fixture(JS, DTS, { dev: tomb })], allowed);
  assert.deepEqual(dev.failures, []);
  const prod = await checkPackages([fixture(tomb, DTS, { dev: tomb })], allowed);
  assert.equal(prod.failures.length, 1);
  assert.match(prod.failures[0], /\[default\].*in the dist, not in the \.d\.ts: moved/);
});

test("a declared value the dist lacks fails", async () => {
  const { failures } = await checkPackages([
    fixture(JS, `${DTS}export declare function gone(): void;\n`),
  ]);
  assert.equal(failures.length, 2);
  assert.match(failures[0], /in the \.d\.ts, not in the dist: gone/);
});

test("`export *` from another package fails: it hides names", async () => {
  const { failures } = await checkPackages([fixture(`${JS}export * from "other";\n`, DTS)]);
  assert.ok(failures.some((f) => /`export \*` from other/.test(f)));
});

test("no dist is reported as skipped, not as checked", async () => {
  const dir = fixture(JS, DTS);
  fs.rmSync(path.join(dir, "dist", "index.dev.js"));
  const { skipped, checked } = await checkPackages([dir]);
  assert.deepEqual(skipped, ["@fixture/pkg ."]);
  assert.equal(checked, 0);
});

test("a type-only re-export of a class is no value: a runtime export of that name fails", async () => {
  const dts = "declare class Foo {}\nexport type { Foo };\nexport declare const a: number;\n";
  const ok = await checkPackages([fixture(JS, dts)]);
  assert.deepEqual(ok.failures, []);
  const { failures } = await checkPackages([fixture(`${JS}export const Foo = 2;\n`, dts)]);
  assert.match(failures[0], /in the dist, not in the \.d\.ts: Foo/);
});

test("a CommonJS `require` target is read by its export names, not as one default", async () => {
  const withPlugin = (cjs) => {
    const dir = fixture("export const a = 1;\n", "export declare const a: number;\n");
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    manifest.exports["./plugin"] = {
      types: "./dist/plugin.d.ts",
      import: "./dist/plugin.js",
      require: "./dist/plugin.cjs",
    };
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, "dist", "plugin.js"), "export function p() {}\n");
    fs.writeFileSync(path.join(dir, "dist", "plugin.d.ts"), "export declare function p(): void;\n");
    fs.writeFileSync(path.join(dir, "dist", "plugin.cjs"), cjs);
    return dir;
  };
  assert.deepEqual(
    (await checkPackages([withPlugin("exports.p = function p() {};\n")])).failures,
    [],
  );
  const wrong = await checkPackages([withPlugin("exports.q = function q() {};\n")]);
  assert.deepEqual(
    wrong.failures.map((f) => f.split(": ").slice(1).join(": ")),
    ["in the dist, not in the .d.ts: q", "in the .d.ts, not in the dist: p"],
  );
});

/** A root with `node_modules/<name>` packages, each one `index.d.ts`. */
function barrelRoot(pkgs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-barrel-"));
  for (const [name, dts] of Object.entries(pkgs)) {
    const dir = path.join(root, "node_modules", ...name.split("/"));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name, types: "./index.d.ts", exports: { ".": { types: "./index.d.ts" } } }),
    );
    fs.writeFileSync(path.join(dir, "index.d.ts"), dts);
  }
  return root;
}

const CORE = "export declare const createI18n: () => 1;\nexport type UntypedParams = { a: 1 };\n";

test("barrel: a name core and a binding both declare is reported as TS2308", () => {
  const root = barrelRoot({
    "@comvi/core": CORE,
    "@comvi/react": "export type UntypedParams = { b: 2 };\n",
  });
  const out = barrelDiagnostics(["@comvi/react"], root);
  assert.equal(out.length, 1);
  assert.match(out[0], /^barrel core \+ @comvi\/react: TS2308 .*UntypedParams/);
});

test("barrel: the allowed Vue createI18n clash passes; without the allowance it is TS2308", () => {
  const root = barrelRoot({
    "@comvi/core": CORE,
    "@comvi/vue": "export declare const createI18n: () => 2;\n",
  });
  assert.deepEqual(barrelDiagnostics(["@comvi/vue"], root), []);
  const allowed = BARREL_CLASHES["@comvi/vue"];
  delete BARREL_CLASHES["@comvi/vue"];
  try {
    const out = barrelDiagnostics(["@comvi/vue"], root);
    assert.equal(out.length, 1);
    assert.match(out[0], /TS2308 .*createI18n/);
  } finally {
    BARREL_CLASHES["@comvi/vue"] = allowed;
  }
});

/** A root with a `react-server` build beside the default one, one `.d.ts` for both. */
function twoBuilds({ server, client, dts, defaultFirst = false }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-export-names-"));
  fs.mkdirSync(path.join(dir, "dist"));
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@fixture/pkg",
      exports: {
        ".": defaultFirst
          ? {
              types: "./dist/root.d.ts",
              default: "./dist/index.js",
              "react-server": "./dist/index.server.js",
            }
          : {
              types: "./dist/root.d.ts",
              "react-server": "./dist/index.server.js",
              default: "./dist/index.js",
            },
      },
    }),
  );
  fs.writeFileSync(path.join(dir, "dist", "index.server.js"), server);
  fs.writeFileSync(path.join(dir, "dist", "index.js"), client);
  fs.writeFileSync(path.join(dir, "dist", "root.d.ts"), dts);
  return dir;
}

test("a root with a react-server build: each build's names are declared, and every declared value is in one", async () => {
  const dts =
    "export declare const both: number;\nexport declare const onServer: number;\nexport declare const useHook: () => void;\n";
  const ok = await checkPackages([
    twoBuilds({
      server: "export const both = 1, onServer = 2;\n",
      client: "export const both = 1;\nexport const useHook = () => {};\n",
      dts,
    }),
  ]);
  assert.deepEqual(ok.failures, []);
  const leak = await checkPackages([
    twoBuilds({
      server: "export const both = 1, onServer = 2, leak = 3;\n",
      client: "export const both = 1;\nexport const useHook = () => {};\n",
      dts,
    }),
  ]);
  assert.deepEqual(leak.failures.length, 1);
  assert.match(leak.failures[0], /\[react-server\].*in the dist, not in the \.d\.ts: leak/);
  const gone = await checkPackages([
    twoBuilds({
      server: "export const both = 1;\n",
      client: "export const both = 1;\nexport const useHook = () => {};\n",
      dts,
    }),
  ]);
  assert.deepEqual(gone.failures.length, 1);
  assert.match(gone.failures[0], /in the \.d\.ts, not in any build: onServer/);
});

test("conditions resolve in the map's order: a react-server build after `default` is unreachable", async () => {
  // Node and every bundler take the first matching key, so `react-server` below `default`
  // never resolves: the server names are in no build an app can reach.
  const dts = "export declare const both: number;\nexport declare const onServer: number;\n";
  const { failures } = await checkPackages([
    twoBuilds({
      server: "export const both = 1, onServer = 2;\n",
      client: "export const both = 1;\n",
      dts,
      defaultFirst: true,
    }),
  ]);
  assert.equal(failures.length, 2);
  // The server file is in the map but shadowed by `default`, and its names are in no build.
  assert.match(failures[0], /\.\/dist\/index\.server\.js .*no combination of conditions reaches/);
  assert.match(failures[1], /in the \.d\.ts, not in the dist: onServer/);
});

test("a target of the exports map that no combination of conditions reaches fails (lot 0e)", async () => {
  // `react-server.default` before `react-server.development`: the development RSC build is in
  // the map, built, and never resolved — RSC development silently runs the production build.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-export-names-"));
  fs.mkdirSync(path.join(dir, "dist"));
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@fixture/pkg",
      exports: {
        ".": {
          types: "./dist/root.d.ts",
          "react-server": {
            default: "./dist/index.server.js",
            development: "./dist/index.server.dev.js",
          },
          development: "./dist/index.dev.js",
          default: "./dist/index.js",
        },
      },
    }),
  );
  for (const f of ["index.server.js", "index.server.dev.js", "index.dev.js", "index.js"])
    fs.writeFileSync(path.join(dir, "dist", f), "export const both = 1;\n");
  fs.writeFileSync(path.join(dir, "dist", "root.d.ts"), "export declare const both: number;\n");
  const { failures } = await checkPackages([dir]);
  assert.equal(failures.length, 1, failures.join("\n"));
  assert.match(
    failures[0],
    /\.\/dist\/index\.server\.dev\.js .*no combination of conditions reaches/,
  );
});

test("a package on @comvi/core exports the core's user-facing types from its root; one without the dependency is not asked", () => {
  const full = CORE_USER_TYPES.map((n) => `export type ${n} = unknown;`).join("\n");
  const withCore = (dts) => {
    const dir = fixture(JS, dts);
    const file = path.join(dir, "package.json");
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(
      file,
      JSON.stringify({ ...manifest, dependencies: { "@comvi/core": "workspace:*" } }),
    );
    return dir;
  };
  assert.deepEqual(rootTypeGaps([withCore(`${DTS}${full}\n`)]), []);
  assert.deepEqual(rootTypeGaps([withCore(DTS)]), [
    `@fixture/pkg root does not export the core's ${CORE_USER_TYPES.join(", ")}`,
  ]);
  assert.deepEqual(rootTypeGaps([fixture(JS, DTS)]), []);
});

test("every framework package of this repo exports the core's user-facing types from its root (built dist)", (t) => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const dirs = TYPED_PACKAGES.map((d) => path.join(root, "packages", d));
  if (!dirs.every((d) => fs.existsSync(path.join(d, "dist")))) return t.skip("no dist");
  assert.deepEqual(rootTypeGaps(dirs), []);
});
