import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import {
  assertChecksums,
  assertVerifiedCandidate,
  candidatesFromSums,
  checksums,
  compareVersions,
  coverageGaps,
  exactComviVersions,
  awaitVisible,
  isPublished,
  parseArgs,
  isTlogError,
  npmErrorCode,
  stageOutcome,
  stageWithRetry,
  stageSummary,
  testedPackages,
  publishAll,
  publishOrder,
  unexercised,
} from "./publish-candidate.mjs";

const SUMS = "a".repeat(64);

test("parseArgs: a subcommand and --dir are required; stage and promote need pack's digest", () => {
  assert.throws(() => parseArgs([]), /usage/);
  assert.throws(() => parseArgs(["verify"]), /--dir is required/);
  assert.equal(parseArgs(["pack", "--dir", "rc"]).command, "pack");
  assert.equal(parseArgs(["verify", "--dir", "rc"]).command, "verify");
  // Publishing flags belong to the publishing job only.
  assert.throws(() => parseArgs(["verify", "--dir", "rc", "--tag", "next"]), /unknown argument/);
  assert.throws(
    () => parseArgs(["pack", "--dir", "rc", "--expect-sums", SUMS]),
    /unknown argument/,
  );
  assert.throws(() => parseArgs(["stage", "--dir", "rc"]), /stage needs --expect-sums/);
  assert.throws(() => parseArgs(["promote", "--dir", "rc"]), /promote needs --expect-sums/);
  assert.deepEqual(
    parseArgs([
      "stage",
      "--dir",
      "rc",
      "--expect-sums",
      SUMS,
      "--tag",
      "next",
      "--check-tags",
      "--dry-run",
    ]),
    {
      command: "stage",
      dir: "rc",
      tag: "next",
      expectSums: SUMS,
      gitTag: false,
      pushTags: false,
      checkTags: true,
      dryRun: true,
    },
  );
  assert.throws(
    () => parseArgs(["stage", "--dir", "rc", "--expect-sums", SUMS, "--tag", "$(id)"]),
    /not a dist-tag/,
  );
});

test("parseArgs: there is no publish command; stage only checks git tags, promote writes them and has no --dry-run", () => {
  assert.throws(() => parseArgs(["publish", "--dir", "rc", "--expect-sums", SUMS]), /usage/);
  const promote = parseArgs([
    "promote",
    "--dir",
    "rc",
    "--expect-sums",
    SUMS,
    "--tag",
    "latest",
    "--git-tag",
    "--push-tags",
  ]);
  assert.equal(promote.command, "promote");
  assert.equal(promote.gitTag, true);
  for (const flag of ["--dry-run", "--check-tags"])
    assert.throws(
      () => parseArgs(["promote", "--dir", "rc", "--expect-sums", SUMS, flag]),
      /unknown argument for promote/,
    );
  for (const flag of ["--git-tag", "--push-tags"])
    assert.throws(
      () => parseArgs(["stage", "--dir", "rc", "--expect-sums", SUMS, flag]),
      /unknown argument for stage/,
    );
});

test("isPublished: a version npm reports is published, a 404 is not, anything else throws", () => {
  assert.equal(isPublished({ status: 0, stdout: '"0.5.0"\n', stderr: "" }, "0.5.0"), true);
  assert.equal(isPublished({ status: 0, stdout: "", stderr: "" }, "0.5.0"), false);
  assert.equal(isPublished({ status: 0, stdout: '["0.5.0"]', stderr: "" }, "0.5.0"), true);
  assert.equal(
    isPublished({ status: 1, stdout: "", stderr: "npm error code E404\n404 Not Found" }, "0.5.1"),
    false,
  );
  assert.throws(
    () => isPublished({ status: 1, stdout: "", stderr: "npm error code ETIMEDOUT" }, "0.5.1"),
    /npm view failed/,
  );
});

test("assertChecksums / assertVerifiedCandidate: the publishing job refuses changed bytes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-"));
  try {
    const a = path.join(dir, "comvi-core-0.5.0.tgz");
    const b = path.join(dir, "comvi-react-0.5.0.tgz");
    fs.writeFileSync(a, "core");
    fs.writeFileSync(b, "react");
    const recorded = checksums([b, a]);
    assert.match(recorded.split("\n")[0], /^[0-9a-f]{64} {2}comvi-core-0\.5\.0\.tgz$/);
    fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${recorded}\n`);
    const sums = crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(dir, "SHA256SUMS")))
      .digest("hex");
    assertChecksums(dir, recorded);
    assertVerifiedCandidate(dir, sums);
    assert.throws(
      () => assertVerifiedCandidate(dir, SUMS),
      /not the candidate that was packed and verified/,
    );
    fs.writeFileSync(b, "react, rebuilt");
    assert.throws(() => assertVerifiedCandidate(dir, sums), /changed after packing/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("publishOrder: core first, then by name", () => {
  const order = publishOrder([
    { name: "@comvi/vue" },
    { name: "@comvi/core" },
    { name: "@comvi/cli" },
  ]).map((pkg) => pkg.name);
  assert.deepEqual(order, ["@comvi/core", "@comvi/cli", "@comvi/vue"]);
});

test("publishAll: a failure mid-loop is recorded and the rest still publish", () => {
  const attempted = [];
  const { published, failed } = publishAll(
    [{ name: "@comvi/vue" }, { name: "@comvi/core" }, { name: "@comvi/react" }],
    (pkg) => {
      attempted.push(pkg.name);
      if (pkg.name === "@comvi/react") throw new Error("E503");
    },
  );
  assert.deepEqual(attempted, ["@comvi/core", "@comvi/react", "@comvi/vue"]);
  assert.deepEqual(
    published.map((pkg) => pkg.name),
    ["@comvi/core", "@comvi/vue"],
  );
  assert.deepEqual(failed, [{ name: "@comvi/react", error: "E503" }]);
});

test("unexercised: candidate packages no example install resolved", () => {
  const reports = [
    { results: [{ resolved: ["@comvi/core", "@comvi/react"] }, { resolved: undefined }] },
    { results: [{ resolved: ["@comvi/nuxt"] }] },
  ];
  assert.deepEqual(
    unexercised(["@comvi/cli", "@comvi/core", "@comvi/nuxt", "@comvi/vite-plugin"], reports),
    ["@comvi/cli", "@comvi/vite-plugin"],
  );
});

test("coverageGaps: an uncovered package outside the allowlist fails, a stale entry fails", () => {
  const reports = [{ results: [{ resolved: ["@comvi/core", "@comvi/react"] }] }];
  const allowlist = { "@comvi/cli": "a CLI" };
  assert.deepEqual(
    coverageGaps(["@comvi/cli", "@comvi/core", "@comvi/react"], reports, allowlist),
    {
      uncovered: [],
      stale: [],
    },
  );
  // A binding that dropped out of every example is not silently published.
  assert.deepEqual(coverageGaps(["@comvi/cli", "@comvi/core", "@comvi/vue"], reports, allowlist), {
    uncovered: ["@comvi/vue"],
    stale: [],
  });
  // An entry for a package an example now installs, or for no candidate, is stale.
  assert.deepEqual(
    coverageGaps(["@comvi/core"], reports, { "@comvi/core": "x", "@comvi/gone": "y" }),
    { uncovered: [], stale: ["@comvi/core", "@comvi/gone"] },
  );
});

test("parseArgs: coverage needs no --dir", () => {
  assert.equal(parseArgs(["coverage"]).command, "coverage");
});

test("testedPackages: the packages both reports tested; reports of two runs are refused", () => {
  const report = (tarballs) => ({ tarballs, results: [] });
  const core = { name: "@comvi/core", sha256: "a" };
  const vue = { name: "@comvi/vue", sha256: "b" };
  assert.deepEqual(testedPackages([report([vue, core]), report([core, vue])]), [
    "@comvi/core",
    "@comvi/vue",
  ]);
  assert.throws(
    () => testedPackages([report([core, vue]), report([core, { ...vue, sha256: "c" }])]),
    /different tarballs/,
  );
});

/** A real tarball: `package/package.json` with `manifest`, packed as `file`. */
function tarball(dir, file, manifest) {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-pkg-"));
  try {
    fs.mkdirSync(path.join(staging, "package"));
    fs.writeFileSync(path.join(staging, "package", "package.json"), JSON.stringify(manifest));
    execFileSync("tar", ["-czf", path.join(dir, file), "-C", staging, "package"]);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

const digest = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const sri = (file) =>
  `sha512-${crypto.createHash("sha512").update(fs.readFileSync(file)).digest("base64")}`;

/** A packed candidate: core only, with its SHA256SUMS and pending.json. */
function packedCandidate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-trust-"));
  tarball(dir, "comvi-core-0.5.0.tgz", { name: "@comvi/core", version: "0.5.0" });
  const recorded = checksums([path.join(dir, "comvi-core-0.5.0.tgz")]);
  fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${recorded}\n`);
  fs.writeFileSync(
    path.join(dir, "pending.json"),
    JSON.stringify([{ name: "@comvi/core", version: "0.5.0", file: "comvi-core-0.5.0.tgz" }]),
  );
  return { dir, recorded, sums: digest(path.join(dir, "SHA256SUMS")) };
}

