#!/usr/bin/env node
/**
 * The version matrix (`.github/workflows/version-matrix.yml`, weekly and on demand): the example
 * apps on the edges of the supported peer ranges, installed from the packed tarballs of this
 * commit. Unit tests run against one version of each framework; the bugs a real app on another
 * version hits (the Vite plugin failing to load on Vite 5 and 6, withComvi() on TypeScript 7,
 * silent development reports on a SvelteKit dev server) show only here.
 *
 *   node scripts/version-matrix/run.mjs [--only vite,next,nuxt,sveltekit] [--case <id>]
 *                                       [--no-build] [--dir <parent dir>]
 *
 * 1. `pnpm build` and `pnpm pack:release` (skip with --no-build: the tarballs must then be
 *    newer than every dist);
 * 2. per case (cases.mjs): copy `examples/<app>` to a fresh directory outside the repo (in a new
 *    `comvi-version-matrix-*` directory of the run, inside `--dir` when given), pin the
 *    case's versions, serve the whole `@comvi` scope from a candidate registry of the tarballs,
 *    install without a lockfile, and refuse to continue unless every `@comvi` resolution carries
 *    the tarball's own sha512;
 * 3. run the case's check, and record what was installed.
 *
 * Every case runs even after one fails. The table goes to stdout and, in a workflow, to
 * `$GITHUB_STEP_SUMMARY`. Exit 1 when any case failed.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import {
  REPO_ROOT,
  assertTarballsFresh,
  cleanTarballs,
  tarballFor,
  workspacePackages,
} from "../docs-snippets/link-sdk.mjs";
import { scopeRegistryLine, startCandidateRegistry } from "../examples-e2e/candidate-registry.mjs";
import { DEV_SSR, devCommand, devSsrVerdict, freePort } from "../examples-e2e/lib.mjs";
import {
  assertLocalResolutions,
  copyTree,
  declaredComviDeps,
  isolatedCache,
  tempInstallEnv,
  withOverrides,
} from "../examples-verify.mjs";
import { isMain } from "../../tooling/is-main.mjs";
import { CASES, GROUPS, reportedPackages, typesFile, variantEdits } from "./cases.mjs";

/**
 * pnpm's own peer defaults, as an app created on these versions today gets them: an old
 * framework's tree has unmet peers on today's registry that strict peers would refuse.
 */
const NPMRC = ["ignore-workspace=true", "node-linker=hoisted", ""].join("\n");

const QUIET_ENV = {
  CI: "1",
  DO_NOT_TRACK: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  NUXT_TELEMETRY_DISABLED: "1",
};

export function parseArgs(argv) {
  const options = { only: GROUPS, ids: null, build: true, dir: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--only") options.only = argv[++i].split(",");
    else if (arg === "--case") options.ids = argv[++i].split(",");
    else if (arg === "--no-build") options.build = false;
    else if (arg === "--dir") options.dir = path.resolve(argv[++i]);
    else throw new Error(`unknown argument ${arg}`);
  }
  for (const group of options.only)
    if (!GROUPS.includes(group)) throw new Error(`no group ${group}; groups: ${GROUPS.join(", ")}`);
  return options;
}

export function selectCases({ only, ids }) {
  const picked = CASES.filter((c) => only.includes(c.group) && (!ids || ids.includes(c.id)));
  if (ids) {
    const unknown = ids.filter((id) => !CASES.some((c) => c.id === id));
    if (unknown.length) throw new Error(`no case ${unknown.join(", ")}`);
  }
  if (picked.length === 0) throw new Error("no case selected");
  return picked;
}

/**
 * Run to completion, output appended to `log`; the exit status. Asynchronous on purpose: the
 * candidate registry answers from this process, so a blocking spawn would hang the install.
 */
