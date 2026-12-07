#!/usr/bin/env node
/**
 * `pnpm test:release`: every gate a release runs, in order, in the foreground, stopping at the
 * first failure. The build comes first (every later gate reads the `dist` it made); the
 * test-app stands run on the Node of this run AND on Node 22 (the floor stands that prove
 * `@comvi/nuxt`'s lower peer range on its lower Node).
 *
 *   pnpm test:release --node22 <dir with node 22's bin> --www <the www app's directory>
 *     (or COMVI_NODE22=<dir>, COMVI_WWW=<dir>; the www app's `dist` must be built)
 *   pnpm test:release --list                              (print the plan, run nothing)
 *   pnpm test:release --keep-going …                      (run every step, list the failures)
 *
 * Every root script that checks something by its name (RELEASE_NET: `check:*`, `test:*`,
 * `audit:*`, `docs:*`, `examples:*`, `extension:*`, `typegen:*`, `bundler-matrix`, `perf`,
 * `mutation`) is either a gate here or in NOT_RELEASE_GATES with the reason
 * (scripts/release-gates.test.mjs). Every step runs with `TURBO_FORCE=true`: a gate never passes
 * on a result turbo replays from its cache.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { floorStands } from "./test-apps-smoke/run.mjs";
import { isMain } from "../tooling/is-main.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The gates, in the order they run. `args` are passed to the script. */
export const GATES = [
  { script: "build" },
  { script: "lint" },
  { script: "typecheck" },
  { script: "format:check" },
  // Every package's unit suites and `test:types` (`turbo run test`).
  { script: "test:commit" },
  // The release tooling's own tests, among them the mutation registry (no stale entry), the
  // engines floor, the release workflow and the gates' self-tests.
  { script: "test:release-tools" },
  { script: "check:export-names" },
  { script: "check:dts-internal-refs" },
  { script: "audit:package-contracts" },
  // `pnpm audit --prod` over the workspace, the published packages' paths only (read-only; it
  // asks the npm registry's advisory database, so it needs the network).
  { script: "audit:published" },
  // The examples' catalogs are real copies of one source: `--check` compares, writes nothing
  // (CI runs the same).
  { script: "examples:sync-locales", args: ["--check"] },
  { script: "check:publint" },
  { script: "check:types-exports" },
  { script: "check:inlined-version" },
  { script: "check:node-entries" },
  { script: "size" },
  { script: "bundler-matrix" },
  { script: "check:snippets" },
  { script: "check:snippets:types" },
  // The Next README's Setup, executed on Next 16 with Cache Components.
  { script: "check:next-readme-setup" },
  // The www app's build (`--www <dir>`): every comvi.io/docs link of the READMEs is a page.
  { script: "check:readme-links", www: "dist" },
  // No README, MIGRATION, changeset or current release notes says what a later release keeps.
  { script: "check:public-wording" },
  // The www app's guides (`--www <dir>`): their snippets against these packages.
  { script: "check:snippets:content", www: "root" },
  { script: "check:strict-consumer" },
  { script: "typegen:e2e" },
  { script: "check:types-bench" },
  { script: "check:types-ide" },
  // The extension's own release checks.
  { script: "extension:test" },
  // Vue's browser suite (a package script, not a root one).
  { script: "test:e2e", filter: "@comvi/vue" },
  { script: "test-apps:smoke" },
];

/** After the stands: the examples in both modes (local catalogs, then the CDN). */
export const LAST = { script: "examples:e2e:all" };

/**
 * Then, the last gate, on the two reports the examples just wrote: every package they tested is
 * installed by an example or listed in `BROWSER_UNCOVERED`, and no entry there is stale (the
 * check the Release workflow's `verify` runs before it publishes).
 */
export const COVERAGE = { script: "check:browser-coverage" };

/** The root scripts that check something by their name: each is a gate or says why not. */
export const RELEASE_NET =
  /^(?:(?:check|test|audit|docs|examples|extension|typegen):.+|bundler-matrix|perf|mutation)$/;

/** Root scripts named like a gate that are not one, and why. */
export const NOT_RELEASE_GATES = {
  "test:release": "this aggregate itself",
  "test:pr": "a subset of this aggregate (test:commit and build), for a pull request's local check",
  "test:watch": "an interactive watch mode, not a check",
  "test:coverage": "coverage reports for reading; no threshold gates on it",
  "test:nightly": "the nightly coverage run (test:coverage), not a release check",
  "docs:quickstart":
    "scaffolds every framework's project with its own creator from the npm registry (network) and runs the www quick starts: run before a docs deploy, not a check of this commit alone",
  "examples:verify":
    "installs, builds and typechecks each example from the local tarballs: examples:e2e:all (the last gate) does the same install and builds, then opens every app",
  "examples:e2e": "the local-catalog half of examples:e2e:all, the last gate, which runs it first",
  "examples:use-tag": "rewrites the examples' Comvi version tag: a writer, not a check",
  "extension:build": "builds the Chrome extension, which extension:test (a gate) builds too",
  "extension:gate-e":
    "the Chrome extension's browser suite against framework apps: the extension ships on its own release (Chrome Web Store), not with the npm packages",
  "extension:release":
    "the Chrome extension's own release check and zip: it ships on its own release, not with the npm packages",
  perf: "a timing bench for reading (RELEASING.md, before the cut): timings are not gated",
  mutation:
    "the mutation campaign (Stryker): hours of work, run between releases; its registry's staleness is gated in test:release-tools",
};