test("publish trust path: a tarball not in SHA256SUMS is refused, even when pending.json lists it", () => {
  const { dir, sums } = packedCandidate();
  try {
    // What a process in the verify job could do before the upload: drop a
    // tarball in and announce it in pending.json. SHA256SUMS is untouched, so
    // its digest still matches pack's output.
    tarball(dir, "comvi-evil-1.0.0.tgz", { name: "@comvi/evil", version: "1.0.0" });
    fs.writeFileSync(
      path.join(dir, "pending.json"),
      JSON.stringify([
        { name: "@comvi/core", version: "0.5.0", file: "comvi-core-0.5.0.tgz" },
        { name: "@comvi/evil", version: "1.0.0", file: "comvi-evil-1.0.0.tgz" },
      ]),
    );
    assert.throws(
      () => assertVerifiedCandidate(dir, sums),
      /not in SHA256SUMS, refused: comvi-evil-1\.0\.0\.tgz/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("publish trust path: pending.json never decides what is published", () => {
  const { dir, recorded, sums } = packedCandidate();
  try {
    fs.writeFileSync(
      path.join(dir, "pending.json"),
      JSON.stringify([{ name: "@comvi/evil", version: "1.0.0", file: "comvi-evil-1.0.0.tgz" }]),
    );
    assertVerifiedCandidate(dir, sums);
    assert.deepEqual(
      candidatesFromSums(dir, recorded).map(({ name, version, file }) => ({ name, version, file })),
      [{ name: "@comvi/core", version: "0.5.0", file: "comvi-core-0.5.0.tgz" }],
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("publish trust path: name and version come from the tarball's own manifest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-manifest-"));
  try {
    // A file named like core that holds something else is refused, not
    // published under either claim.
    tarball(dir, "comvi-core-0.5.0.tgz", { name: "@comvi/react", version: "0.5.0" });
    const lying = checksums([path.join(dir, "comvi-core-0.5.0.tgz")]);
    assert.throws(() => candidatesFromSums(dir, lying), /holds @comvi\/react@0\.5\.0/);
    tarball(dir, "comvi-core-0.5.0.tgz", { name: "left-pad", version: "0.5.0" });
    assert.throws(
      () => candidatesFromSums(dir, checksums([path.join(dir, "comvi-core-0.5.0.tgz")])),
      /not an @comvi package/,
    );
    tarball(dir, "comvi-core-0.5.0.tgz", { name: "@comvi/core", version: "0.5.0" });
    const [entry] = candidatesFromSums(dir, checksums([path.join(dir, "comvi-core-0.5.0.tgz")]));
    assert.deepEqual(
      [entry.name, entry.version, entry.tarball],
      ["@comvi/core", "0.5.0", path.join(dir, "comvi-core-0.5.0.tgz")],
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("assertChecksums: a listed file that is missing, or a malformed line, fails", () => {
  const { dir, recorded } = packedCandidate();
  try {
    assert.throws(
      () => assertChecksums(dir, `${recorded}\n${"c".repeat(64)}  comvi-vue-0.5.0.tgz`),
      /absent: comvi-vue-0\.5\.0\.tgz/,
    );
    assert.throws(() => assertChecksums(dir, "not a line"), /not a SHA256SUMS line/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// The release transaction, end to end: the CLI against a fake npm (a registry
// that is a directory) and a throwaway git repository with a bare `origin`.
// GIT_DIR/GIT_WORK_TREE pin every git call to that repository, so no test can
// tag or push the checkout it runs from.

const SCRIPT = path.join(path.dirname(new URL(import.meta.url).pathname), "publish-candidate.mjs");

// The registry is `state.json`:
// { [name]: { versions: [...], tags: { [tag]: version }, integrity: { [version]: sri },
//             staged: { [version]: { stageId, tag, integrity } } } }.
// FAKE_NPM_FAIL makes `npm stage publish` of those names 503; FAKE_NPM_FAIL_PROMOTE
// does the same to `npm dist-tag add`. Like npm, a version is staged or published once:
// staging a staged version again is a 409, a published one is refused before
// the upload, and its integrity is the sha512 of the bytes that were staged.
// A staged version is not visible until the test approves it (`approve`).
const FAKE_NPM = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const argv = process.argv.slice(2);
const registry = process.env.FAKE_NPM_REGISTRY;
fs.appendFileSync(path.join(registry, "calls.log"), argv.join(" ") + "\\n");
const stateFile = path.join(registry, "state.json");
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
// Written whole and renamed into place: a \`npm view\` the CLI kills mid-write at its deadline
// leaves the old file, never a half-written one.
const save = () => {
  const tmp = stateFile + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, stateFile);
};
const listed = (env) => (process.env[env] || "").split(",").filter(Boolean);
const split = (spec) => [spec.slice(0, spec.lastIndexOf("@")), spec.slice(spec.lastIndexOf("@") + 1)];
const e404 = () => {
  process.stderr.write("npm error code E404\\n404 Not Found\\n");
  process.exit(1);
};
const e503 = () => {
  process.stderr.write("npm error code E503\\n503 Service Unavailable\\n");
  process.exit(1);
};
const [command, ...rest] = argv;
if (command === "view" && rest[1] === "dist.integrity") {
  const [name, version] = split(rest[0]);
  // A transient registry failure: FAKE_NPM_FAIL_INTEGRITY always, integrityFail N times.
  if (listed("FAKE_NPM_FAIL_INTEGRITY").includes(name)) e503();
  if (state[name]?.integrityFail) {
    state[name].integrityFail -= 1;
    save();
    e503();
  }
  if (!state[name]?.versions.includes(version)) e404();
  // A stale replica: the version is there, its integrity not yet.
  if (state[name].integrityLag) {
    state[name].integrityLag -= 1;
    save();
    process.exit(0);
  }
  const sri = state[name].integrity?.[version];
  if (sri) process.stdout.write(JSON.stringify(sri) + "\\n");
} else if (command === "view" && rest[1] === "version") {
  const [name, version] = split(rest[0]);
  // A registry read that never returns (FAKE_NPM_HANG), once npm has accepted the version.
  if (listed("FAKE_NPM_HANG").includes(name) && state[name]?.versions.includes(version)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600_000);
  // Accepted, but not shown yet (FAKE_NPM_LATE: minutes on npm): each lookup counts down.
  if (state[name]?.hiddenViews?.[version] > 0) {
    state[name].hiddenViews[version] -= 1;
    save();
    e404();
  }
  if (state[name]?.lag) {
    state[name].lag -= 1;
    save();
    e404();
  }
  if (!state[name]?.versions.includes(version)) e404();
  process.stdout.write(JSON.stringify(version) + "\\n");
} else if (command === "view" && rest[1] === "dist-tags") {
  if (!state[rest[0]] || state[rest[0]].tagsGone) e404();
  process.stdout.write(JSON.stringify(state[rest[0]].tags) + "\\n");
} else if (command === "view" && rest[1] === "dist.attestations") {
  const [name, version] = split(rest[0]);
  if (!state[name]?.versions.includes(version)) e404();
  if (!state[name].noAttestations) process.stdout.write(JSON.stringify({ url: "https://registry.npmjs.org/-/npm/v1/attestations/" + rest[0], provenance: { predicateType: "https://slsa.dev/provenance/v1" } }) + "\\n");
} else if (command === "stage" && rest[0] === "publish") {
  // npm stage publish <tgz> --json, as npm 11.21.0 prints it: the result keyed by
  // name on stdout, or { error: { code, summary, detail } } there and the log on stderr.
  const tgz = rest[1];
  const manifest = JSON.parse(execFileSync("tar", ["-xOzf", tgz, "package/package.json"], { encoding: "utf8" }));
  const fail = (error, log) => {
    process.stdout.write(JSON.stringify({ error }, null, 2) + "\\n");
    process.stderr.write(log);
    process.exit(1);
  };
  if (listed("FAKE_NPM_FAIL").includes(manifest.name)) fail({ code: "E503", summary: "503 Service Unavailable - POST https://registry.npmjs.org/-/stage/package/" + manifest.name, detail: "" }, "npm error code E503\\nnpm error 503 Service Unavailable\\n");
  // An upload that never returns (FAKE_NPM_STAGE_HANG): the caller's timeout kills it.
  if (listed("FAKE_NPM_STAGE_HANG").includes(manifest.name)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600_000);
  // Sigstore's transparency log failing (FAKE_NPM_TLOG=<name>:<count>, the first <count> calls):
  // npm builds the provenance before it talks to the registry, so nothing is staged and a
  // conflicting stage is not looked at.
  for (const entry of listed("FAKE_NPM_TLOG")) {
    const [tlogName, count] = [entry.slice(0, entry.lastIndexOf(":")), Number(entry.slice(entry.lastIndexOf(":") + 1))];
    if (tlogName !== manifest.name) continue;
    state.__tlog = { ...state.__tlog, [tlogName]: (state.__tlog?.[tlogName] ?? 0) + 1 };
    save();
    if (state.__tlog[tlogName] <= count) fail({ code: "TLOG_CREATE_ENTRY_ERROR", summary: "error creating tlog entry - (500) unexpected result from transparency log", detail: "" }, "npm error code TLOG_CREATE_ENTRY_ERROR\\nnpm error error creating tlog entry - (500) unexpected result from transparency log\\n");
  }
  const pkg = (state[manifest.name] ??= { versions: [], tags: {} });
  // npm's own check before the upload: the version is public already (no code).
  if (pkg.versions.includes(manifest.version)) fail({ summary: "You cannot publish over the previously published versions: " + manifest.version + ".", detail: "" }, "npm error You cannot publish over the previously published versions: " + manifest.version + ".\\n");
  const integrity = "sha512-" + require("node:crypto").createHash("sha512").update(fs.readFileSync(tgz)).digest("base64");
  const result = { id: manifest.name + "@" + manifest.version, name: manifest.name, version: manifest.version, integrity, filename: path.basename(tgz) };
  if (rest.includes("--dry-run")) {
    process.stderr.write("npm warn stage This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)\\n");
    process.stdout.write(JSON.stringify({ [manifest.name]: result }, null, 2) + "\\n");
    process.exit(0);
  }
  // Staged versions share the published versions' unique index: the registry answers 409.
  if (pkg.staged?.[manifest.version]) fail({ code: "E409", summary: "409 Conflict - POST https://registry.npmjs.org/-/stage/package/" + manifest.name.replace("/", "%2f"), detail: "" }, "npm error code E409\\nnpm error 409 Conflict\\n");
  const tagAt = rest.indexOf("--tag");
  const stageId = require("node:crypto").randomUUID();
  pkg.staged = { ...pkg.staged, [manifest.version]: { stageId, tag: tagAt === -1 ? "latest" : rest[tagAt + 1], integrity } };
  save();
  process.stdout.write(JSON.stringify({ [manifest.name]: { ...result, stageId } }, null, 2) + "\\n");
} else if (command === "dist-tag" && rest[0] === "add") {
  const [name, version] = split(rest[1]);
  if (listed("FAKE_NPM_FAIL_PROMOTE").includes(name)) e503();
  if (!state[name]?.versions.includes(version)) e404();
  state[name].tags[rest[2]] = version;
  save();
  process.stdout.write("+" + rest[2] + ": " + rest[1] + "\\n");
} else if (command === "dist-tag" && rest[0] === "rm") {
  if (listed("FAKE_NPM_FAIL_RM").includes(rest[1])) {
    // A registry that then answers 404 for the package's dist-tags.
    if (listed("FAKE_NPM_TAGS_404_AFTER_RM").includes(rest[1])) {
      state[rest[1]].tagsGone = true;
      save();
    }
    e503();
  }
  if (!state[rest[1]]?.tags[rest[2]]) e404();
  delete state[rest[1]].tags[rest[2]];
  save();
} else {
  process.exit(2);
}
`;

const git = (repo, ...args) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", env: gitEnv(repo) }).trim();

function gitEnv(repo) {
  return {
    ...process.env,
    GIT_DIR: path.join(repo, ".git"),
    GIT_WORK_TREE: repo,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.com",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
  };
}

/**
 * A release workspace: a checkout (one commit, the release SHA) whose
 * `origin` is a bare repository, a fake npm, and a candidate of core + react.
 */
function releaseWorkspace(t, packages = ["core", "react"]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-txn-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, "bin");
  const registry = path.join(root, "registry");
  const origin = path.join(root, "origin.git");
  const repo = path.join(root, "checkout");
  const dir = path.join(root, "release-candidate");
  for (const d of [bin, registry, repo, dir]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(bin, "npm"), FAKE_NPM, { mode: 0o755 });
  // Every package already has an older release on `latest`.
  fs.writeFileSync(
    path.join(registry, "state.json"),
    JSON.stringify(
      Object.fromEntries(
        packages.map((p) => [`@comvi/${p}`, { versions: ["0.4.1"], tags: { latest: "0.4.1" } }]),
      ),
    ),
  );

  execFileSync("git", ["init", "-q", "--bare", origin]);
  git(repo, "init", "-q");
  fs.mkdirSync(path.join(repo, ".changeset"));
  fs.writeFileSync(
    path.join(repo, ".changeset", "config.json"),
    JSON.stringify({ fixed: [packages.map((p) => `@comvi/${p}`)] }),
  );
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "release commit");
  git(repo, "remote", "add", "origin", origin);
  const head = git(repo, "rev-parse", "HEAD");

  for (const p of packages) {
    tarball(dir, `comvi-${p}-0.5.0.tgz`, { name: `@comvi/${p}`, version: "0.5.0" });
  }
  const recorded = checksums(packages.map((p) => path.join(dir, `comvi-${p}-0.5.0.tgz`)));
  fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${recorded}\n`);
  let sums = digest(path.join(dir, "SHA256SUMS"));

  const staging = `release-${sums.slice(0, 12)}`;
  // `attempt` is GITHUB_RUN_ATTEMPT; unset (the default) is a run outside CI.
  // `tagging: false` and `tag: "next"` are the RC jobs' flags (no git tags).
  const invoke = (
    command,
    {
      fail = [],
      failPromote = [],
      failRm = [],
      hang = [],
      visibleWaitMs = 5000,
      env: extraEnv = {},
      failIntegrity = [],
      tlog = [],
      stageHang = [],
      dryRun = false,
      attempt,
      tagging = true,
      tag = "latest",
      killAfterMs,
    } = {},
  ) => {
    const outputFile = path.join(root, `output-${Date.now()}-${Math.random()}`);
    const summaryFile = path.join(root, `summary-${Date.now()}-${Math.random()}`);
    const env = {
      ...gitEnv(repo),
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      GITHUB_OUTPUT: outputFile,
      GITHUB_STEP_SUMMARY: summaryFile,
      FAKE_NPM_REGISTRY: registry,
      FAKE_NPM_FAIL: fail.join(","),
      FAKE_NPM_FAIL_PROMOTE: failPromote.join(","),
      FAKE_NPM_FAIL_RM: failRm.join(","),
      FAKE_NPM_HANG: hang.join(","),
      FAKE_NPM_FAIL_INTEGRITY: failIntegrity.join(","),
      FAKE_NPM_TLOG: tlog.join(","),
      FAKE_NPM_STAGE_HANG: stageHang.join(","),
      COMVI_PUBLISH_RECHECK_MS: "10",
      COMVI_STAGE_RETRY_MS: "10",
      COMVI_PUBLISH_VISIBLE_POLL_MS: "20",
      COMVI_PUBLISH_VISIBLE_WAIT_MS: String(visibleWaitMs),
      ...extraEnv,
    };
    delete env.GITHUB_RUN_ATTEMPT;
    if (attempt !== undefined) env.GITHUB_RUN_ATTEMPT = String(attempt);
    const result = spawnSyncNode(
      [
        SCRIPT,
        ...command,
        "--dir",
        dir,
        "--expect-sums",
        sums,
        "--tag",
        tag,
        ...(tagging
          ? command[0] === "stage"
            ? ["--check-tags"]
            : ["--git-tag", "--push-tags"]
          : []),
        ...(dryRun ? ["--dry-run"] : []),
      ],
      { cwd: repo, env, ...(killAfterMs && { timeout: killAfterMs }) },
    );
    const outputs = Object.fromEntries(
      (fs.existsSync(outputFile) ? fs.readFileSync(outputFile, "utf8") : "")
        .split("\n")
        .filter(Boolean)
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
    const summary = fs.existsSync(summaryFile) ? fs.readFileSync(summaryFile, "utf8") : "";
    return { ...result, outputs, summary, log: `${result.stdout}\n${result.stderr}` };
  };
  /** The stage job: `stage`. */
  const stage = (options) => invoke(["stage"], options);
  /** The promote job. */
  const promote = (options) => invoke(["promote"], options);
  /**
   * The owner approves staged versions on npm (all by default): each becomes
   * a published version under its stage's dist-tag. `lag` (names) makes the
   * next lookup still 404; `late` ({ name: n }) hides it for n lookups.
   */
  const approve = ({ only, lag = [], late = {} } = {}) => {
    const next = state();
    for (const [name, pkg] of Object.entries(next)) {
      if (only && !only.includes(name)) continue;
      for (const [version, staged] of Object.entries(pkg.staged ?? {})) {
        pkg.versions.push(version);
        pkg.integrity = { ...pkg.integrity, [version]: staged.integrity };
        pkg.tags[staged.tag] = version;
        if (lag.includes(name)) pkg.lag = 1;
        if (late[name]) pkg.hiddenViews = { ...pkg.hiddenViews, [version]: late[name] };
        delete pkg.staged[version];
      }
    }
    writeState(next);
  };
  /**
   * The whole path as the owner drives it: stage, approve on npm whatever
   * was staged, promote. A failed stage stops there, as `needs:` stops the
   * promote job: the result is the stage's. Otherwise it is promote's, with
   * both logs.
   */
  const run = ({ lag, late, ...options } = {}) => {
    const staged = stage(options);
    if (staged.status !== 0) return { ...staged, stage: staged };
    approve({ lag, late });
    const promoted = promote(options);
    return {
      ...promoted,
      stage: staged,
      stderr: `${staged.stderr}\n${promoted.stderr}`,
      log: `${staged.log}\n${promoted.log}`,
    };
  };
  /**
   * A partial release: everything staged, the owner approved only core, and
   * promote found react missing (it tags what npm has, moves nothing).
   */
  const partial = (options = {}) => {
    const staged = stage(options);
    assert.equal(staged.status, 0, staged.log);
    approve({ only: ["@comvi/core"] });
    const promoted = promote({ ...options, visibleWaitMs: MISSING_WAIT_MS });
    assert.equal(promoted.status, 1, promoted.log);
    return promoted;
  };
  const remoteTags = () =>
    Object.fromEntries(
      git(repo, "ls-remote", "--tags", "origin")
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split("\t").reverse())
        .map(([ref, sha]) => [ref.replace("refs/tags/", ""), sha]),
    );
  const state = () => JSON.parse(fs.readFileSync(path.join(registry, "state.json"), "utf8"));
  /** Replace the registry's state whole (renamed into place, as the fake npm writes it). */
  const writeState = (next) => {
    const tmp = path.join(registry, "state.json.test.tmp");
    fs.writeFileSync(tmp, JSON.stringify(next));
    fs.renameSync(tmp, path.join(registry, "state.json"));
  };
  const distTags = (p) => state()[`@comvi/${p}`].tags;
  /** The SRI integrity of the local candidate's tarball of `p`. */
  const integrity = (p) => sri(path.join(dir, `comvi-${p}-0.5.0.tgz`));
  /** The sha1 hex (npm's `shasum`) of the local candidate's tarball of `p`. */
  const shasum = (p) =>
    crypto
      .createHash("sha1")
      .update(fs.readFileSync(path.join(dir, `comvi-${p}-0.5.0.tgz`)))
      .digest("hex");
  /**
   * Put `p@0.5.0` on the fake registry with exactly `tags` added, holding the
   * bytes whose integrity is `bytes` (by default the local candidate's).
   */
  const onNpm = (p, tags = { latest: "0.5.0" }, bytes = integrity(p)) => {
    const next = state();
    next[`@comvi/${p}`].versions.push("0.5.0");
    next[`@comvi/${p}`].integrity = { "0.5.0": bytes };
    Object.assign(next[`@comvi/${p}`].tags, tags);
    writeState(next);
  };
  const npmCalls = () =>
    fs.existsSync(path.join(registry, "calls.log"))
      ? fs.readFileSync(path.join(registry, "calls.log"), "utf8")
      : "";
  /** Edit one package's registry entry in place. */
  const patch = (p, edit) => {
    const next = state();
    edit(next[`@comvi/${p}`]);
    writeState(next);
  };
  /**
   * Pack the candidate again with different bytes at the same versions (what
   * a fresh dispatch does at another commit, or with a non-reproducible
   * build); later `run`s publish it. Returns its staging tag.
   */
  const repack = (marker) => {
    for (const p of packages) {
      tarball(dir, `comvi-${p}-0.5.0.tgz`, { name: `@comvi/${p}`, version: "0.5.0", marker });
    }
    const next = checksums(packages.map((p) => path.join(dir, `comvi-${p}-0.5.0.tgz`)));
    fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${next}\n`);
    sums = digest(path.join(dir, "SHA256SUMS"));
    return `release-${sums.slice(0, 12)}`;
  };
  return {
    root,
    repo,
    origin,
    head,
    staging,
    run,
    stage,
    promote,
    approve,
    partial,
    remoteTags,
    onNpm,
    distTags,
    patch,
    npmCalls,
    repack,
    integrity,
    shasum,
  };
}

function spawnSyncNode(args, options) {
  const result = spawnSync(process.execPath, args, { encoding: "utf8", ...options });
  // Killed at `timeout`: a regression that waits out the visibility deadline (or a read that never
  // returns) fails with this, instead of hanging the suite.
  if (result.error && result.error.code === "ETIMEDOUT")
    throw new Error(`the script did not finish within ${options.timeout} ms (killed)`);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The bound on a run whose own deadlines are long or whose fake read hangs (a kill, not a measure). */
const KILL_AFTER_MS = 120_000;
// A wait for a version that never shows. Each read is capped at what is left of the wait, so
// this must outlast a few fake `npm view` spawns on a loaded machine, or the versions that are
// there would time out too.
const MISSING_WAIT_MS = 2000;

const FULL_SET = JSON.stringify([
  { name: "@comvi/core", version: "0.5.0" },
  { name: "@comvi/react", version: "0.5.0" },
]);

test("transaction: core stages, react gets a 503 — the stage fails, promote never runs; re-run stage (attempt 2), approve, promote completes", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run({ fail: ["@comvi/react"], attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.match(result.summary, /Do not approve anything on npm/);
  // Like `needs:`, nothing after the failed stage ran: no promote, no tag.
  assert.deepEqual(result.outputs, {});
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag /m);
  assert.deepEqual(ws.remoteTags(), {});
  assert.equal(ws.distTags("core").latest, "0.4.1");

  const retry = ws.run({ attempt: 2 });
  assert.equal(retry.status, 0, retry.log);
  assert.match(retry.stage.summary, /\| `@comvi\/core@0\.5\.0` \| UNVERIFIED/);
  assert.equal(retry.outputs.published, "true");
  assert.equal(retry.outputs.publishedPackages, FULL_SET);
  assert.deepEqual(ws.remoteTags(), {
    "@comvi/core@0.5.0": ws.head,
    "@comvi/react@0.5.0": ws.head,
    "v0.5.0": ws.head,
  });
});

test("transaction: the re-run after a partial release (core approved, react not) completes the set and tags everything at the release SHA", (t) => {
  const ws = releaseWorkspace(t);
  const partial = ws.partial({ attempt: 1 });
  assert.match(partial.log, /@comvi\/core@0\.5\.0\s+on npm/);
  assert.match(partial.log, /@comvi\/react@0\.5\.0\s+MISSING/);
  // What npm has is tagged (a re-run must not lose it); the release tag waits.
  assert.deepEqual(ws.remoteTags(), { "@comvi/core@0.5.0": ws.head });
  const result = ws.run({ attempt: 2 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  assert.deepEqual(ws.remoteTags(), {
    "@comvi/core@0.5.0": ws.head,
    "@comvi/react@0.5.0": ws.head,
    "v0.5.0": ws.head,
  });
  // Core was already on npm: it is not staged twice.
  assert.equal(ws.npmCalls().match(/^stage publish .*comvi-core/gm).length, 1);
});

test("transaction: everything already on npm but no tag pushed — the re-run reconciles tags and emits the full set", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core");
  ws.onNpm("react");
  const result = ws.run({ attempt: 2 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  assert.doesNotMatch(ws.npmCalls(), /^stage publish /m);
  assert.deepEqual(ws.remoteTags(), {
    "@comvi/core@0.5.0": ws.head,
    "@comvi/react@0.5.0": ws.head,
    "v0.5.0": ws.head,
  });
});

test("transaction: a fresh stage (attempt 1) refuses versions on npm that have no tag, and stages nothing", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core", {});
  const before = ws.npmCalls().length;
  const result = ws.stage({ attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.match(
    result.log,
    /@comvi\/core@0\.5\.0 is on npm but has no tag: it was published by another run\. Re-run that run \('Re-run failed jobs'\), or dispatch a new version\./,
  );
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage publish /m);
  assert.doesNotMatch(calls, /^dist-tag /m);
  assert.deepEqual(ws.remoteTags(), {});
});

test("transaction: the same untagged state outside CI (no GITHUB_RUN_ATTEMPT) reconciles", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core");
  ws.onNpm("react");
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.equal(ws.remoteTags()["v0.5.0"], ws.head);
});

test("transaction: a release tag that already exists at another commit is refused, naming both SHAs", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core");
  ws.onNpm("react");
  // Someone (or `gh release create` without --verify-tag) put v0.5.0 on a newer main.
  fs.writeFileSync(path.join(ws.repo, "later.txt"), "D");
  git(ws.repo, "add", "later.txt");
  git(ws.repo, "commit", "-q", "-m", "D");
  const other = git(ws.repo, "rev-parse", "HEAD");
  git(ws.repo, "push", "-q", "origin", `${other}:refs/tags/v0.5.0`);
  git(ws.repo, "reset", "-q", "--hard", ws.head);

  // The stage refuses it before anything is staged.
  const result = ws.run();
  assert.equal(result.status, 1, result.log);
  assert.match(result.log, new RegExp(`v0\\.5\\.0[\\s\\S]*${other}[\\s\\S]*${ws.head}`));
  assert.doesNotMatch(ws.npmCalls(), /^(stage publish|dist-tag) /m);
  assert.equal(ws.remoteTags()["v0.5.0"], other);
});

test("promote: a release tag that appeared at another commit after the stage is refused before any dist-tag moves", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ attempt: 1 }).status, 0);
  ws.approve();
  fs.writeFileSync(path.join(ws.repo, "later.txt"), "D");
  git(ws.repo, "add", "later.txt");
  git(ws.repo, "commit", "-q", "-m", "D");
  const other = git(ws.repo, "rev-parse", "HEAD");
  git(ws.repo, "push", "-q", "origin", `${other}:refs/tags/v0.5.0`);
  git(ws.repo, "reset", "-q", "--hard", ws.head);
  const before = ws.npmCalls().length;

  const result = ws.promote({ attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.match(result.stderr, /nothing was promoted or tagged: `latest` did not move/);
  assert.match(
    result.stderr,
    new RegExp(`v0\\.5\\.0 points at ${other}, not at the release commit ${ws.head}`),
  );
  assert.doesNotMatch(ws.npmCalls().slice(before), /^dist-tag /m);
  for (const p of ["core", "react"]) {
    assert.equal(ws.distTags(p).latest, "0.4.1");
    assert.equal(ws.distTags(p)[ws.staging], "0.5.0");
  }
  assert.deepEqual(ws.remoteTags(), { "v0.5.0": other });
});

// ---------------------------------------------------------------------------
// Staged promotion: every candidate is published under a staging dist-tag
// derived from the candidate, and `--tag` (latest for GA) moves only once
// npm has the whole set.

test("promotion: a partial train leaves `latest` where it was", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.partial();
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(ws.distTags("core").latest, "0.4.1");
  assert.equal(ws.distTags("core")[ws.staging], "0.5.0");
  assert.equal(ws.distTags("react").latest, "0.4.1");
  assert.match(result.log, /@comvi\/core@0\.5\.0\s+on npm\s+NOT on latest/);
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
});

test("promotion: a complete train moves `latest` for every package and drops the staging tag", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  for (const p of ["core", "react"]) {
    assert.deepEqual(ws.distTags(p), { latest: "0.5.0" });
  }
  assert.match(
    ws.npmCalls(),
    new RegExp(`^stage publish .*comvi-core-0\\.5\\.0\\.tgz .*--tag ${ws.staging} --json$`, "m"),
  );
  assert.match(result.log, /@comvi\/react@0\.5\.0\s+on npm\s+on latest/);
});

test("promotion: a re-run after a crash between publish and promotion promotes the rest", (t) => {
  const ws = releaseWorkspace(t);
  // The previous run published everything under the staging tag and promoted core only.
  ws.onNpm("core", { latest: "0.5.0", [ws.staging]: "0.5.0" });
  ws.onNpm("react", { [ws.staging]: "0.5.0" });
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.doesNotMatch(ws.npmCalls(), /^stage publish /m);
  // Core is already on latest: not moved again.
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add @comvi\/core/m);
  assert.deepEqual(ws.distTags("core"), { latest: "0.5.0" });
  assert.deepEqual(ws.distTags("react"), { latest: "0.5.0" });
  assert.equal(ws.remoteTags()["v0.5.0"], ws.head);
});

test("promotion: one package failing to move `latest` fails the release and says which moved", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run({ failPromote: ["@comvi/react"] });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(result.outputs.publishedPackages, "[]");
  assert.match(result.log, /@comvi\/core@0\.5\.0\s+on npm\s+on latest/);
  assert.match(result.log, /@comvi\/react@0\.5\.0\s+on npm\s+NOT on latest/);
  assert.equal(ws.distTags("react").latest, "0.4.1");
  // The staging tag stays until the train is promoted; the release tag waits.
  assert.equal(ws.distTags("react")[ws.staging], "0.5.0");
  assert.equal(ws.remoteTags()["v0.5.0"], undefined);

  const retry = ws.run();
  assert.equal(retry.status, 0, retry.log);
  assert.equal(retry.outputs.published, "true");
  assert.deepEqual(ws.distTags("react"), { latest: "0.5.0" });
});

// ---------------------------------------------------------------------------
// Guards against mixing trains and moving tags backwards.

test("mixed train: a run at a newer commit after a partial release at another one stages and promotes nothing", (t) => {
  const ws = releaseWorkspace(t);
  ws.partial();
  // main moved on; a fresh workflow run packs and publishes from commit B.
  fs.writeFileSync(path.join(ws.repo, "later.txt"), "B");
  git(ws.repo, "add", "later.txt");
  git(ws.repo, "commit", "-q", "-m", "B");
  const b = git(ws.repo, "rev-parse", "HEAD");
  const before = ws.npmCalls().length;

  const result = ws.stage();
  assert.equal(result.status, 1, result.log);
  assert.match(
    result.log,
    new RegExp(`@comvi/core@0\\.5\\.0 points at ${ws.head}, not at the release commit ${b}`),
  );
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage publish /m);
  assert.doesNotMatch(calls, /^dist-tag /m);
  assert.equal(ws.distTags("core").latest, "0.4.1");
});

test("mixed candidate (RC): a fresh dispatch of the same rc number from a later commit stages and promotes nothing", (t) => {
  const ws = releaseWorkspace(t);
  // RC N at commit A: core is published under A's staging tag, react 503s.
  const partial = ws.partial({ tagging: false, tag: "next", attempt: 1 });
  assert.equal(partial.status, 1, partial.log);
  assert.equal(ws.distTags("core")[ws.staging], "0.5.0");

  // main moves on; RC N is dispatched again and packs candidate B, same versions.
  fs.writeFileSync(path.join(ws.repo, "later.txt"), "B");
  git(ws.repo, "add", "later.txt");
  git(ws.repo, "commit", "-q", "-m", "B");
  const stagingB = ws.repack("commit B");
  assert.notEqual(stagingB, ws.staging);
  const before = ws.npmCalls().length;

  const result = ws.stage({ tagging: false, tag: "next", attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.match(
    result.log,
    new RegExp(
      `@comvi/core@0\\.5\\.0 is on npm from another candidate: expected dist-tag ${stagingB}, ` +
        `found ${ws.staging}`,
    ),
  );
  assert.match(result.log, /'Re-run failed jobs'/);
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage publish /m);
  assert.doesNotMatch(calls, /^dist-tag /m);
  assert.equal(ws.distTags("core").next, undefined);
  assert.equal(ws.distTags("react").next, undefined);
  assert.deepEqual(ws.remoteTags(), {});
});

test("mixed candidate (GA): a fresh run at the SAME commit with other bytes stages and promotes nothing", (t) => {
  const ws = releaseWorkspace(t);
  ws.partial({ attempt: 1 });
  // core@0.5.0 is tagged at this commit, so the commit check passes; only the
  // candidate's bytes (its staging tag) tell the two candidates apart.
  assert.deepEqual(ws.remoteTags(), { "@comvi/core@0.5.0": ws.head });
  const stagingB = ws.repack("rebuilt");
  const before = ws.npmCalls().length;

  const result = ws.stage({ attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.match(
    result.log,
    new RegExp(
      `@comvi/core@0\\.5\\.0 is on npm from another candidate: expected dist-tag ${stagingB}`,
    ),
  );
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage publish /m);
  assert.doesNotMatch(calls, /^dist-tag /m);
  assert.equal(ws.distTags("core").latest, "0.4.1");
  assert.equal(ws.remoteTags()["@comvi/react@0.5.0"], undefined);
});

test("mixed candidate: a version on npm with no staging tag and other bytes is refused while others are pending", (t) => {
  const ws = releaseWorkspace(t);
  const foreign = `sha512-${"B".repeat(86)}==`;
  ws.onNpm("core", {}, foreign);
  const result = ws.stage({ tagging: false, tag: "next" });
  assert.equal(result.status, 1, result.log);
  assert.match(
    result.log,
    new RegExp(
      `@comvi/core@0\\.5\\.0 is on npm from another candidate: expected dist-tag ${ws.staging}, found none; ` +
        `expected integrity ${ws.integrity("core").replace(/[+/]/g, "\\$&")}, found ${foreign}`,
    ),
  );
  assert.doesNotMatch(ws.npmCalls(), /^stage publish /m);
});

test("mixed candidate: a version on npm with no staging tag but THIS candidate's bytes is not foreign", (t) => {
  // A retry after the staging tag was cleaned up whose first read of another
  // version was a stale 404: identical bytes are this candidate's.
  const ws = releaseWorkspace(t);
  ws.onNpm("core", {});
  const result = ws.run({ tagging: false, tag: "next" });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.deepEqual(ws.distTags("react"), { latest: "0.4.1", next: "0.5.0" });
});

test("mixed candidate: an RC re-run of the same candidate finishes the train", (t) => {
  const ws = releaseWorkspace(t);
  ws.partial({ tagging: false, tag: "next", attempt: 1 });
  const result = ws.run({ tagging: false, tag: "next", attempt: 2 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.deepEqual(ws.distTags("core"), { latest: "0.4.1", next: "0.5.0" });
  assert.deepEqual(ws.distTags("react"), { latest: "0.4.1", next: "0.5.0" });
});

test("compareVersions: semver precedence, prereleases included", () => {
  assert.equal(compareVersions("0.5.1", "0.5.0") > 0, true);
  assert.equal(compareVersions("0.5.0", "0.5.0"), 0);
  assert.equal(compareVersions("0.10.0", "0.9.9") > 0, true);
  assert.equal(compareVersions("0.5.0", "0.5.0-rc.9") > 0, true);
  assert.equal(compareVersions("0.5.0-rc.10", "0.5.0-rc.9") > 0, true);
  assert.equal(compareVersions("0.5.0-rc.1", "0.5.0-rc.2") < 0, true);
  assert.equal(compareVersions("0.5.0-rc.1", "0.5.0-rc.1.1") < 0, true);
  assert.equal(compareVersions("0.5.0-alpha", "0.5.0-1") > 0, true);
});

test("backwards promotion: `latest` already on a newer version is refused, both versions named, nothing moved", (t) => {
  const ws = releaseWorkspace(t);
  // 0.5.1 shipped since; this is a stale re-run of the 0.5.0 publish job.
  ws.patch("core", (pkg) => {
    pkg.versions.push("0.5.1");
    pkg.tags.latest = "0.5.1";
  });
  const result = ws.run();
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(result.outputs.publishedPackages, "[]");
  assert.match(result.log, /@comvi\/core: latest is 0\.5\.1, newer than the candidate's 0\.5\.0/);
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
  assert.equal(ws.distTags("core").latest, "0.5.1");
  assert.equal(ws.distTags("react").latest, "0.4.1");
  assert.equal(ws.remoteTags()["v0.5.0"], undefined);
});

test("read-after-write: a version this run published that npm does not show yet is asked again", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run({ lag: ["@comvi/react"] });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(ws.npmCalls().match(/^view @comvi\/react@0\.5\.0 version/gm).length, 3);
});

test("read-after-write: a version npm accepted is waited for past the ~30 s of backoff (0.6.0: react showed after ~4 min)", (t) => {
  const ws = releaseWorkspace(t);
  // Backoff alone (four lookups) gives up long before react shows (its 12th lookup); the
  // visibility wait does not. Counted lookups and a wait no run reaches: nothing here depends on
  // how fast the machine is.
  const result = ws.run({
    late: { "@comvi/react": 12 },
    visibleWaitMs: 3_600_000,
    killAfterMs: KILL_AFTER_MS,
  });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  assert.equal(ws.distTags("react").latest, "0.5.0");
  assert.doesNotMatch(result.log, /MISSING/);
  // Every wait is logged, not only the first.
  assert.ok(result.log.match(/waiting for npm to show @comvi\/react@0\.5\.0/g).length > 1);
  assert.ok(ws.npmCalls().match(/^view @comvi\/react@0\.5\.0 version/gm).length > 6);
});

test("read-after-write: a version npm accepted but never shows within the wait is MISSING, and nothing is promoted", (t) => {
  const ws = releaseWorkspace(t);
  // Never shown (a count no run reaches); the wait ends at COMVI_PUBLISH_VISIBLE_WAIT_MS.
  const result = ws.run({ late: { "@comvi/react": 1_000_000 }, visibleWaitMs: MISSING_WAIT_MS });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.match(result.log, /@comvi\/react@0\.5\.0\s+MISSING/);
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
  assert.equal(ws.distTags("core").latest, "0.4.1");
  assert.equal(ws.remoteTags()["v0.5.0"], undefined);
});

test("read-after-write: a hung `npm view` is killed at the visibility deadline, and nothing is promoted", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run({
    hang: ["@comvi/react"],
    visibleWaitMs: MISSING_WAIT_MS,
    killAfterMs: KILL_AFTER_MS,
  });
  // The fake's read hangs for 10 min and the read timeout is 30 s: this run returning at all
  // is the read killed at the end of the wait.
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.match(result.log, /@comvi\/react@0\.5\.0\s+MISSING/);
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
  assert.equal(ws.distTags("core").latest, "0.4.1");
});

for (const [name, value] of [
  ["COMVI_PUBLISH_VISIBLE_POLL_MS", "15s"],
  ["COMVI_PUBLISH_VISIBLE_WAIT_MS", "0"],
  ["COMVI_PUBLISH_READ_TIMEOUT_MS", "-1"],
  ["COMVI_PUBLISH_RECHECK_MS", "abc"],
  // spawnSync's timeout takes whole numbers only (ERR_OUT_OF_RANGE).
  ["COMVI_PUBLISH_READ_TIMEOUT_MS", "30000.5"],
]) {
  test(`read-after-write: ${name}=${value} is refused before anything is published (a NaN wait never ends)`, (t) => {
    const ws = releaseWorkspace(t);
    const result = ws.run({ env: { [name]: value } });
    assert.notEqual(result.status, 0, result.log);
    assert.match(
      result.stderr,
      new RegExp(`${name} must be a positive whole number of milliseconds, got "${value}"`),
    );
    assert.doesNotMatch(ws.npmCalls(), /^(stage publish|dist-tag) /m);
    assert.equal(ws.distTags("react").latest, "0.4.1");
  });
}

test("first-ever version: a package with no dist-tags on npm gets a warning, and the run goes on", (t) => {
  const ws = releaseWorkspace(t);
  ws.patch("react", (pkg) => {
    pkg.versions = [];
    pkg.tags = {};
  });
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.match(
    result.stderr,
    /warning: @comvi\/react has no dist-tags on npm, so npm will put its first-ever version on `latest`/,
  );
  assert.doesNotMatch(result.stderr, /warning: @comvi\/core/);
});

// ---------------------------------------------------------------------------
// Byte identity: whatever this run did (published, skipped, failed because
// the version exists, or found everything present), npm's `dist.integrity`
// of every candidate must be the sha512 of the candidate's own tarball
// before anything is promoted or git-tagged.

const MODES = [
  { mode: "GA", flags: { tagging: true, tag: "latest" } },
  { mode: "RC", flags: { tagging: false, tag: "next" } },
];

/** The refusal when no integrity differs but some cannot be seen, pinned. */
function assertBytesUnseen(result, staging, lines) {
  assert.ok(
    result.stderr.includes(
      `could not verify this candidate's bytes on npm (${staging}):\n` +
        `${lines.join("\n")}\n` +
        "npm does not show the integrity yet. Re-run this job; nothing was promoted or tagged.",
    ),
    result.log,
  );
  assert.doesNotMatch(result.stderr, /can never be replaced/);
}

/** The refusal, pinned: package, expected and found integrity, recovery. */
function assertBytesRefusal(result, staging, lines) {
  assert.ok(
    result.stderr.includes(
      `refusing to promote or tag anything: npm does not hold this candidate's bytes (${staging}).\n` +
        `${lines.join("\n")}\n` +
        "A version on npm can never be replaced. If one other run staged all of these, finish " +
        "its train with 'Re-run failed jobs' on that run; if they mix candidates, no run can " +
        "finish them: dispatch a new version.",
    ),
    result.log,
  );
}

for (const { mode, flags } of MODES) {
  test(`byte identity (${mode}, Codex sequence 1): a stale 404, a stage refused because the version exists, another candidate's core — nothing staged, promoted or tagged, on the first attempt or the re-run`, (t) => {
    const ws = releaseWorkspace(t);
    // Candidate A: everything staged, core approved, react not.
    const partial = ws.partial({ ...flags, attempt: 1 });
    assert.equal(partial.status, 1, partial.log);
    const coreA = ws.integrity("core");
    const remoteBefore = ws.remoteTags();
    const localBefore = git(ws.repo, "tag", "-l");

    // Candidate B, same versions, same commit (GA) or another ref (RC).
    const stagingB = ws.repack("candidate B");
    const coreB = ws.integrity("core");
    assert.notEqual(coreA, coreB);
    // B's first read of core is a stale 404, so core counts as pending.
    ws.patch("core", (pkg) => {
      pkg.lag = 1;
    });
    const before = ws.npmCalls().length;

    const result = ws.run({ ...flags, attempt: 1 });
    assert.equal(result.status, 1, result.log);
    const calls = ws.npmCalls().slice(before);
    // Core's stage was attempted and refused (public); react's hit A's stage (409, attempt 1).
    assert.match(calls, /^stage publish .*comvi-core-0\.5\.0\.tgz/m);
    assert.match(
      result.summary,
      /\| `@comvi\/core@0\.5\.0` \| FAILED: .*You cannot publish over the previously published versions/,
    );
    assert.match(
      result.summary,
      /\| `@comvi\/react@0\.5\.0` \| FAILED: E409 .*another run staged it/,
    );
    assert.doesNotMatch(result.summary, /npm stage approve/);

    // The re-run sees core (no longer stale) as A's and refuses before staging.
    const rerun = ws.run({ ...flags, attempt: 2 });
    assert.equal(rerun.status, 1, rerun.log);
    assert.match(
      rerun.stderr,
      new RegExp(
        `@comvi/core@0\\.5\\.0 is on npm from another candidate: expected dist-tag ${stagingB}`,
      ),
    );
    assert.ok(rerun.stderr.includes(`found ${coreA}`), rerun.log);
    assert.doesNotMatch(ws.npmCalls().slice(before), /^dist-tag /m);
    assert.equal(ws.distTags("core")[flags.tag], flags.tag === "latest" ? "0.4.1" : undefined);
    assert.equal(ws.distTags("react")[flags.tag], flags.tag === "latest" ? "0.4.1" : undefined);
    // No git tag for B's react and no release tag, on origin or locally.
    assert.deepEqual(ws.remoteTags(), remoteBefore);
    assert.equal(git(ws.repo, "tag", "-l"), localBefore);
    assert.ok(coreB);
  });

  test(`byte identity (${mode}, Codex sequence 2): every version present with another candidate's bytes — nothing promoted or tagged`, (t) => {
    const ws = releaseWorkspace(t);
    // Candidate A published the whole set and crashed before promotion.
    const a = ws.run({ ...flags, failPromote: ["@comvi/core", "@comvi/react"], attempt: 1 });
    assert.equal(a.status, 1, a.log);
    const [coreA, reactA] = [ws.integrity("core"), ws.integrity("react")];
    const remoteBefore = ws.remoteTags();

    const stagingB = ws.repack("candidate B");
    const before = ws.npmCalls().length;
    const result = ws.run({ ...flags, attempt: 1 });
    assert.equal(result.status, 1, result.log);
    assert.equal(result.outputs.published, "false");
    assert.equal(result.outputs.publishedPackages, "[]");
    const calls = ws.npmCalls().slice(before);
    assert.doesNotMatch(calls, /^stage publish /m);
    assert.doesNotMatch(calls, /^dist-tag /m);
    assert.deepEqual(ws.remoteTags(), remoteBefore);
    assertBytesRefusal(result, stagingB, [
      `  @comvi/core@0.5.0: expected ${ws.integrity("core")}, found ${coreA}`,
      `  @comvi/react@0.5.0: expected ${ws.integrity("react")}, found ${reactA}`,
    ]);
  });
}

test("byte identity: the same candidate after a stale 404 — npm refuses to stage the public version, and promote completes", (t) => {
  const ws = releaseWorkspace(t);
  ws.partial({ attempt: 1 });
  ws.patch("core", (pkg) => {
    pkg.lag = 1;
  });
  const failed = ws.run({ attempt: 2 });
  // npm's own check says the version is public: not a conflict code, so a failure, and
  // promote does not run.
  assert.equal(failed.status, 1, failed.log);
  assert.match(failed.log, /You cannot publish over the previously published versions/);
  assert.deepEqual(failed.outputs, {});
  // 'Re-run failed jobs' again: core is seen as public, react's stage is the earlier attempt's.
  const result = ws.run({ attempt: 3 });
  assert.equal(result.status, 0, result.log);
  assert.match(result.stage.summary, /\| `@comvi\/core@0\.5\.0` \| already on npm/);
  assert.match(result.stage.summary, /\| `@comvi\/react@0\.5\.0` \| UNVERIFIED/);
  assert.equal(result.outputs.published, "true");
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  assert.equal(ws.remoteTags()["v0.5.0"], ws.head);
});

test("byte identity: a GA retry after full promotion and staging cleanup re-emits the set", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.run({ attempt: 1 }).status, 0);
  assert.deepEqual(ws.distTags("core"), { latest: "0.5.0" });
  const before = ws.npmCalls().length;
  const retry = ws.run({ attempt: 2 });
  assert.equal(retry.status, 0, retry.log);
  assert.equal(retry.outputs.published, "true");
  assert.equal(retry.outputs.publishedPackages, FULL_SET);
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage publish /m);
  assert.doesNotMatch(calls, /^dist-tag /m);
  assert.match(calls, /^view @comvi\/core@0\.5\.0 dist\.integrity/m);
});

test("byte identity: a re-run after a crash between promotion and staging cleanup completes and cleans up", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core", { latest: "0.5.0", [ws.staging]: "0.5.0" });
  ws.onNpm("react", { latest: "0.5.0", [ws.staging]: "0.5.0" });
  const result = ws.run({ attempt: 2 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.deepEqual(ws.distTags("core"), { latest: "0.5.0" });
  assert.deepEqual(ws.distTags("react"), { latest: "0.5.0" });
});

test("byte identity: a stale integrity read (missing, then right) is asked again and passes", (t) => {
  const ws = releaseWorkspace(t);
  ws.patch("react", (pkg) => {
    pkg.integrityLag = 1;
  });
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(ws.npmCalls().match(/^view @comvi\/react@0\.5\.0 dist\.integrity/gm).length, 2);
});

test("byte identity: an integrity npm never shows is refused as missing", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core", { [ws.staging]: "0.5.0" }, null);
  ws.onNpm("react", { [ws.staging]: "0.5.0" });
  const result = ws.run({ attempt: 2 });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(result.outputs.publishedPackages, "[]");
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
  assertBytesUnseen(result, ws.staging, [
    `  @comvi/core@0.5.0: expected ${ws.integrity("core")}, found none`,
  ]);
});

test("byte identity: a mismatch next to an unseen integrity keeps the mismatch message", (t) => {
  const ws = releaseWorkspace(t);
  const foreign = `sha512-${"B".repeat(86)}==`;
  ws.onNpm("core", { [ws.staging]: "0.5.0" }, null);
  ws.onNpm("react", { [ws.staging]: "0.5.0" }, foreign);
  const result = ws.run({ attempt: 2 });
  assert.equal(result.status, 1, result.log);
  assertBytesRefusal(result, ws.staging, [
    `  @comvi/core@0.5.0: expected ${ws.integrity("core")}, found none`,
    `  @comvi/react@0.5.0: expected ${ws.integrity("react")}, found ${foreign}`,
  ]);
});

test("byte identity: a registry error on the integrity read is asked again, and one 503 passes", (t) => {
  const ws = releaseWorkspace(t);
  ws.patch("react", (pkg) => {
    pkg.integrityFail = 1;
  });
  const result = ws.run();
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  assert.equal(ws.npmCalls().match(/^view @comvi\/react@0\.5\.0 dist\.integrity/gm).length, 2);
});

test("byte identity: an integrity read that always fails refuses, naming the error's last line", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.run({ failIntegrity: ["@comvi/react"] });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(result.outputs.publishedPackages, "[]");
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag add/m);
  assert.equal(ws.npmCalls().match(/^view @comvi\/react@0\.5\.0 dist\.integrity/gm).length, 5);
  assertBytesUnseen(result, ws.staging, [
    `  @comvi/react@0.5.0: expected ${ws.integrity("react")}, found none (503 Service Unavailable)`,
  ]);
});

test("early check: a failed npm read says to re-run, not that another candidate owns the version", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core", {});
  const result = ws.stage({ tagging: false, tag: "next", failIntegrity: ["@comvi/core"] });
  assert.equal(result.status, 1, result.log);
  assert.ok(
    result.stderr.includes(
      "nothing was staged or promoted: could not read npm, re-run this job.\n" +
        "503 Service Unavailable",
    ),
    result.log,
  );
  assert.doesNotMatch(result.log, /another candidate/);
  assert.doesNotMatch(ws.npmCalls(), /^stage publish /m);
});

test("dry run: one version skipped, one pending — nothing is staged, no stage id is expected, and the run passes", (t) => {
  const ws = releaseWorkspace(t);
  ws.onNpm("core", { [ws.staging]: "0.5.0" });
  const result = ws.stage({ dryRun: true });
  assert.equal(result.status, 0, result.log);
  assert.match(ws.npmCalls(), /^stage publish .*comvi-react-0\.5\.0\.tgz .*--dry-run$/m);
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag /m);
  assert.equal(ws.distTags("react")[ws.staging], undefined);
  assert.match(result.summary, /\| `@comvi\/react@0\.5\.0` \| dry run, nothing staged \| - \|/);
  assert.match(result.summary, /Dry run: nothing was staged/);
  assert.doesNotMatch(result.summary, /npm stage approve/);
  assert.deepEqual(ws.remoteTags(), {});
});

test("dry run: a version on npm with another candidate's bytes is refused before anything is staged", (t) => {
  const ws = releaseWorkspace(t);
  const foreign = `sha512-${"B".repeat(86)}==`;
  ws.onNpm("core", {}, foreign);
  const result = ws.stage({ dryRun: true });
  assert.equal(result.status, 1, result.log);
  assert.match(result.stderr, /@comvi\/core@0\.5\.0 is on npm from another candidate/);
  assert.doesNotMatch(ws.npmCalls(), /^stage publish /m);
});

test("promotion: every release-* dist-tag naming the promoted version is removed, others stay", (t) => {
  // A fresh-run recovery: core carries an older candidate's staging tag, same bytes.
  const ws = releaseWorkspace(t);
  ws.onNpm("core", { "release-000000000000": "0.5.0", "release-111111111111": "0.4.1" });
  const result = ws.run({ tagging: false, tag: "next" });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(ws.distTags("core"), {
    latest: "0.4.1",
    "release-111111111111": "0.4.1",
    next: "0.5.0",
  });
  assert.deepEqual(ws.distTags("react"), { latest: "0.4.1", next: "0.5.0" });
});

/** A packed `@comvi/next` at `version` whose two `@comvi/*` peers are `core` and `react`. */
function packedNext(dir, version, { core = version, react = version } = {}) {
  const file = `comvi-next-${version}.tgz`;
  tarball(dir, file, {
    name: "@comvi/next",
    version,
    peerDependencies: {
      "@comvi/core": core,
      "@comvi/react": react,
      next: "^15.5.28 || ^16.4.3",
      react: "^19.3.1",
    },
  });
  return path.join(dir, file);
}

test.describe("exactComviVersions: every @comvi/* peer in a packed tarball equals its version", () => {
  for (const version of ["0.8.0", "0.8.1", "0.8.0-rc.3"]) {
    test(`a packed @comvi/next ${version} with both peers at ${version} passes`, (t) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-peers-"));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const next = packedNext(dir, version);

      const check = () => exactComviVersions([{ file: path.basename(next), tarball: next }]);

      assert.doesNotThrow(check);
    });
  }

  for (const [label, version, peers, wrong] of [
    ["a caret range (GA)", "0.8.0", { core: "^0.8.0" }, '@comvi/core "^0.8.0"'],
    ["another rc (RC)", "0.8.0-rc.3", { react: "0.8.0-rc.2" }, '@comvi/react "0.8.0-rc.2"'],
    ["the last release (patch)", "0.8.1", { core: "0.8.0", react: "0.8.0" }, '@comvi/core "0.8.0"'],
  ]) {
    test(`a packed @comvi/next ${version} with ${label} is refused, naming the peer and the version`, (t) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-peers-"));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const next = packedNext(dir, version, peers);

      const check = () => exactComviVersions([{ file: path.basename(next), tarball: next }]);

      assert.throws(check, (error) => {
        assert.ok(error.message.includes(`comvi-next-${version}.tgz`), error.message);
        assert.ok(error.message.includes(wrong), error.message);
        assert.ok(error.message.includes(`must equal its version ${version}`), error.message);
        return true;
      });
    });
  }

  test("a third-party peer and a package with no peers are not its business", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-peers-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    tarball(dir, "comvi-core-0.8.0.tgz", { name: "@comvi/core", version: "0.8.0" });
    const next = packedNext(dir, "0.8.0");

    const check = () =>
      exactComviVersions([
        { file: "comvi-core-0.8.0.tgz", tarball: path.join(dir, "comvi-core-0.8.0.tgz") },
        { file: path.basename(next), tarball: next },
      ]);

    assert.doesNotThrow(check);
  });
});