function run(command, args, { cwd, env, log }) {
  fs.appendFileSync(log, `\n$ ${command} ${args.join(" ")}  (in ${cwd})\n`);
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env });
    child.stdout.on("data", (chunk) => fs.appendFileSync(log, chunk));
    child.stderr.on("data", (chunk) => fs.appendFileSync(log, chunk));
    child.on("error", (error) => {
      fs.appendFileSync(log, `${error.stack}\n`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

function tail(file, lines = 60) {
  return fs.readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
}

function installedVersion(dir, name) {
  const manifest = path.join(dir, "node_modules", name, "package.json");
  return fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")).version : null;
}

/** Write the copy's manifest: the case's pins over the example's own, every `@comvi` overridden. */
export function caseManifest(source, testCase, packages) {
  const pin = (deps) =>
    Object.fromEntries(
      Object.entries(deps ?? {})
        .filter(([name]) => !(testCase.variant?.dropDevDependencies ?? []).includes(name))
        .map(([name, spec]) => [name, testCase.pins[name] ?? spec]),
    );
  const dependencies = pin(source.dependencies);
  const devDependencies = pin(source.devDependencies);
  // A pin the example does not declare (`@nuxt/schema`) becomes a dependency of its own.
  for (const [name, spec] of Object.entries(testCase.pins))
    if (!(name in dependencies) && !(name in devDependencies)) dependencies[name] = spec;
  return withOverrides(
    {
      name: `comvi-version-matrix-${testCase.id}`,
      version: "0.0.0",
      private: true,
      type: source.type ?? "module",
      scripts: source.scripts,
      dependencies,
      devDependencies,
    },
    packages,
  );
}

function prepare(testCase, dir, registryUrl, packages) {
  const from = path.join(REPO_ROOT, "examples", testCase.example);
  fs.rmSync(dir, { recursive: true, force: true });
  copyTree(from, dir);
  const edits = variantEdits(testCase.variant, (file) =>
    fs.readFileSync(path.join(dir, file), "utf8"),
  );
  for (const [file, text] of Object.entries(edits)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  const source = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const manifest = caseManifest(source, testCase, packages);
  fs.writeFileSync(path.join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(
    path.join(dir, ".npmrc"),
    NPMRC + isolatedCache(dir) + scopeRegistryLine(registryUrl),
  );
  return manifest;
}

/** GET `pathname` on 127.0.0.1:`port`: `{ status, body }`. */
function get(port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: pathname }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
    req.setTimeout(60_000, () => req.destroy(new Error(`GET ${pathname} timed out`)));
  });
}

/** `vite dev` of the copy, one GET, the verdict on the answer and the server's output. */
async function devSsr(dir, env, log) {
  const port = await freePort();
  const { command, args } = devCommand("sveltekit", { dir, port });
  fs.appendFileSync(log, `\n$ ${command} ${args.join(" ")}\n`);
  // Its own process group: stopped by its PID (the group of the child this run started).
  const child = spawn(command, args, { cwd: dir, env, detached: true });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  let exited = null;
  child.on("exit", (code) => (exited = code ?? 1));
  try {
    const deadline = Date.now() + 120_000;
    let answer = null;
    while (Date.now() < deadline && exited === null) {
      try {
        answer = await get(port, DEV_SSR.path);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    if (!answer)
      return {
        status: "fail",
        message:
          exited === null
            ? "the dev server did not answer within 120 s"
            : `the dev server exited ${exited}`,
      };
    // The report is printed while the page renders; give the stream a moment to arrive.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return devSsrVerdict(answer.status, answer.body, output);
  } finally {
    if (exited === null) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        // already gone
      }
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            // already gone
          }
          resolve();
        }, 5000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    fs.appendFileSync(log, output);
  }
}

/** Run `build` (its exit status) in the copy `dir`, then hold the case's check to what it wrote. */
export async function buildVerdict(testCase, dir, build) {
  const file = typesFile(testCase);
  const types = path.join(dir, file);
  // A declaration a local build left in the example was copied too: gone before the build, so
  // only one the build writes can pass.
  if (testCase.check === "build-types") fs.rmSync(types, { force: true });
  if (await build()) return { status: "fail", message: "build failed" };
  if (testCase.check === "build-types") {
    if (!fs.existsSync(types)) return { status: "fail", message: `the build wrote no ${file}` };
    if (!fs.readFileSync(types, "utf8").includes('"greeting.hello"'))
      return { status: "fail", message: `${file} names no "greeting.hello"` };
  }
  return { status: "pass" };
}

/** `p`'s real path, through the nearest ancestor that exists for one that does not yet. */
function realPath(p) {
  const rest = [];
  let at = path.resolve(p);
  while (!fs.existsSync(at)) {
    rest.unshift(path.basename(at));
    at = path.dirname(at);
  }
  return path.join(fs.realpathSync(at), ...rest);
}

/**
 * Where a run directory must not go: the checkout (and, in a linked worktree, the main one),
 * where Node would resolve a case's undeclared packages from the repository's `node_modules`,
 * and every example a case copies, which would copy into itself.
 */
function protectedRoots() {
  const roots = [REPO_ROOT, ...CASES.map((c) => path.join(REPO_ROOT, "examples", c.example))];
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  if (common.status === 0) roots.push(path.dirname(common.stdout.trim()));
  return roots;
}

/**
 * The directory the run's cases go in: a new one inside `--dir` (created if missing) or the
 * system's temporary directory. Each case replaces `<work dir>/<case id>`, so the work dir is
 * never one the run did not create. A parent inside one of `roots` (by real path) is refused
 * before anything is created.
 */
export function workDirFor({ dir }, roots = protectedRoots()) {
  const parent = realPath(dir ?? os.tmpdir());
  for (const root of roots.map(realPath)) {
    const rel = path.relative(root, parent);
    if (rel === "" || !(rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)))
      throw new Error(
        `--dir ${parent} is inside ${root}: Node would resolve the case's packages from there (or copy an example into itself); pass a directory outside the checkout`,
      );
  }
  fs.mkdirSync(parent, { recursive: true });
  return fs.mkdtempSync(path.join(parent, "comvi-version-matrix-"));
}

