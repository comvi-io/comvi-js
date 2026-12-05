import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { checkPages, findPhrases, parseArgs, publicPages } from "./check.mjs";

const CHECK = path.join(path.dirname(fileURLToPath(import.meta.url)), "check.mjs");

/** A tracked miniature of the repo: `files` is `{ path: content }`. */
function fixtureRepo(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "public-wording-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  execFileSync("git", ["-C", root, "init", "-q"]);
  execFileSync("git", ["-C", root, "add", "-A"]);
  return root;
}

const CLEAN = "# page\n\n`@comvi/core/internal` is internal: an app never imports it.\n";

test("findPhrases: each phrase, in any case, with its line", () => {
  const text = [
    "# Page",
    "It is outside the Compatibility Promise.",
    "The header is kept compatible.",
    "A union may gain a member in a minor release.",
  ].join("\n");
  assert.deepEqual(findPhrases(text), [
    { line: 2, phrase: "compatibility promise" },
    { line: 3, phrase: "kept compatible" },
    { line: 4, phrase: "a minor release" },
  ]);
});

test("findPhrases: a phrase wrapped over a line break is found, on the line it starts", () => {
  assert.deepEqual(findPhrases("intro\nIt is outside the compatibility\npromise too.\n"), [
    { line: 2, phrase: "compatibility promise" },
  ]);
});

test("findPhrases: Markdown emphasis inside or around a phrase does not hide it", () => {
  const text = [
    "The header is kept **compatible**.",
    "It is outside the *compatibility* _promise_.",
    "A member may come in __a minor__\n~~release~~.",
    "**Kept compatible**, always.",
  ].join("\n");
  assert.deepEqual(findPhrases(text), [
    { line: 1, phrase: "kept compatible" },
    { line: 2, phrase: "compatibility promise" },
    { line: 3, phrase: "a minor release" },
    { line: 5, phrase: "kept compatible" },
  ]);
});

test("findPhrases: present-tense statements pass", () => {
  assert.deepEqual(
    findPhrases(CLEAN + "Compatible with Vite 5 to 8. A promise that rejects.\n"),
    [],
  );
});

test("publicPages: READMEs, MIGRATION.md, changesets and the newest release notes only", (t) => {
  const root = fixtureRepo(t, {
    "README.md": CLEAN,
    "MIGRATION.md": CLEAN,
    "CONTRIBUTING.md": CLEAN,
    "packages/core/README.md": CLEAN,
    "packages/core/src/index.ts": "export {};\n",
    ".changeset/one.md": CLEAN,
    ".github/release-notes/0.6.0.md": CLEAN,
    ".github/release-notes/0.10.0.md": CLEAN,
    ".github/release-notes/0.8.0.md": CLEAN,
  });
  fs.mkdirSync(path.join(root, "scratch"));
  fs.writeFileSync(path.join(root, "scratch/README.md"), CLEAN);
  assert.deepEqual(publicPages(root), [
    ".changeset/one.md",
    ".github/release-notes/0.10.0.md",
    "MIGRATION.md",
    "README.md",
    "packages/core/README.md",
  ]);
});

for (const page of [
  "README.md",
  "packages/next/README.md",
  "MIGRATION.md",
  ".changeset/core-internal.md",
  ".github/release-notes/0.8.0.md",
]) {
  test(`a planted sentence in ${page} fails the check, with file and line`, (t) => {
    const root = fixtureRepo(t, {
      "README.md": CLEAN,
      [page]: CLEAN + "\nThe subpath is outside the compatibility promise.\n",
    });
    assert.deepEqual(checkPages(root).findings, [
      { file: page, line: 5, phrase: "compatibility promise" },
    ]);
    const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(
      run.stdout,
      new RegExp(`${page.replace(/\./g, "\\.")}:5 {2}"compatibility promise"`),
    );
  });
}

test("older release notes are published history: not read", (t) => {
  const root = fixtureRepo(t, {
    ".github/release-notes/0.6.0.md": "- **This is a minor release, 0.6.0, not a patch.**\n",
    ".github/release-notes/0.8.0.md": CLEAN,
  });
  assert.deepEqual(checkPages(root).findings, []);
});

test("a clean tree → exit 0 and the page count", (t) => {
  const root = fixtureRepo(t, { "README.md": CLEAN, ".changeset/one.md": CLEAN });
  const run = spawnSync(process.execPath, [CHECK, "--root", root], { encoding: "utf8" });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /public-wording: OK — 2 page\(s\)\./);
});

test("parseArgs: an unknown flag and a bare --root are refused; the CLI exits 2", () => {
  assert.throws(() => parseArgs(["--fix"]), /unknown argument "--fix"/);
  assert.throws(() => parseArgs(["--root"]), /--root needs a directory/);
  assert.equal(spawnSync(process.execPath, [CHECK, "--fix"], { encoding: "utf8" }).status, 2);
});

test("this repository's own pages pass", () => {
  const run = spawnSync(process.execPath, [CHECK], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stdout);
});