test("publish trust path: candidatesFromSums refuses a packed @comvi/next whose peers are not exact", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-peers-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const next = packedNext(dir, "0.8.0", { core: "^0.8.0", react: "^0.8.0" });

  const read = () => candidatesFromSums(dir, checksums([next]));

  assert.throws(
    read,
    /comvi-next-0\.8\.0\.tgz: peer @comvi\/core "\^0\.8\.0" must equal its version 0\.8\.0/,
  );
});

test.describe("exactComviVersions: @comvi/* dependencies and optional dependencies too", () => {
  for (const [field, label] of [
    ["dependencies", "dependency"],
    ["optionalDependencies", "optional dependency"],
  ]) {
    test(`a packed binding whose ${field} carry a caret @comvi/core is refused`, (t) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-deps-"));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      tarball(dir, "comvi-react-0.8.0.tgz", {
        name: "@comvi/react",
        version: "0.8.0",
        [field]: { "@comvi/core": "^0.8.0", "left-pad": "^1.3.0" },
      });
      const file = path.join(dir, "comvi-react-0.8.0.tgz");

      const check = () => exactComviVersions([{ file: "comvi-react-0.8.0.tgz", tarball: file }]);

      assert.throws(check, {
        message: `comvi-react-0.8.0.tgz: ${label} @comvi/core "^0.8.0" must equal its version 0.8.0`,
      });
    });
  }

  test("a packed binding whose @comvi/core dependency is its exact version passes", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-candidate-deps-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    tarball(dir, "comvi-react-0.8.0-rc.1.tgz", {
      name: "@comvi/react",
      version: "0.8.0-rc.1",
      dependencies: { "@comvi/core": "0.8.0-rc.1", "left-pad": "^1.3.0" },
    });
    const file = path.join(dir, "comvi-react-0.8.0-rc.1.tgz");

    const check = () => exactComviVersions([{ file: "comvi-react-0.8.0-rc.1.tgz", tarball: file }]);

    assert.doesNotThrow(check);
  });
});

