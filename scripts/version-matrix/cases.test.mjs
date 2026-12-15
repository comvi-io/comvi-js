/**
 * The version matrix's case table against what it claims to prove: a floor case must pin the
 * lowest version its package's peer range allows, the lowest major of every range must have
 * one, and every case's edits must still apply to the example it copies.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { CASES, GROUPS, peerFloor, typesFile, variantEdits } from "./cases.mjs";
import { buildVerdict, caseManifest, parseArgs, selectCases, workDirFor } from "./run.mjs";
import { UPSTREAM_PINS } from "../examples-verify.mjs";

const REPO = path.resolve(import.meta.dirname, "../..");
const peers = (pkg) =>
  JSON.parse(
    fs.readFileSync(
      path.join(REPO, "packages", pkg.slice("@comvi/".length), "package.json"),
      "utf8",
    ),
  ).peerDependencies;

test("peerFloor reads the lowest version of one major of a range", () => {
  assert.equal(peerFloor("^5.0.0 || ^6.0.0", 6), "6.0.0");
  assert.equal(peerFloor("^15.5.29 || ^16.4.5", 15), "15.5.29");
  assert.equal(peerFloor("^3.12.3 || ^4.0.0", 5), null);
});

test("every floor case pins exactly the floor of its package's peer range", () => {
  const floors = CASES.filter((c) => c.floor);
  assert.ok(floors.length >= 4);
  for (const c of floors) {
    const pinned = c.pins[c.floor.peer];
    const major = Number(pinned.split(".")[0]);
    const range = peers(c.floor.pkg)[c.floor.peer];
    assert.equal(pinned, peerFloor(range, major), `${c.id}: ${c.floor.peer} ${pinned} vs ${range}`);
  }
});

test("every major of every range the matrix covers has an exact case on its floor", () => {
  // The group and the check each case must have: a `dev-ssr` case of another group checks no
  // generated declaration, so it cannot stand in for a `build-types` one. The Nuxt floors build
  // without `comvi.types` (`NUXT_FLOOR`).
  for (const [pkg, peer, group, floorCheck, latestCheck] of [
    ["@comvi/vite-plugin", "vite", "vite", "build-types", "build-types"],
    ["@comvi/next", "next", "next", "build-types", "build-types"],
    ["@comvi/nuxt", "nuxt", "nuxt", "build", "build-types"],
  ]) {
    const range = peers(pkg)[peer];
    const arms = range.split("||").map((arm) => arm.trim());
    assert.ok(arms.length >= 2, `${pkg}: ${range}`);
    for (const arm of arms) {
      const floor = /^\^(\d+\.\d+\.\d+)$/.exec(arm)?.[1];
      assert.ok(floor, `${pkg}: ${arm} is not a caret range`);
      assert.ok(
        CASES.some(
          (c) =>
            c.pins[peer] === floor &&
            c.floor?.pkg === pkg &&
            c.group === group &&
            c.check === floorCheck,
        ),
        `${pkg}: no ${group} ${floorCheck} case on ${peer} ${floor}, the floor of ${arm} in ${range}`,
      );
    }
    assert.ok(
      CASES.some((c) => c.pins[peer] === "latest" && c.group === group && c.check === latestCheck),
      `${pkg}: no ${group} ${latestCheck} case on the latest ${peer}`,
    );
  }
});

test("every case's edits apply to the example it copies, and its example exists", () => {
  for (const c of CASES) {
    const dir = path.join(REPO, "examples", c.example);
    assert.ok(fs.existsSync(path.join(dir, "package.json")), `${c.id}: no examples/${c.example}`);
    const edits = variantEdits(c.variant, (file) => fs.readFileSync(path.join(dir, file), "utf8"));
    for (const text of Object.values(edits)) assert.equal(typeof text, "string");
  }
});

test("the Nuxt 3 floor drops `comvi.types` (it needs Nuxt 3.21.11) and nothing else", () => {
  const floor = CASES.find((c) => c.id === "nuxt-3.12.3");
  const config = fs.readFileSync(path.join(REPO, "examples/nuxt/nuxt.config.ts"), "utf8");
  const edited = variantEdits(floor.variant, () => config)["nuxt.config.ts"];
  assert.doesNotMatch(edited, /types:/);
  assert.match(config, /types:/);
  assert.equal(edited.split("\n").length, config.split("\n").length - 3);
  assert.equal(typesFile(floor), ".nuxt/types/comvi.d.ts");
});

test("a case's manifest: its pins over the example's, dropped devDependencies gone, @comvi overridden", () => {
  const source = {
    scripts: { build: "nuxt build" },
    dependencies: { "@comvi/nuxt": "^0.7.1", nuxt: "^4.7.1" },
    devDependencies: { vite: "^8.4.0", "vue-router": "^5.5.3", typescript: "~6.0.2" },
  };
  const manifest = caseManifest(
    source,
    CASES.find((c) => c.id === "nuxt-3.12.3"),
    [{ name: "@comvi/nuxt", version: "0.8.0" }],
  );
  assert.deepEqual(manifest.dependencies, {
    "@comvi/nuxt": "^0.7.1",
    nuxt: "3.12.3",
    "@nuxt/schema": "3.12.3",
  });
  assert.deepEqual(manifest.devDependencies, { typescript: "~6.0.2" });
  assert.deepEqual(manifest.pnpm.overrides, {
    ...UPSTREAM_PINS,
    "@comvi/nuxt@^0.7.1": "0.8.0",
  });
});

test("--only and --case select by group and id, and refuse what does not exist", () => {
  assert.deepEqual(parseArgs([]).only, GROUPS);
  assert.deepEqual(
    selectCases(parseArgs(["--only", "vite"])).map((c) => c.group),
    CASES.filter((c) => c.group === "vite").map(() => "vite"),
  );
  assert.deepEqual(
    selectCases(parseArgs(["--case", "next-latest-ts-7"])).map((c) => c.id),
    ["next-latest-ts-7"],
  );
  assert.throws(() => parseArgs(["--only", "angular"]), /no group angular/);
  assert.throws(() => selectCases(parseArgs(["--case", "nope"])), /no case nope/);
});

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), "comvi-matrix-test-"));

test("a declaration left in the copied example cannot pass for one the build wrote", async () => {
  const c = CASES.find((x) => x.id === "vite-latest");
  const dir = scratch();
  const file = path.join(dir, typesFile(c));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'declare const x: "greeting.hello";\n');
  // A generator that writes nothing.
  const noop = await buildVerdict(c, dir, async () => 0);
  assert.deepEqual(noop, { status: "fail", message: `the build wrote no ${typesFile(c)}` });
  // One that writes the declaration.
  const writes = await buildVerdict(c, dir, async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '"greeting.hello": {};\n');
    return 0;
  });
  assert.deepEqual(writes, { status: "pass" });
  assert.deepEqual(await buildVerdict(c, dir, async () => 1), {
    status: "fail",
    message: "build failed",
  });
  fs.rmSync(dir, { recursive: true, force: true });
});

test("--dir is a parent: each run gets a directory of its own, and nothing in the parent is touched", () => {
  // By its real path (the system's temporary directory may be a link): the run's is one too.
  const parent = fs.realpathSync(scratch());
  const mine = path.join(parent, "vite-5.0.0");
  fs.mkdirSync(mine);
  fs.writeFileSync(path.join(mine, "keep.txt"), "mine");
  const first = workDirFor({ dir: parent });
  const second = workDirFor({ dir: parent });
  assert.notEqual(first, parent);
  assert.notEqual(first, second);
  assert.equal(path.dirname(first), parent);
  assert.deepEqual(fs.readdirSync(first), []);
  assert.equal(fs.readFileSync(path.join(mine, "keep.txt"), "utf8"), "mine");
  // A parent that does not exist yet is created.
  const fresh = workDirFor({ dir: path.join(parent, "a", "b") });
  assert.equal(path.dirname(fresh), path.join(parent, "a", "b"));
  fs.rmSync(parent, { recursive: true, force: true });
});

test("--dir inside the checkout or a copy source is refused before anything is created", () => {
  const refused = /is inside .*: Node would resolve the case's packages from there/;
  // `--dir .` in the checkout: the copied app would resolve the checkout's node_modules.
  assert.throws(() => workDirFor({ dir: REPO }), refused);
  // `--dir examples/vanilla`: the Vite case would copy into its own source.
  assert.throws(() => workDirFor({ dir: path.join(REPO, "examples/vanilla") }), refused);
  const missing = path.join(REPO, "examples/vanilla/not-yet");
  assert.throws(() => workDirFor({ dir: missing }), refused);
  assert.equal(fs.existsSync(missing), false);
  // Through a link: the real path counts.
  const parent = scratch();
  const link = path.join(parent, "repo");
  fs.symlinkSync(REPO, link, "dir");
  assert.throws(() => workDirFor({ dir: path.join(link, "tmp") }), refused);
  assert.equal(fs.existsSync(path.join(REPO, "tmp")), false);
  // A copy source outside the checkout counts as well.
  const source = path.join(parent, "source");
  fs.mkdirSync(source);
  assert.throws(() => workDirFor({ dir: path.join(source, "runs") }, [source]), refused);
  // Next to it, outside: fine.
  const ok = workDirFor({ dir: path.join(parent, "runs") }, [source]);
  assert.equal(path.dirname(ok), fs.realpathSync(path.join(parent, "runs")));
  fs.rmSync(parent, { recursive: true, force: true });
});
