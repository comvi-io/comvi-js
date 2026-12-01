#!/usr/bin/env node
/**
 * `pnpm test:release`: every gate a release runs, in order, in the foreground, stopping at the
 * first failure. The build comes first (every later gate reads the `dist` it made); the
 * test-app stands run on the Node of this run AND on Node 22 (the floor stands that prove
 * `@comvi/nuxt`'s lower peer range on its lower Node).
 *
 *   pnpm test:release --node22 <dir with node 22's bin>   (or COMVI_NODE22=<dir>)
 *   pnpm test:release --list                              (print the plan, run nothing)
 *
 * Every root `check:*`, `test:*` and `audit:*` script is either a gate here or in
 * NOT_RELEASE_GATES with the reason (scripts/release-gates.test.mjs).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { floorStands } from "./test-apps-smoke/run.mjs";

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
  { script: "check:publint" },
  { script: "check:types-exports" },
  { script: "check:inlined-version" },
  { script: "check:node-entries" },
  { script: "size" },
  { script: "bundler-matrix" },
  { script: "check:snippets" },
  { script: "check:snippets:types" },
  { script: "check:readme-links" },
  { script: "check:strict-consumer" },
  { script: "typegen:e2e" },
  { script: "check:types-bench" },
  { script: "check:types-ide" },
  // The extension's own release checks.
  { script: "extension:test" },
  { script: "test-apps:smoke" },
];

/** Root scripts named like a gate that are not one, and why. */
export const NOT_RELEASE_GATES = {
  "test:release": "this aggregate itself",
  "test:pr": "a subset of this aggregate (test:commit and build), for a pull request's local check",
  "test:watch": "an interactive watch mode, not a check",
  "test:coverage": "coverage reports for reading; no threshold gates on it",
  "test:nightly": "the nightly coverage run (test:coverage), not a release check",
  "audit:published":
    "reads what npm serves AFTER a publish (RELEASING.md, After GA); there is nothing to read before",
  "check:snippets:content":
    "reads the www app's guides (WWW_ROOT): it gates the website's repository, not this one",
};

/**
 * The steps to run. `node22`: the directory of Node 22's `bin`, put first on PATH for the
 * floor stands that need it; without one the plan refuses (a skipped floor is no gate).
 */
export function plan({ node22 } = {}) {
  if (!node22)
    throw new Error(
      "test:release needs Node 22 for the floor stands: pass --node22 <dir of its bin> or set COMVI_NODE22",
    );
  const floors = floorStands();
  const steps = GATES.map((g) => ({ ...g, args: g.args ?? [], node: "current", env: {} }));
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
  return steps;
}

function main(argv) {
  const at = argv.indexOf("--node22");
  const node22 = at >= 0 ? argv[at + 1] : process.env.COMVI_NODE22;
  const steps = plan({ node22 });
  if (argv.includes("--list")) {
    for (const s of steps)
      console.log(`${s.script} ${s.args.join(" ")}${s.node === "22" ? "  (Node 22)" : ""}`);
    return;
  }
  for (const [i, s] of steps.entries()) {
    const label = `[${i + 1}/${steps.length}] pnpm ${s.script} ${s.args.join(" ")}`.trim();
    console.log(`\n=== ${label}${s.node === "22" ? " on Node 22" : ""}`);
    // No `--`: pnpm hands it to the script as an argument of its own.
    const r = spawnSync("pnpm", ["run", s.script, ...s.args], {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, ...s.env },
    });
    if (r.status !== 0) {
      console.error(`\ntest:release: FAILED at ${label} (exit ${r.status})`);
      process.exit(1);
    }
  }
  console.log(`\ntest:release: all ${steps.length} steps passed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