// ---------------------------------------------------------------------------
// npm staged publishing. `stage` runs `npm stage publish <tgz> --json`
// per candidate; nothing is public until the owner approves each stage on
// npm; `promote` uploads nothing, waits for npm to show every version and
// moves the dist-tag. The fixtures below are npm 11.21.0's own output
// (`npm stage publish <tgz> --tag release-test --access public --dry-run
// --json`, no credentials, 2026-12-08), trimmed to the keys that matter;
// npm adds `stageId` to the same object when it really stages.

/** npm 11.21.0, success: the result keyed by package name on stdout. */
const NPM_STAGE_OK = (stageId) =>
  JSON.stringify(
    {
      "@comvi/core": {
        id: "@comvi/core@0.0.0-stagetest.0",
        name: "@comvi/core",
        version: "0.0.0-stagetest.0",
        size: 4615,
        integrity:
          "sha512-7i9T+6EQVq+k++MGo5vTeAX83BzhHDzHyDYYfm3hrjYvLE0eRBlQPhiCJyZgiAv2ZwzgEeI8F11wwB1txRUhYg==",
        filename: "comvi-core-0.0.0-stagetest.0.tgz",
        ...(stageId && { stageId }),
      },
    },
    null,
    2,
  ) + "\n";
const NPM_DRY_STDERR =
  "npm warn stage This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)\n" +
  "npm notice Staging to https://registry.npmjs.org/ with tag release-test and public access (dry-run)\n";