/**
 * The steps to run. `node22`: the directory of Node 22's `bin`, put first on PATH for the
 * floor stands that need it; without one the plan refuses (a skipped floor is no gate).
 */
export function plan({ node22, www } = {}) {
  if (!node22)
    throw new Error(
      "test:release needs Node 22 for the floor stands: pass --node22 <dir of its bin> or set COMVI_NODE22",
    );
  if (!www)
    throw new Error(
      "test:release needs the www app (its README links and guides): pass --www <dir> or set COMVI_WWW",
    );
  const floors = floorStands();
  const steps = GATES.map(({ www: needs, ...g }) => ({
    ...g,
    args: [...(g.args ?? []), ...(needs === "dist" ? [path.join(www, "dist")] : [])],
    node: "current",
    env: needs === "root" ? { WWW_ROOT: www } : {},
  }));
  steps.push({
    script: "test-apps:smoke",
    args: ["--only", floors.current.join(",")],
    node: "current",
    env: {},
  });
  steps.push({
    script: "test-apps:smoke",
    args: ["--only", floors.node22.join(",")],
    node: "22",
    env: { PATH: `${node22}${path.delimiter}${process.env.PATH ?? ""}` },
  });
  steps.push({ ...LAST, args: [], node: "current", env: {} });
  steps.push({ ...COVERAGE, args: [], node: "current", env: {} });
  return steps;
}

/**
 * The command of a step: `pnpm run <script>`, except on Node 22. pnpm checks the root's
 * `engines` before it runs a root script (`engine-strict`), and the root's range
 * (`^22.22.1 || …`, for the development tools) is not the published packages' (`>=22`): the
 * floor stands prove the packages on an older Node 22, so their script runs with `node` itself.
 */
export function commandOf(s) {
  if (s.node === "22") {
    const [bin, ...rest] = ROOT_SCRIPTS[s.script].split(" ");
    if (bin !== "node") throw new Error(`${s.script}: a Node 22 step must be a node script`);
    return ["node", [...rest, ...s.args]];
  }
  return ["pnpm", [...(s.filter ? ["--filter", s.filter] : []), "run", s.script, ...s.args]];
}

/**
 * The environment of a step. On Node 22 it is the shell's, without what `pnpm run` exported from
 * this repo's config as `npm_config_*` (`engine-strict=true` above all): a floor stand installs
 * as an app does, and a dependency whose `engines` asks for a newer 22.x is a warning there, not
 * a stopped install.
 */
export function envOf(s, base = process.env) {
  const env = { ...base, ...s.env, TURBO_FORCE: "true" };
  if (s.node === "22")
    for (const name of Object.keys(env)) if (/^(npm|pnpm)_config_/i.test(name)) delete env[name];
  return env;
}

const ROOT_SCRIPTS = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts;

function main(argv) {
  const at = argv.indexOf("--node22");
  const node22 = at >= 0 ? argv[at + 1] : process.env.COMVI_NODE22;
  const w = argv.indexOf("--www");
  const www = w >= 0 ? argv[w + 1] : process.env.COMVI_WWW;
  const steps = plan({ node22, www });
  if (argv.includes("--list")) {
    for (const s of steps)
      console.log(`${s.script} ${s.args.join(" ")}${s.node === "22" ? "  (Node 22)" : ""}`);
    return;
  }
  // `--keep-going`: run every step and list the failed ones at the end (exit 1 if any).
  const keepGoing = argv.includes("--keep-going");
  const failed = [];
  for (const [i, s] of steps.entries()) {
    const label =
      `[${i + 1}/${steps.length}] pnpm ${s.filter ? `--filter ${s.filter} ` : ""}${s.script} ${s.args.join(" ")}`.trim();
    console.log(`\n=== ${label}${s.node === "22" ? " on Node 22" : ""}`);
    // No `--`: pnpm hands it to the script as an argument of its own.
    const [cmd, args] = commandOf(s);
    const r = spawnSync(cmd, args, {
      cwd: ROOT,
      stdio: "inherit",
      env: envOf(s),
    });
    if (r.status !== 0) {
      console.error(`\ntest:release: FAILED at ${label} (exit ${r.status})`);
      if (!keepGoing) process.exit(1);
      failed.push(label);
    }
  }
  if (failed.length) {
    console.error(`\ntest:release: ${failed.length} step(s) failed:\n${failed.join("\n")}`);
    process.exit(1);
  }
  console.log(`\ntest:release: all ${steps.length} steps passed`);
}

if (isMain(import.meta.url)) main(process.argv.slice(2));
