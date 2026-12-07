import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  COVERAGE,
  GATES,
  LAST,
  NOT_RELEASE_GATES,
  RELEASE_NET,
  commandOf,
  envOf,
  plan,
} from "./release-gates.mjs";

const scripts = JSON.parse(
  fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).scripts;

test("every check-like root script is a release gate or says why it is not", () => {
  const named = new Set([
    ...GATES.filter((g) => !g.filter).map((g) => g.script),
    LAST.script,
    COVERAGE.script,
    ...Object.keys(NOT_RELEASE_GATES),
  ]);
  const missing = Object.keys(scripts).filter((name) => RELEASE_NET.test(name) && !named.has(name));
  assert.deepEqual(missing, []);
});

test("every gate and every exemption names a script that exists; an exemption has a reason", () => {
  for (const g of GATES.filter((g) => !g.filter))
    assert.ok(scripts[g.script], `no root script ${g.script}`);
  for (const [name, why] of Object.entries(NOT_RELEASE_GATES)) {
    assert.ok(scripts[name], `no root script ${name}`);
    assert.ok(why.length > 20, `${name}: say why`);
  }
});

test("the build runs first: every later gate reads the dist it made", () => {
  assert.equal(GATES[0].script, "build");
});

test("the gates the lots ran by hand are all in it, export names on the fresh dist", () => {
  for (const name of [
    "lint",
    "typecheck",
    "format:check",
    "test:commit",
    "test:release-tools",
    "size",
    "bundler-matrix",
    "check:export-names",
    "check:dts-internal-refs",
    "check:types-bench",
    "check:types-ide",
    "check:snippets",
    "check:snippets:types",
    "check:readme-links",
    "check:snippets:content",
    "check:strict-consumer",
    "typegen:e2e",
    "audit:package-contracts",
    "check:publint",
    "check:types-exports",
    "test-apps:smoke",
  ])
    assert.ok(
      GATES.some((g) => g.script === name),
      name,
    );
  assert.match(scripts["check:export-names"], /--require-dist/);
});

test("the stands run on both Node majors: the default set and every floor stand", () => {
  const steps = plan({ node22: "/opt/node22/bin", www: "/w" });
  const smoke = steps.filter((s) => s.script === "test-apps:smoke");
  assert.ok(
    smoke.some((s) => s.node === "current" && s.args.length === 0),
    "default set on 24",
  );
  const n22 = smoke.find((s) => s.node === "22");
  assert.ok(n22 && n22.args[0] === "--only" && n22.args[1].includes("nuxt-floor"));
  assert.ok(n22.env.PATH.startsWith("/opt/node22/bin"));
});

test("without a Node 22 the plan refuses instead of skipping the floor stands", () => {
  assert.throws(() => plan({ www: "/w" }), /Node 22/);
});

test("the www app's links and guides are gates: they read its build and its root", () => {
  assert.throws(() => plan({ node22: "/n" }), /www app/);
  const steps = plan({ node22: "/n", www: "/w" });
  assert.deepEqual(steps.find((s) => s.script === "check:readme-links").args, ["/w/dist"]);
  assert.equal(steps.find((s) => s.script === "check:snippets:content").env.WWW_ROOT, "/w");
});

test("what the old shell aggregate ran is still in it: node entries, Vue's browser suite, the examples last", () => {
  const steps = plan({ node22: "/n", www: "/w" });
  assert.ok(steps.some((s) => s.script === "check:node-entries"));
  assert.ok(steps.some((s) => s.script === "test:e2e" && s.filter === "@comvi/vue"));
  assert.equal(steps.at(-2).script, "examples:e2e:all");
});

test("the browser coverage of the release workflow's verify runs right after the examples, on their reports", () => {
  const steps = plan({ node22: "/n", www: "/w" });
  assert.deepEqual(
    steps.slice(-2).map((s) => s.script),
    ["examples:e2e:all", "check:browser-coverage"],
  );
  assert.equal(scripts["check:browser-coverage"], "node scripts/publish-candidate.mjs coverage");
  // both modes: the reports it reads are the two runs of examples:e2e:all
  assert.match(
    scripts["examples:e2e:all"],
    /run\.mjs && node scripts\/examples-e2e\/run\.mjs --cdn/,
  );
});

test("the Node 22 stands run their script with node, not through pnpm (pnpm checks the root's engines, which a 22.20 floor does not meet)", () => {
  const root = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const steps = plan({ node22: "/opt/node22/bin", www: "/w" });
  const n22 = steps.find((s) => s.node === "22");
  const [cmd, args] = commandOf(n22);
  assert.equal(cmd, "node");
  assert.deepEqual(args, [...scripts["test-apps:smoke"].split(" ").slice(1), ...n22.args]);
  // the root's engines stay as they are: a floor run never loosens them
  assert.equal(root.engines.node, "^22.22.1 || ^24.0.0 || >=26.0.0");
  // every other step is still `pnpm run <script>`
  const [other, otherArgs] = commandOf(steps.find((s) => s.script === "lint"));
  assert.equal(other, "pnpm");
  assert.deepEqual(otherArgs, ["run", "lint"]);
});

test("the Node 22 stands do not inherit the repo's pnpm config (engine-strict) that pnpm run exports; other steps keep it", () => {
  const steps = plan({ node22: "/opt/node22/bin", www: "/w" });
  const base = { npm_config_engine_strict: "true", pnpm_config_x: "1", PATH: "/bin", HOME: "/h" };
  const n22 = envOf(
    steps.find((s) => s.node === "22"),
    base,
  );
  assert.equal(n22.npm_config_engine_strict, undefined);
  assert.equal(n22.pnpm_config_x, undefined);
  assert.equal(n22.HOME, "/h");
  assert.ok(n22.PATH.startsWith("/opt/node22/bin"));
  assert.equal(
    envOf(
      steps.find((s) => s.script === "lint"),
      base,
    ).npm_config_engine_strict,
    "true",
  );
});

test("the net catches the scripts that check something by name: docs, examples, extension, perf, mutation", () => {
  for (const name of [
    "docs:quickstart",
    "examples:verify",
    "extension:gate-e",
    "perf",
    "mutation",
    "bundler-matrix",
    "typegen:e2e",
  ])
    assert.ok(RELEASE_NET.test(name), name);
});

test("every step runs turbo without its cache, so no replayed result passes a gate", () => {
  for (const s of plan({ node22: "/opt/node22/bin", www: "/w" }))
    assert.equal(envOf(s, {}).TURBO_FORCE, "true", s.script);
});

test("the two read-only checks CI runs are gates: the published-package audit and the catalog sync --check", async () => {
  const { GATES, NOT_RELEASE_GATES } = await import("./release-gates.mjs");
  assert.ok(GATES.some((g) => g.script === "audit:published"));
  assert.ok(
    GATES.some((g) => g.script === "examples:sync-locales" && (g.args ?? []).includes("--check")),
  );
  assert.equal(NOT_RELEASE_GATES["audit:published"], undefined);
});