/** npm 11.21.0 on a version that is public already: npm's own check, no `code`. */
const NPM_PUBLIC_ALREADY = {
  status: 1,
  stdout:
    '{\n  "error": {\n    "summary": "You cannot publish over the previously published versions: 0.7.1.",\n    "detail": ""\n  }\n}\n',
  stderr:
    "npm warn stage This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)\n" +
    "npm error You cannot publish over the previously published versions: 0.7.1.\n",
};
/** A registry HTTP error as npm 11.21.0 prints it under --json (code `E<status>`). */
const npmHttpError = (code, summary) => ({
  status: 1,
  stdout: `${JSON.stringify({ error: { code, summary, detail: "" } }, null, 2)}\n`,
  stderr: `npm error code ${code}\nnpm error ${summary}\n`,
});
const ID = "6f1c2b3a-0d4e-4f5a-8b9c-0123456789ab";

test("stageOutcome: the stage id from npm's output keyed by name, or flat", () => {
  assert.deepEqual(
    stageOutcome({ status: 0, stdout: NPM_STAGE_OK(ID), stderr: "" }, "@comvi/core"),
    { stageId: ID },
  );
  assert.deepEqual(
    stageOutcome(
      { status: 0, stdout: JSON.stringify({ name: "@comvi/core", stageId: ID }), stderr: "" },
      "@comvi/core",
    ),
    { stageId: ID },
  );
});

test("stageOutcome: exit 0 without a stage id is an error naming `npm stage list`, except on a dry run", () => {
  const ok = { status: 0, stdout: NPM_STAGE_OK(), stderr: NPM_DRY_STDERR };
  assert.throws(
    () => stageOutcome(ok, "@comvi/core"),
    /printed no stage id .*npm stage list @comvi\/core/,
  );
  // Keyed by another name: not this package's id.
  assert.throws(() =>
    stageOutcome({ status: 0, stdout: NPM_STAGE_OK(ID), stderr: "" }, "@comvi/react"),
  );
  assert.deepEqual(stageOutcome(ok, "@comvi/core", { dryRun: true }), { stageId: null });
});