async function runCase(testCase, { workDir, registryUrl, packages }) {
  const dir = path.join(workDir, testCase.id);
  const log = path.join(workDir, `${testCase.id}.log`);
  fs.writeFileSync(log, "");
  const env = tempInstallEnv(process.env, QUIET_ENV);
  const result = { id: testCase.id, check: testCase.check, dir, log, installed: {} };
  const fail = (message) => Object.assign(result, { status: "fail", message });
  try {
    const manifest = prepare(testCase, dir, registryUrl, packages);
    const install = ["install", "--no-frozen-lockfile", "--ignore-workspace"];
    if (await run("pnpm", install, { cwd: dir, env, log })) return fail("install failed");
    assertLocalResolutions(
      fs.readFileSync(path.join(dir, "pnpm-lock.yaml"), "utf8"),
      declaredComviDeps(manifest),
      { installDir: dir, packages },
    );
    for (const name of reportedPackages(testCase))
      result.installed[name] = installedVersion(dir, name) ?? "not installed";

    if (testCase.check === "dev-ssr") {
      const verdict = await devSsr(dir, env, log);
      return verdict.status === "pass"
        ? Object.assign(result, { status: "pass" })
        : fail(verdict.message);
    }
    const verdict = await buildVerdict(testCase, dir, () =>
      run("pnpm", ["run", "build"], { cwd: dir, env, log }),
    );
    return verdict.status === "pass"
      ? Object.assign(result, { status: "pass" })
      : fail(verdict.message);
  } catch (error) {
    fs.appendFileSync(log, `${error.stack}\n`);
    return fail(error.message.split("\n")[0]);
  }
}

export function renderSummary(results, { node = process.version } = {}) {
  const rows = results.map((r) => {
    const installed = Object.entries(r.installed)
      .map(([name, version]) => `${name} ${version}`)
      .join(", ");
    const verdict = r.status === "pass" ? "pass" : `**FAIL**: ${r.message}`;
    return `| ${r.id} | ${r.check} | ${verdict} | ${installed || "-"} |`;
  });
  return [
    `### Version matrix (node ${node})`,
    "",
    "| case | check | result | installed |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const cases = selectCases(options);
  if (options.build) {
    for (const script of ["build", "pack:release"]) {
      if (script === "pack:release") cleanTarballs(REPO_ROOT);
      const { status } = spawnSync("pnpm", [script], { cwd: REPO_ROOT, stdio: "inherit" });
      if (status !== 0) throw new Error(`pnpm ${script} exited ${status}`);
    }
  }
  const workspace = workspacePackages(REPO_ROOT);
  assertTarballsFresh(workspace);
  const packages = workspace.map((pkg) => ({ ...pkg, tarball: tarballFor(pkg) }));
  const registry = await startCandidateRegistry(packages.map((pkg) => pkg.tarball));
  const workDir = workDirFor(options);
  const results = [];
  try {
    for (const testCase of cases) {
      const started = Date.now();
      console.log(`version-matrix: ${testCase.id} (${testCase.check}) in ${workDir}`);
      const result = await runCase(testCase, { workDir, registryUrl: registry.url, packages });
      result.seconds = Math.round((Date.now() - started) / 1000);
      results.push(result);
      console.log(
        `version-matrix: ${testCase.id} ${result.status} in ${result.seconds}s${result.message ? `: ${result.message}` : ""}`,
      );
      if (result.status !== "pass")
        console.log(`--- last lines of ${result.log}\n${tail(result.log)}`);
    }
  } finally {
    await registry.close();
  }
  const summary = renderSummary(results);
  console.log(`\n${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (results.some((r) => r.status !== "pass")) process.exit(1);
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(`version-matrix: ${error.stack ?? error.message}`);
    process.exit(1);
  });
}