test("stageOutcome: npm's same-version conflict fails a first attempt and is 'already staged' on a re-run", () => {
  const conflict = npmHttpError(
    "E409",
    "409 Conflict - POST https://registry.npmjs.org/-/stage/package/@comvi%2fcore",
  );
  assert.throws(
    () => stageOutcome(conflict, "@comvi/core"),
    /E409 409 Conflict .*first attempt, so another run staged it\. Reject that stage on npm/,
  );
  assert.throws(
    () => stageOutcome(conflict, "@comvi/core", { rerun: false }),
    /another run staged it/,
  );
  assert.deepEqual(stageOutcome(conflict, "@comvi/core", { rerun: true }), { alreadyStaged: true });
  const named = npmHttpError("EPUBLISHCONFLICT", "Cannot publish over existing version.");
  assert.deepEqual(stageOutcome(named, "@comvi/core", { rerun: true }), { alreadyStaged: true });
  // The same JSON error on stderr only (stdout empty) is read there too.
  const onStderr = { status: 1, stdout: "", stderr: `npm error code E409\n${conflict.stdout}` };
  assert.deepEqual(stageOutcome(onStderr, "@comvi/core", { rerun: true }), { alreadyStaged: true });
});

test("stageOutcome: any other failure fails, on a re-run too — words like 'staged' or '409' in free text do not count", () => {
  for (const result of [
    npmHttpError("E503", "503 Service Unavailable"),
    npmHttpError("E403", "403 Forbidden - this version was staged already (409)"),
    npmHttpError("ENEEDAUTH", "This command requires you to be logged in"),
    NPM_PUBLIC_ALREADY,
    { status: 1, stdout: "", stderr: "npm error 409 Conflict: already staged, EPUBLISHCONFLICT\n" },
    { status: 1, stdout: "not json", stderr: "" },
  ])
    assert.throws(
      () => stageOutcome(result, "@comvi/core", { rerun: true }),
      /npm stage publish failed \(exit 1\)/,
      JSON.stringify(result),
    );
  assert.throws(
    () => stageOutcome(NPM_PUBLIC_ALREADY, "@comvi/core", { rerun: true }),
    /You cannot publish over the previously published versions: 0\.7\.1\./,
  );
  // An error object on exit 0 is not a success.
  assert.throws(() =>
    stageOutcome({ ...npmHttpError("E500", "500 Internal"), status: 0 }, "@comvi/core"),
  );
});

/** npm 11.21.0 under --json when Sigstore's transparency log fails (0.8.0's stage job, 11.12.2026). */
const NPM_TLOG_ERROR = {
  status: 1,
  stdout:
    JSON.stringify(
      {
        error: {
          code: "TLOG_CREATE_ENTRY_ERROR",
          summary: "error creating tlog entry - (500) unexpected result from transparency log",
          detail: "",
        },
      },
      null,
      2,
    ) + "\n",
  stderr:
    "npm error code TLOG_CREATE_ENTRY_ERROR\n" +
    "npm error error creating tlog entry - (500) unexpected result from transparency log\n",
};
const STAGE_OK = { status: 0, stdout: NPM_STAGE_OK(ID), stderr: "" };

/** Runs `stageWithRetry` over a queue of npm results; returns what it did. */
function stageRetried(results, options = {}) {
  const queue = [...results];
  const calls = [];
  const pauses = [];
  const run = () => {
    calls.push(1);
    if (queue.length === 0) throw new Error("npm called more often than scripted");
    return queue.shift();
  };
  const log = [];
  let outcome;
  let error;
  try {
    outcome = stageWithRetry(run, "@comvi/core", {
      sleep: (ms) => pauses.push(ms),
      log: (line) => log.push(line),
      ...options,
    });
  } catch (caught) {
    error = caught;
  }
  return { outcome, error, calls: calls.length, pauses, log, left: queue.length };
}

test("stageWithRetry: a TLOG error then success is retried, after a backoff, and stages", () => {
  const r = stageRetried([NPM_TLOG_ERROR, STAGE_OK]);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.outcome, { stageId: ID });
  assert.equal(r.calls, 2);
  assert.equal(r.pauses.length, 1);
  assert.ok(r.pauses[0] > 0);
  assert.match(r.log.join("\n"), /@comvi\/core: TLOG_CREATE_ENTRY_ERROR \(attempt 1 of 4\)/);
});

test("stageWithRetry: the TLOG error is read from stderr alone, and the backoff grows", () => {
  const onStderr = { status: 1, stdout: "", stderr: NPM_TLOG_ERROR.stderr };
  const r = stageRetried([onStderr, NPM_TLOG_ERROR, onStderr, STAGE_OK], { baseMs: 100 });
  assert.deepEqual(r.outcome, { stageId: ID });
  assert.equal(r.calls, 4);
  assert.deepEqual(r.pauses, [100, 200, 400]);
});

test("stageWithRetry: the retry limit fails with the TLOG error and the attempt count", () => {
  const r = stageRetried([NPM_TLOG_ERROR, NPM_TLOG_ERROR, NPM_TLOG_ERROR, NPM_TLOG_ERROR], {
    maxAttempts: 4,
  });
  assert.equal(r.outcome, undefined);
  assert.match(r.error.message, /TLOG_CREATE_ENTRY_ERROR/);
  assert.match(r.error.message, /after 4 attempts/);
  assert.equal(r.calls, 4);
  assert.equal(r.pauses.length, 3, "no pause after the last attempt");
});

test("stageWithRetry: a conflict after a TLOG retry on a first attempt is another run's stage, and fails", () => {
  // A TLOG-failed call never reaches the registry (0.8.0: core's E409 came on attempt 3, its
  // TLOG on attempt 4), so the retry does not make the stage this job's own.
  const conflict = npmHttpError("E409", "409 Conflict - Cannot stage previously published version");
  const r = stageRetried([NPM_TLOG_ERROR, conflict], { rerun: false });
  assert.match(r.error.message, /another run staged it/);
  assert.equal(r.calls, 2);
});

test("stageWithRetry: a conflict after a TLOG retry on a re-run is an earlier attempt's stage, skipped", () => {
  const conflict = npmHttpError("E409", "409 Conflict - Cannot stage previously published version");
  const r = stageRetried([NPM_TLOG_ERROR, conflict], { rerun: true });
  assert.deepEqual(r.outcome, { alreadyStaged: true });
  assert.equal(r.calls, 2);
});

test("stageWithRetry: a conflict on the first call of a first attempt still fails (another run's stage)", () => {
  const conflict = npmHttpError("E409", "409 Conflict");
  const r = stageRetried([conflict]);
  assert.match(r.error.message, /another run staged it/);
  assert.equal(r.calls, 1);
  assert.equal(r.pauses.length, 0);
});

test("stageWithRetry: a conflict on a re-run is skipped without retrying", () => {
  const conflict = npmHttpError("E409", "409 Conflict");
  const r = stageRetried([conflict], { rerun: true });
  assert.deepEqual(r.outcome, { alreadyStaged: true });
  assert.equal(r.calls, 1);
});

test("stageWithRetry: any other error fails at once, never retried", () => {
  for (const result of [
    npmHttpError("E503", "503 Service Unavailable"),
    npmHttpError("E403", "403 Forbidden - tlog entry staged already (409)"),
    npmHttpError("ENEEDAUTH", "This command requires you to be logged in"),
    NPM_PUBLIC_ALREADY,
    { status: 1, stdout: "", stderr: "npm error something about a tlog went wrong\n" },
    { status: 1, stdout: "not json", stderr: "" },
    // A TLOG code on exit 0 is no failure to retry, and no stage id either.
    { ...NPM_TLOG_ERROR, status: 0 },
  ]) {
    const r = stageRetried([result, STAGE_OK], { rerun: false });
    assert.ok(r.error, JSON.stringify(result));
    assert.equal(r.calls, 1, JSON.stringify(result));
    assert.equal(r.left, 1, "the scripted success was never reached");
  }
});

test("stageWithRetry: a non-TLOG error after a TLOG retry fails", () => {
  const r = stageRetried([NPM_TLOG_ERROR, npmHttpError("E503", "503 Service Unavailable")]);
  assert.match(r.error.message, /npm stage publish failed \(exit 1\): E503/);
  assert.equal(r.calls, 2);
});

test("stageWithRetry: a dry run never retries or sleeps on success", () => {
  const dry = { status: 0, stdout: NPM_STAGE_OK(), stderr: NPM_DRY_STDERR };
  const r = stageRetried([dry], { dryRun: true });
  assert.deepEqual(r.outcome, { stageId: null });
  assert.equal(r.pauses.length, 0);
});

test("stageWithRetry: the default backoff is 5 s, 10 s, 20 s over 4 attempts, logged in seconds", () => {
  const r = stageRetried([NPM_TLOG_ERROR, NPM_TLOG_ERROR, NPM_TLOG_ERROR, NPM_TLOG_ERROR]);
  assert.deepEqual(r.pauses, [5000, 10_000, 20_000]);
  assert.equal(r.calls, 4);
  assert.deepEqual(
    r.log.map((line) => /in (\S+ s)$/.exec(line)?.[1]),
    ["5 s", "10 s", "20 s"],
  );
});

test("stageWithRetry: no retry starts past the shared staging deadline, and the error says why", () => {
  let t = 1_000;
  const r = stageRetried([NPM_TLOG_ERROR, NPM_TLOG_ERROR, NPM_TLOG_ERROR], {
    now: () => t,
    sleep: (ms) => {
      t += ms;
    },
    deadline: 1_000 + 7_000,
    minAttemptMs: 0,
  });
  // 1st pause 5 s fits (t = 6 s); the 2nd, 10 s, would end at 16 s > 8 s: stop.
  assert.equal(r.calls, 2);
  assert.match(r.error.message, /TLOG_CREATE_ENTRY_ERROR/);
  assert.match(r.error.message, /after 2 attempts; no time left in the staging window/);
});

test("stageWithRetry: a deadline already passed means the first call is not made either", () => {
  const r = stageRetried([STAGE_OK], { now: () => 10, deadline: 5, minAttemptMs: 0 });
  assert.equal(r.calls, 0);
  assert.equal(r.outcome, undefined);
  assert.match(r.error.message, /@comvi\/core not attempted: the staging time budget is used up/);
});

test("stageWithRetry: with less than minAttemptMs left no call starts; each call gets min(callMs, time left)", () => {
  const seen = [];
  const run = (ms) => {
    seen.push(ms);
    return STAGE_OK;
  };
  stageWithRetry(run, "@comvi/core", { now: () => 0, deadline: 50_000, minAttemptMs: 10_000 });
  stageWithRetry(run, "@comvi/core", { now: () => 0, deadline: 1_000_000, callMs: 300_000 });
  assert.deepEqual(seen, [50_000, 300_000]);
  assert.throws(
    () =>
      stageWithRetry(run, "@comvi/core", { now: () => 0, deadline: 9_999, minAttemptMs: 10_000 }),
    /not attempted/,
  );
  assert.equal(seen.length, 2, "no call was made");
});

test("stageWithRetry: the clock is read again after the backoff pause — an overshoot stops the retry", () => {
  let t = 0;
  const r = stageRetried([NPM_TLOG_ERROR, STAGE_OK], {
    now: () => t,
    // The pause takes far longer than asked (a stalled runner).
    sleep: (ms) => {
      t += ms + 200_000;
    },
    deadline: 100_000,
    minAttemptMs: 1_000,
  });
  assert.equal(r.calls, 1, "the retry was not made");
  assert.match(r.error.message, /TLOG_CREATE_ENTRY_ERROR/);
  assert.match(r.error.message, /after 1 attempt; no time left in the staging window/);
});

test("stageWithRetry: ten packages whose uploads all hang — every call is capped, the rest are 'not attempted', and the summary is written inside the budget", () => {
  const budget = 25 * 60_000;
  const reserve = 60_000;
  let t = 0;
  const deadline = budget - reserve;
  const packages = Array.from({ length: 10 }, (_, i) => ({
    name: `@comvi/p${i}`,
    version: "0.5.0",
    integrity: "sha512-x",
    shasum: "s",
  }));
  const { failed } = publishAll(packages, (pkg) => {
    stageWithRetry(
      (timeoutMs) => {
        // A hung upload runs to its timeout and is killed, as sh() reports it.
        t += timeoutMs;
        throw new Error(`npm stage publish ${pkg.name} did not finish: spawnSync npm ETIMEDOUT`);
      },
      pkg.name,
      { now: () => t, deadline },
    );
  });
  assert.equal(failed.length, 10);
  assert.ok(t <= deadline, `uploads ended at ${t} ms, after ${deadline}`);
  assert.ok(t + reserve <= budget, "the reserve for the summary is intact");
  assert.equal(failed.filter(({ error }) => /not attempted/.test(error)).length, 5);
  assert.equal(failed.filter(({ error }) => /did not finish/.test(error)).length, 5);
  const rows = packages.map((pkg) => ({
    ...pkg,
    state: "failed",
    error: failed.find((entry) => entry.name === pkg.name).error,
  }));
  const summary = stageSummary(rows, { staging: "release-x", tag: "latest", dryRun: false });
  assert.match(summary, /Do not approve anything on npm/);
  assert.doesNotMatch(summary, /npm stage approve/);
  assert.match(summary, /@comvi\/p9@0\.5\.0` \| FAILED: .*not attempted/);
});

test("stageWithRetry: exhausting retries on a stderr-only error keeps the TLOG code in the message", () => {
  const onStderr = { status: 1, stdout: "", stderr: NPM_TLOG_ERROR.stderr };
  const r = stageRetried([onStderr, onStderr], { maxAttempts: 2 });
  assert.match(r.error.message, /npm stage publish failed \(exit 1\): TLOG_CREATE_ENTRY_ERROR/);
  assert.match(r.error.message, /after 2 attempts/);
});

test("npmErrorCode / isTlogError: JSON only, stderr only, conflicting sources, and a token in text", () => {
  const jsonOnly = { status: 1, stdout: NPM_TLOG_ERROR.stdout, stderr: "" };
  assert.equal(npmErrorCode(jsonOnly).code, "TLOG_CREATE_ENTRY_ERROR");
  assert.equal(isTlogError(jsonOnly), true);
  const lineOnly = { status: 1, stdout: "", stderr: NPM_TLOG_ERROR.stderr };
  assert.equal(npmErrorCode(lineOnly).code, "TLOG_CREATE_ENTRY_ERROR");
  assert.equal(isTlogError(lineOnly), true);
  // The JSON error object wins over the stderr line, both ways.
  const jsonOther = { ...npmHttpError("E503", "503"), stderr: NPM_TLOG_ERROR.stderr };
  assert.equal(npmErrorCode(jsonOther).code, "E503");
  assert.equal(isTlogError(jsonOther), false);
  const jsonTlogLineOther = { ...NPM_TLOG_ERROR, stderr: "npm error code E409\n" };
  assert.equal(isTlogError(jsonTlogLineOther), true);
  // A JSON error without a code is no code: the stderr line is not asked.
  const noCode = { ...NPM_PUBLIC_ALREADY, stderr: NPM_TLOG_ERROR.stderr };
  assert.equal(npmErrorCode(noCode).code, undefined);
  assert.equal(isTlogError(noCode), false);
  // The token inside a message of another error is text, not a code.
  const inText = npmHttpError("E500", "failed after TLOG_CREATE_ENTRY_ERROR was seen elsewhere");
  assert.equal(isTlogError(inText), false);
  const inLine = { status: 1, stdout: "", stderr: "npm error see TLOG_CREATE_ENTRY_ERROR above\n" };
  assert.equal(isTlogError(inLine), false);
  // Exit 0 is never a failure.
  assert.equal(isTlogError({ ...NPM_TLOG_ERROR, status: 0 }), false);
});

test("stageOutcome: only a structured E409 is 'already staged' — a bare stderr code line, or an empty {} hiding the error, is not", () => {
  const bare = { status: 1, stdout: "", stderr: "npm error code E409\nnpm error 409 Conflict\n" };
  assert.throws(
    () => stageOutcome(bare, "@comvi/core", { rerun: true }),
    /npm stage publish failed \(exit 1\): E409/,
  );
  // An empty object on stdout does not hide the structured error on stderr, whichever it is.
  const hidden = {
    status: 1,
    stdout: "{}\n",
    stderr: 'npm error code E409\n{"error":{"code":"E503","summary":"503"}}\n',
  };
  assert.equal(npmErrorCode(hidden).code, "E503");
  assert.throws(
    () => stageOutcome(hidden, "@comvi/core", { rerun: true }),
    /npm stage publish failed \(exit 1\): E503/,
  );
  const structuredOnStderr = {
    status: 1,
    stdout: "{}\n",
    stderr: 'npm error code E409\n{"error":{"code":"E409","summary":"409 Conflict"}}\n',
  };
  assert.deepEqual(stageOutcome(structuredOnStderr, "@comvi/core", { rerun: true }), {
    alreadyStaged: true,
  });
});

test("stageWithRetry: a JSON-only TLOG error (no stderr code) is retried", () => {
  const jsonOnly = { status: 1, stdout: NPM_TLOG_ERROR.stdout, stderr: "" };
  const r = stageRetried([jsonOnly, STAGE_OK]);
  assert.deepEqual(r.outcome, { stageId: ID });
  assert.equal(r.calls, 2);
});

test("stageWithRetry: an unrelated error that names the TLOG token in its text is not retried", () => {
  const r = stageRetried([npmHttpError("E500", "retry on TLOG_CREATE_ENTRY_ERROR?"), STAGE_OK]);
  assert.ok(r.error);
  assert.equal(r.calls, 1);
});

/** A clock that only moves when the code under test sleeps. */
function fakeClock() {
  const clock = { t: 1_000_000, pauses: [] };
  clock.now = () => clock.t;
  clock.pause = (ms) => {
    clock.pauses.push(ms);
    clock.t += ms;
  };
  return clock;
}

const PKGS = ["core", "next", "react", "vue"].map((p) => ({
  name: `@comvi/${p}`,
  version: "0.8.0",
}));

test("awaitVisible: one deadline for the whole set — four packages never shown end after one wait, not four", () => {
  const clock = fakeClock();
  const asked = [];
  const missing = awaitVisible(
    PKGS,
    (pkg) => {
      asked.push(pkg.name);
      return false;
    },
    {
      poll: 15_000,
      wait: 600_000,
      read: 30_000,
      now: clock.now,
      pause: clock.pause,
      log: () => {},
    },
  );
  assert.equal(clock.t - 1_000_000, 600_000);
  assert.equal(clock.pauses.length, 40);
  assert.deepEqual(
    [...missing.keys()],
    PKGS.map((pkg) => pkg.name),
  );
  assert.deepEqual(
    [...missing.values()],
    PKGS.map(() => "not visible"),
  );
  // Every package asked on every round before the deadline; none at it.
  assert.equal(asked.length, 4 * 40);
});

test("awaitVisible: a package shown later stops being asked; an error is kept as the reason; each read gets `read`, or what is left of the wait if less", () => {
  const clock = fakeClock();
  const timeouts = [];
  const logged = [];
  const missing = awaitVisible(
    PKGS,
    (pkg, timeoutMs) => {
      timeouts.push(timeoutMs);
      if (pkg.name === "@comvi/vue") throw new Error("npm view failed (1):\nnpm error code E503");
      // react appears after a minute; core and next at once.
      return pkg.name !== "@comvi/react" || clock.t - 1_000_000 >= 60_000;
    },
    {
      poll: 15_000,
      wait: 120_000,
      read: 30_000,
      now: clock.now,
      pause: clock.pause,
      log: (line) => logged.push(line),
    },
  );
  assert.deepEqual(Object.fromEntries(missing), {
    "@comvi/vue": "npm view failed: npm error code E503",
  });
  assert.equal(clock.t - 1_000_000, 120_000);
  assert.equal(timeouts[0], 30_000);
  // vue's last read starts 15 s before the deadline.
  assert.equal(timeouts.at(-1), 15_000);
  assert.ok(timeouts.every((ms) => ms <= 30_000));
  assert.match(
    logged[0],
    /^waiting for npm to show @comvi\/react@0\.8\.0, @comvi\/vue@0\.8\.0 \(up to 120 s more\)$/,
  );
  assert.match(logged.at(-1), /^waiting for npm to show @comvi\/vue@0\.8\.0 /);
});

test("awaitVisible: reads that take time eat the wait — no read starts after the deadline, none is given more than is left, the whole wait ends by the deadline, and a read killed by the deadline keeps the old reason", () => {
  const clock = fakeClock();
  const reads = [];
  const missing = awaitVisible(
    PKGS,
    (pkg, timeoutMs) => {
      reads.push({ at: clock.t - 1_000_000, timeoutMs });
      // A slow read uses all it was given, up to 25 s; one given less than `read` is killed.
      clock.t += Math.min(timeoutMs, 25_000);
      if (timeoutMs < 30_000) throw new Error("spawnSync npm ETIMEDOUT");
      return false;
    },
    {
      poll: 15_000,
      wait: 100_000,
      read: 30_000,
      now: clock.now,
      pause: clock.pause,
      log: () => {},
    },
  );
  // The read killed at the deadline keeps the reason it had, not the kill.
  assert.deepEqual(
    [...missing.values()],
    PKGS.map(() => "not visible"),
  );
  for (const { at, timeoutMs } of reads) {
    assert.ok(at < 100_000, `a read started at ${at}`);
    assert.ok(at + timeoutMs <= 100_000, `a read at ${at} was given ${timeoutMs}`);
  }
  // Four reads of 25 s fill the wait: the last read was given exactly what was left.
  assert.deepEqual(
    reads.map((read) => read.timeoutMs),
    [30_000, 30_000, 30_000, 25_000],
  );
  assert.ok(clock.t - 1_000_000 <= 100_000, `the wait ended at ${clock.t - 1_000_000}`);
});
test("awaitVisible: a read killed for timing out a millisecond before the deadline keeps the old reason; another error of a read given only what was left, npm's own ETIMEDOUT included, is still the reason", () => {
  const killed = Object.assign(new Error("npm view x did not finish: spawnSync npm ETIMEDOUT"), {
    code: "ETIMEDOUT",
  });
  for (const [error, reason] of [
    [killed, "not visible"],
    [
      new Error("npm view failed (1):\nnpm error code E503"),
      "npm view failed: npm error code E503",
    ],
    [
      new Error("npm view failed (1):\nnpm error code ETIMEDOUT"),
      "npm view failed: npm error code ETIMEDOUT",
    ],
  ]) {
    const clock = fakeClock();
    const missing = awaitVisible(
      PKGS.slice(0, 1),
      (pkg, timeoutMs) => {
        if (timeoutMs === 30_000) {
          clock.t += 25_000;
          return false;
        }
        // The child's timer fires 1 ms early by this clock: the deadline is not reached yet.
        clock.t += timeoutMs > 1 ? timeoutMs - 1 : timeoutMs;
        throw error;
      },
      { poll: 0, wait: 40_000, read: 30_000, now: clock.now, pause: clock.pause, log: () => {} },
    );
    assert.deepEqual([...missing.values()], [reason], error.message);
  }
});

test("awaitVisible: everything visible at once — no wait at all", () => {
  const clock = fakeClock();
  const missing = awaitVisible(PKGS, () => true, {
    poll: 15_000,
    wait: 600_000,
    read: 30_000,
    now: clock.now,
    pause: clock.pause,
    log: () => assert.fail("logged a wait"),
  });
  assert.equal(missing.size, 0);
  assert.deepEqual(clock.pauses, []);
});

test("stageSummary: a partial stage lists what staged and what failed, says not to approve, and gives no approve command", () => {
  const text = stageSummary(
    [
      {
        name: "@comvi/core",
        version: "0.8.0",
        integrity: "sha512-C",
        shasum: "c0c0",
        state: "staged",
        stageId: ID,
      },
      {
        name: "@comvi/react",
        version: "0.8.0",
        integrity: "sha512-R",
        shasum: "e0e0",
        state: "failed",
        error: "npm stage publish failed (exit 1): E503 503 Service Unavailable",
      },
    ],
    { staging: "release-abc", tag: "next", dryRun: false },
  );
  assert.match(
    text,
    new RegExp(
      `\\| \`@comvi/core@0\\.8\\.0\` \\| staged \\| \`${ID}\` \\| \`c0c0\` \\| \`sha512-C\` \\|`,
    ),
  );
  assert.match(
    text,
    /\| `@comvi\/react@0\.8\.0` \| FAILED: npm stage publish failed \(exit 1\): E503 503 Service Unavailable \| - \| `e0e0` \| `sha512-R` \|/,
  );
  assert.match(text, /Staging is INCOMPLETE: 1 of 2 failed\. Do not approve anything on npm\./);
  assert.match(text, /'Re-run failed jobs'/);
  assert.doesNotMatch(
    text,
    /npm stage approve|Approve `@comvi\/core` first|promote|UNVERIFIED\.\*\*/,
  );
});

test("stageSummary: a complete stage gives the approve commands core first, how to check the bytes and how to abandon", () => {
  const text = stageSummary(
    [
      {
        name: "@comvi/core",
        version: "0.8.0",
        integrity: "sha512-C",
        shasum: "c0c0",
        state: "staged",
        stageId: ID,
      },
      {
        name: "@comvi/next",
        version: "0.8.0",
        integrity: "sha512-N",
        shasum: "a0a0",
        state: "public",
      },
      {
        name: "@comvi/react",
        version: "0.8.0",
        integrity: "sha512-R",
        shasum: "e0e0",
        state: "earlier",
      },
    ],
    { staging: "release-abc", tag: "next", dryRun: false },
  );
  assert.match(text, /\| `@comvi\/next@0\.8\.0` \| already on npm \| - \| `a0a0` \|/);
  assert.match(
    text,
    /\| `@comvi\/react@0\.8\.0` \| UNVERIFIED: [^|]+ \| - \| `e0e0` \| `sha512-R` \|/,
  );
  // Only the stage this run did not make is UNVERIFIED, with what to check and what to do.
  assert.match(
    text,
    /\*\*1 stage\(s\) UNVERIFIED\.\*\* .*`npm stage view <id>` .*exactly the shasum above and the tag `release-abc`\. If either differs, do not approve anything: reject that stage \(`npm stage reject <id>`\), then re-run this stage job itself \('Re-run job' on it/,
  );
  assert.match(text, /^ {3}- `@comvi\/react@0\.8\.0`: shasum `e0e0`$/m);
  assert.doesNotMatch(text, /- `@comvi\/core@0\.8\.0`: shasum/);
  assert.match(text, /npm stage download <id>/);
  assert.match(
    text,
    /Approve `@comvi\/core` first, then the others: on npmjs\.com, the package's Staged Packages tab/,
  );
  const approve = text.indexOf(`npm stage approve ${ID}   # @comvi/core@0.8.0`);
  const react = text.indexOf(
    "npm stage approve <id>   # @comvi/react@0.8.0: UNVERIFIED, check its shasum and tag first (above)",
  );
  assert.ok(approve > 0 && react > approve, text);
  assert.doesNotMatch(text, /# @comvi\/next/);
  assert.match(
    text,
    /Approve the `promote` job of this run\. .*moves `next` and removes `release-abc`\./,
  );
  assert.match(
    text,
    /To abandon the release instead: `npm stage reject <id>` for every staged package \(2FA\)\./,
  );
});

test("stage: every candidate staged under the staging tag, core first; nothing public; the summary has both stage ids", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.stage({ tagging: false, tag: "next", attempt: 1 });
  assert.equal(result.status, 0, result.log);
  assert.deepEqual(
    ws
      .npmCalls()
      .match(/^stage publish \S+/gm)
      .map((line) => path.basename(line)),
    ["comvi-core-0.5.0.tgz", "comvi-react-0.5.0.tgz"],
  );
  assert.match(
    ws.npmCalls(),
    new RegExp(`^stage publish \\S+ --access public --tag ${ws.staging} --json$`, "m"),
  );
  // Nothing visible, no dist-tag moved, no outputs for a release step.
  assert.deepEqual(ws.distTags("core"), { latest: "0.4.1" });
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag /m);
  assert.deepEqual(result.outputs, {});
  for (const p of ["core", "react"]) {
    const { stageId } = JSON.parse(
      fs.readFileSync(path.join(ws.root, "registry", "state.json"), "utf8"),
    )[`@comvi/${p}`].staged["0.5.0"];
    assert.match(
      result.summary,
      new RegExp(`npm stage approve ${stageId}   # @comvi/${p}@0\\.5\\.0`),
    );
    assert.ok(result.summary.includes(ws.integrity(p)), result.summary);
  }
  assert.ok(result.summary.indexOf("# @comvi/core@") < result.summary.indexOf("# @comvi/react@"));
});

test("stage: one candidate failing (503) — exit 1, the rest still staged, and the summary says do not approve", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.stage({ fail: ["@comvi/core"], attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.match(ws.npmCalls(), /^stage publish \S+comvi-react-0\.5\.0\.tgz/m);
  assert.match(
    result.summary,
    /\| `@comvi\/core@0\.5\.0` \| FAILED: npm stage publish failed \(exit 1\): E503 503 Service Unavailable/,
  );
  assert.match(result.summary, /\| `@comvi\/react@0\.5\.0` \| staged \| `[0-9a-f-]{36}` \|/);
  assert.match(result.summary, /Do not approve anything on npm/);
  assert.doesNotMatch(result.summary, /npm stage approve/);
});

const stageCalls = (ws, name) =>
  ws
    .npmCalls()
    .split("\n")
    .filter((line) => line.startsWith("stage publish") && line.includes(`comvi-${name}-0.5.0.tgz`))
    .length;

test("stage: a transparency-log error twice then success — retried, staged, exit 0", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.stage({ tlog: ["@comvi/core:2"], attempt: 1 });
  assert.equal(result.status, 0, result.log);
  assert.equal(stageCalls(ws, "core"), 3);
  assert.equal(stageCalls(ws, "react"), 1);
  assert.match(result.summary, /\| `@comvi\/core@0\.5\.0` \| staged \| `[0-9a-f-]{36}` \|/);
  assert.match(result.stderr, /@comvi\/core: TLOG_CREATE_ENTRY_ERROR \(attempt 2 of 4\)/);
  assert.match(result.summary, /npm stage approve/);
});

test("stage: a transparency-log error that does not clear — 4 attempts, exit 1, the rest staged, nothing to approve", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.stage({ tlog: ["@comvi/core:99"], attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.equal(stageCalls(ws, "core"), 4);
  assert.equal(stageCalls(ws, "react"), 1);
  assert.match(
    result.summary,
    /\| `@comvi\/core@0\.5\.0` \| FAILED: npm stage publish failed \(exit 1\): TLOG_CREATE_ENTRY_ERROR .*after 4 attempts/,
  );
  assert.match(result.summary, /Do not approve anything on npm/);
  assert.doesNotMatch(result.summary, /npm stage approve/);
});

test("stage: a transparency-log error then another run's stage (E409) on attempt 1 fails — the retry does not make it ours", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ fail: ["@comvi/react"], attempt: 1 }).status, 1); // stages core
  const before = stageCalls(ws, "core");
  const result = ws.stage({ tlog: ["@comvi/core:1"], attempt: 1 });
  assert.equal(result.status, 1, result.log);
  assert.equal(stageCalls(ws, "core") - before, 2);
  assert.match(result.summary, /\| `@comvi\/core@0\.5\.0` \| FAILED: E409 .*another run staged it/);
  assert.doesNotMatch(result.summary, /npm stage approve/);
});

test("stage: a transparency-log error then E409 on a re-run (attempt 2) is an earlier stage, UNVERIFIED", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ fail: ["@comvi/react"], attempt: 1 }).status, 1);
  const result = ws.stage({ tlog: ["@comvi/core:1"], attempt: 2 });
  assert.equal(result.status, 0, result.log);
  assert.match(result.summary, /\| `@comvi\/core@0\.5\.0` \| UNVERIFIED/);
});

test("stage: COMVI_STAGE_BUDGET_MS bounds the step — a hung upload is killed at the budget, the rest is 'not attempted', the summary is written and nothing is to approve", (t) => {
  const ws = releaseWorkspace(t);
  const started = Date.now();
  const result = ws.stage({
    stageHang: ["@comvi/core"],
    env: { COMVI_STAGE_BUDGET_MS: "4000" },
    attempt: 1,
  });
  const took = Date.now() - started;
  assert.equal(result.status, 1, result.log);
  assert.ok(took < 4000 + 3000, `the step took ${took} ms for a 4000 ms budget`);
  assert.equal(stageCalls(ws, "core"), 1);
  assert.equal(stageCalls(ws, "react"), 0, "react's upload was never started");
  assert.match(result.summary, /\| `@comvi\/core@0\.5\.0` \| FAILED: .*did not finish/);
  assert.match(result.summary, /\| `@comvi\/react@0\.5\.0` \| FAILED: .*not attempted/);
  assert.match(result.summary, /Do not approve anything on npm/);
  assert.doesNotMatch(result.summary, /npm stage approve/);
});

test("stage: COMVI_STAGE_RETRY_MS=abc is refused before anything is staged", (t) => {
  const ws = releaseWorkspace(t);
  const result = ws.stage({ env: { COMVI_STAGE_RETRY_MS: "abc" }, attempt: 1 });
  assert.notEqual(result.status, 0, result.log);
  assert.match(
    result.stderr,
    /COMVI_STAGE_RETRY_MS must be a positive whole number of milliseconds, got "abc"/,
  );
  assert.doesNotMatch(ws.npmCalls(), /^stage publish/m);
});

test("stage: on attempt 1 a version another run staged is a hard failure; the re-run (attempt 2) of a partial stage lists it as UNVERIFIED, with its shasum to check", (t) => {
  const ws = releaseWorkspace(t);
  // Attempt 1: react 503s, core is staged.
  assert.equal(ws.stage({ fail: ["@comvi/react"], attempt: 1 }).status, 1);
  // A fresh run (attempt 1 again) meets core's stage: another run's.
  const fresh = ws.stage({ attempt: 1 });
  assert.equal(fresh.status, 1, fresh.log);
  assert.match(
    fresh.summary,
    /\| `@comvi\/core@0\.5\.0` \| FAILED: E409 409 Conflict .*another run staged it/,
  );
  assert.doesNotMatch(fresh.summary, /npm stage approve/);

  const ws2 = releaseWorkspace(t);
  assert.equal(ws2.stage({ fail: ["@comvi/react"], attempt: 1 }).status, 1);
  const rerun = ws2.stage({ attempt: 2 });
  assert.equal(rerun.status, 0, rerun.log);
  assert.match(
    rerun.summary,
    new RegExp(
      `\\| \`@comvi/core@0\\.5\\.0\` \\| UNVERIFIED: npm already holds a stage of this version[^|]*\\| - \\| \`${ws2.shasum("core")}\` \\|`,
    ),
  );
  assert.ok(rerun.summary.includes(`- \`@comvi/core@0.5.0\`: shasum \`${ws2.shasum("core")}\``));
  assert.match(rerun.summary, /\*\*1 stage\(s\) UNVERIFIED\.\*\*/);
  assert.match(rerun.summary, /\| `@comvi\/react@0\.5\.0` \| staged \| `[0-9a-f-]{36}` \|/);
  assert.match(rerun.summary, /npm stage approve [0-9a-f-]{36} {3}# @comvi\/react@0\.5\.0/);
});

test("promote: every stage approved — `next` moves, the staging tag goes, and promote uploads nothing", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ tagging: false, tag: "next", attempt: 1 }).status, 0);
  ws.approve();
  const before = ws.npmCalls().length;
  const result = ws.promote({ tagging: false, tag: "next", attempt: 1 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.published, "true");
  for (const p of ["core", "react"])
    assert.deepEqual(ws.distTags(p), { latest: "0.4.1", next: "0.5.0" });
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^stage /m);
  assert.match(
    result.log,
    /@comvi\/core@0\.5\.0\s+on npm\s+on next\s+visible, bytes match; next moved/,
  );
});

test("promote: a staging tag npm will not remove fails the run after `latest` moved — no published output (so no GitHub Release); re-running promote finishes the cleanup", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ attempt: 1 }).status, 0);
  ws.approve();
  const result = ws.promote({ attempt: 1, failRm: ["@comvi/react"] });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.equal(result.outputs.publishedPackages, "[]");
  // The main tags moved; react's staging tag is still there, and npm was asked again.
  assert.deepEqual(ws.distTags("core"), { latest: "0.5.0" });
  assert.deepEqual(ws.distTags("react"), { latest: "0.5.0", [ws.staging]: "0.5.0" });
  assert.match(
    result.log,
    new RegExp(`@comvi/react@0\\.5\\.0 .*latest moved; ${ws.staging} NOT removed`),
  );
  assert.match(
    result.stderr,
    new RegExp(
      `\`latest\` moved, but staging dist-tags are still on npm: @comvi/react ${ws.staging}\\. ` +
        "Use 'Re-run failed jobs' on this run to finish the cleanup; the GitHub Release waits for it\\.",
    ),
  );

  // 'Re-run failed jobs': nothing moves twice, the staging tag goes, the release is published.
  const before = ws.npmCalls().length;
  const retry = ws.promote({ attempt: 2 });
  assert.equal(retry.status, 0, retry.log);
  assert.equal(retry.outputs.published, "true");
  assert.equal(retry.outputs.publishedPackages, FULL_SET);
  assert.deepEqual(ws.distTags("react"), { latest: "0.5.0" });
  const calls = ws.npmCalls().slice(before);
  assert.doesNotMatch(calls, /^dist-tag add/m);
  assert.deepEqual(calls.match(/^dist-tag rm .*$/gm), [`dist-tag rm @comvi/react ${ws.staging}`]);
  assert.equal(ws.remoteTags()["v0.5.0"], ws.head);
});

test("promote: a failed staging-tag removal whose re-read gets a 404 counts the tag as still there — exit 1, no published output", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ attempt: 1 }).status, 0);
  ws.approve();
  const result = ws.promote({
    attempt: 1,
    failRm: ["@comvi/react"],
    env: { FAKE_NPM_TAGS_404_AFTER_RM: "@comvi/react" },
  });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.match(result.log, new RegExp(`${ws.staging} NOT removed`));
  assert.match(result.stderr, /staging dist-tags are still on npm: @comvi\/react /);
});

test("promote: on attempt 1 it promotes and git-tags versions npm shows untagged (they are this run's approved stages)", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ attempt: 1 }).status, 0);
  ws.approve();
  const result = ws.promote({ attempt: 1 });
  assert.equal(result.status, 0, result.log);
  assert.equal(result.outputs.publishedPackages, FULL_SET);
  assert.deepEqual(ws.remoteTags(), {
    "@comvi/core@0.5.0": ws.head,
    "@comvi/react@0.5.0": ws.head,
    "v0.5.0": ws.head,
  });
});

test("promote: one stage not approved — the table names it, exit 1, no dist-tag moves, no release tag", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ tagging: false, tag: "next", attempt: 1 }).status, 0);
  ws.approve({ only: ["@comvi/core"] });
  const before = ws.npmCalls().length;
  const result = ws.promote({ tagging: false, tag: "next", visibleWaitMs: MISSING_WAIT_MS });
  assert.equal(result.status, 1, result.log);
  assert.equal(result.outputs.published, "false");
  assert.match(result.log, /@comvi\/core@0\.5\.0\s+on npm\s+NOT on next\s+visible, bytes match/);
  assert.match(
    result.log,
    /@comvi\/react@0\.5\.0\s+MISSING\s+NOT on next\s+not visible: approve its stage on npm/,
  );
  assert.match(
    result.stderr,
    /the release is INCOMPLETE: 1 candidate\(s\) not visible on npm, and `next` did not move/,
  );
  assert.doesNotMatch(ws.npmCalls().slice(before), /^dist-tag /m);
  assert.equal(ws.distTags("core").next, undefined);
  assert.equal(ws.distTags("core")[ws.staging], "0.5.0");

  // The owner approves react and re-runs the job: it completes.
  ws.approve();
  const retry = ws.promote({ tagging: false, tag: "next", attempt: 2 });
  assert.equal(retry.status, 0, retry.log);
  assert.deepEqual(ws.distTags("react"), { latest: "0.4.1", next: "0.5.0" });
});

test("promote: an approved version with other bytes than the candidate's is refused, nothing moved", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ tagging: false, tag: "next", attempt: 1 }).status, 0);
  ws.approve();
  const theirs = ws.integrity("react");
  ws.repack("rebuilt after approval");
  const result = ws.promote({ tagging: false, tag: "next", attempt: 2 });
  assert.equal(result.status, 1, result.log);
  assert.match(result.log, /@comvi\/react@0\.5\.0\s+on npm\s+NOT on next\s+visible, BYTES DIFFER/);
  assert.ok(
    result.stderr.includes(
      `  @comvi/react@0.5.0: expected ${ws.integrity("react")}, found ${theirs}`,
    ),
  );
  assert.doesNotMatch(ws.npmCalls(), /^dist-tag /m);
});

test("promote: no provenance attestation on npm is a warning, and the promotion goes on", (t) => {
  const ws = releaseWorkspace(t);
  assert.equal(ws.stage({ tagging: false, tag: "next" }).status, 0);
  ws.approve();
  ws.patch("react", (pkg) => {
    pkg.noAttestations = true;
  });
  const result = ws.promote({ tagging: false, tag: "next" });
  assert.equal(result.status, 0, result.log);
  assert.match(
    result.stderr,
    /warning: npm shows no provenance attestation for @comvi\/react@0\.5\.0 \(dist\.attestations\)/,
  );
  assert.doesNotMatch(result.stderr, /attestation for @comvi\/core/);
  assert.equal(ws.distTags("react").next, "0.5.0");
});
