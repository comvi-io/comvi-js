/**
 * The branch guard of .github/workflows/release.yml.
 *
 * A dispatch without `rc` is the GA path: it publishes under the npm dist-tag
 * `latest`, pushes tags and creates the GitHub Release, and none of that can be
 * undone. It must run from `main` only. The RC rehearsal (`rc` set) runs from
 * any ref and must keep doing so.
 *
 * The workflow is read as text, by its two-space job layout, the way
 * scripts/examples-e2e/lib.test.mjs reads ci.yml: the repo declares no YAML
 * parser. The guard's own shell is executed, so its verdict is tested and not
 * only its presence.
 *
 * The GA `promote` job is pinned the same way: its steps, and that it asks
 * jsDelivr to purge nothing. So is the staged release: each path stages on
 * npm in one job and promotes in another, both behind the `npm-publish`
 * environment's approval.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { STAGE_RETRY_WINDOW_MS, STAGE_TIMEOUT_MS } from "./publish-candidate.mjs";

const workflow = fs.readFileSync(
  fileURLToPath(new URL("../.github/workflows/release.yml", import.meta.url)),
  "utf8",
);

/** Every job of the workflow: its name, its text, its `if` and its `needs`. */
function readJobs(source) {
  const body = source.slice(source.indexOf("\njobs:\n") + "\njobs:\n".length);
  const jobs = new Map();
  let current = null;
  for (const line of body.split("\n")) {
    const start = /^ {2}([\w-]+):\s*$/.exec(line);
    if (start) {
      current = { name: start[1], lines: [] };
      jobs.set(current.name, current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  for (const job of jobs.values()) {
    job.text = job.lines.join("\n");
    job.if = /^ {4}if: (.+)$/m.exec(job.text)?.[1] ?? "";
    const needs = /^ {4}needs: (.+)$/m.exec(job.text)?.[1] ?? "";
    job.needs = needs
      .replace(/[[\]]/g, "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
  }
  return jobs;
}

/** `name` and every job it waits for, directly or through another job. */
function ancestry(jobs, name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  for (const need of jobs.get(name)?.needs ?? []) ancestry(jobs, need, seen);
  return seen;
}

const jobs = readJobs(workflow);
const GUARD = "ga-guard";
const RC_ROOT = "rc-pack";

function runGuard(ref) {
  const script = /^ {8}run: \|\n((?: {10}.*\n?)+)/m.exec(jobs.get(GUARD)?.text ?? "")?.[1];
  assert.ok(script, `release.yml has no \`${GUARD}\` job with a \`run: |\` step`);
  return spawnSync("bash", ["-eo", "pipefail", "-c", script.replace(/^ {10}/gm, "")], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, GITHUB_REF: ref },
  });
}

test("the workflow has the jobs this file reasons about", () => {
  assert.deepEqual(
    [...jobs.keys()],
    [
      "ci-green",
      "rc-pack",
      "rc-verify",
      "rc-stage",
      "rc-promote",
      GUARD,
      "version",
      "pack",
      "verify",
      "stage",
      "promote",
    ],
  );
});

test("the GA guard on a branch other than main → exit 1 and a message naming the ref", () => {
  const result = runGuard("refs/heads/feat/weight-refactor-0.5");

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /^::error title=GA release refused::.*refs\/heads\/feat\/weight-refactor-0\.5.*refs\/heads\/main/m,
  );
});

test("the GA guard on a tag ref → exit 1", () => {
  const result = runGuard("refs/tags/v0.5.0");

  assert.equal(result.status, 1, result.stdout + result.stderr);
});

test("the GA guard on main → exit 0", () => {
  const result = runGuard("refs/heads/main");

  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("the GA guard runs on every event except a dispatch that sets rc", () => {
  assert.equal(
    jobs.get(GUARD)?.if,
    "github.repository == 'comvi-io/comvi-js' && (github.event_name != 'workflow_dispatch' || inputs.rc == '')",
  );
});

for (const name of ["version", "pack", "verify", "stage", "promote"]) {
  test(`GA job \`${name}\` waits for the guard, so a refused ref skips it`, () => {
    assert.equal(
      ancestry(jobs, name).has(GUARD),
      true,
      `needs of ${name}: ${jobs.get(name)?.needs}`,
    );
  });
}

test("every job that is not behind the GA guard is behind rc-pack, which needs the rc input", () => {
  // `ci-green` is the one other job: read-only, it publishes nothing and gates both paths.
  const unguarded = [...jobs.keys()].filter(
    (name) => name !== GUARD && name !== "ci-green" && !ancestry(jobs, name).has(GUARD),
  );
  assert.match(jobs.get("ci-green").text, /permissions:\n {6}actions: read\n {6}contents: read\n/);

  assert.deepEqual(unguarded, ["rc-pack", "rc-verify", "rc-stage", "rc-promote"]);
  assert.deepEqual(
    unguarded.filter((name) => !ancestry(jobs, name).has(RC_ROOT)),
    [],
  );
  assert.match(
    jobs.get(RC_ROOT).if,
    /github\.event_name == 'workflow_dispatch' && inputs\.rc != ''/,
  );
});

test("the RC jobs do not wait for the GA guard: the rehearsal runs from any ref", () => {
  const behindGuard = ["rc-pack", "rc-verify", "rc-stage", "rc-promote"].filter((name) =>
    ancestry(jobs, name).has(GUARD),
  );

  assert.deepEqual(behindGuard, []);
});

test("the jobs that stage and promote under `latest` also name main in their own condition", () => {
  const latest = [...jobs.values()].filter((job) => /--tag latest\b/.test(job.text));

  assert.deepEqual(
    latest.map((job) => [job.name, job.if]),
    [
      ["stage", "needs.pack.outputs.pending == 'true' && github.ref == 'refs/heads/main'"],
      ["promote", "needs.pack.outputs.pending == 'true' && github.ref == 'refs/heads/main'"],
    ],
  );
});

// ---------------------------------------------------------------------------
// jsDelivr. The extension bakes the workspace `@comvi/editor` version into its
// build and asks the core's devtools handle for exactly that version, so the
// editor file it loads is `https://cdn.jsdelivr.net/npm/@comvi/editor@<exact
// version>/dist/standalone.iife.js`, never `@latest`. jsDelivr caches an exact
// version permanently, and its purge "does not affect exact-version links"
// (README of github.com/jsdelivr/jsdelivr, "Caching" and "Purge cache"). A
// version npm has just published has no edge copy to drop, so the release asks
// jsDelivr for nothing.
// ---------------------------------------------------------------------------

/** The steps of a job, in order: each one's name and its text. */
function readSteps(job) {
  return (job?.text ?? "")
    .split(/^ {6}- name: /m)
    .slice(1)
    .map((text) => ({ name: text.slice(0, text.indexOf("\n")), text }));
}

function readRepoFile(relative) {
  return fs.readFileSync(fileURLToPath(new URL(`../${relative}`, import.meta.url)), "utf8");
}

test("the release workflow sends no request to jsDelivr's purge API", () => {
  assert.deepEqual(workflow.match(/purge\.jsdelivr\.net\S*/g) ?? [], []);
});

test("the GA promote job goes from the promotion straight to the GitHub Release", () => {
  assert.deepEqual(
    readSteps(jobs.get("promote")).map((step) => step.name),
    [
      "Checkout",
      "Setup Node.js",
      "Ensure npm 11.21.0+ for OIDC trusted publishing and dist-tags",
      "Download the candidate (from pack)",
      "Promote the approved versions to latest",
      "Create combined GitHub Release",
    ],
  );
});

// The premise of the two tests above. If the extension ever asks for a version
// alias, a new release reaches users only when jsDelivr's alias cache expires,
// and a purge of that alias belongs in the publish job again.
test("the extension loads the editor at the exact version it was built with, never an alias", () => {
  const config = readRepoFile("apps/chrome-extension/vite.config.ts");
  const detector = readRepoFile("apps/chrome-extension/src/content/detector.ts");

  assert.match(
    config,
    /readFileSync\(resolve\(__dirname, "\.\.\/\.\.\/packages\/editor\/package\.json"\)/,
  );
  assert.match(config, /__COMVI_EDITOR_VERSION__: JSON\.stringify\(editorVersion\)/);
  assert.match(detector, /load\.call\(handle, EDITOR_VERSION\)/);
  assert.doesNotMatch(detector, /load\.call\(handle\)|["']latest["']/);
});

// ---------------------------------------------------------------------------
// The release notes gate. The changesets release PR is opened with
// GITHUB_TOKEN and may get no CI run, so the GA path checks the notes itself,
// in `pack`, before anything is built or published.
// ---------------------------------------------------------------------------

const NOTES_STEP = "Refuse release notes that still hold an HTML comment";

test("the GA pack job checks the release notes on a release commit, before it installs or packs", () => {
  const steps = readSteps(jobs.get("pack"));
  const names = steps.map((step) => step.name);
  const step = steps.find((s) => s.name === NOTES_STEP);

  assert.ok(step, `the pack job has no \`${NOTES_STEP}\` step`);
  assert.match(step.text, /^ {8}if: steps\.changesets\.outputs\.pending == 'false'$/m);
  assert.match(step.text, /^ {8}run: node \.github\/scripts\/check-release-notes\.mjs$/m);
  assert.doesNotMatch(step.text, /continue-on-error/);
  assert.equal(names.indexOf(NOTES_STEP) > names.indexOf("Pending changesets?"), true);
  assert.equal(names.indexOf(NOTES_STEP) < names.indexOf("Install dependencies"), true);
  assert.equal(names.indexOf(NOTES_STEP) < names.indexOf("Pack the candidate"), true);
});

test("the jobs that stage and promote wait for the job that checks the notes", () => {
  for (const name of ["stage", "promote"]) assert.equal(ancestry(jobs, name).has("pack"), true);
});

// The GA `version` job: changesets/action opens the release PR through
// `pnpm release:version` and must do nothing else. v2 is the line for
// @changesets/cli 3; it reads the token only from its `github-token` input, and
// left alone it would push git tags (v1's `createGithubReleases: false` used to
// stop that) and, given a publish script, publish.
const RELEASE_PR_STEP = "Create or update the release PR";

function releasePrStep() {
  const step = readSteps(jobs.get("version")).find((s) => s.name === RELEASE_PR_STEP);
  assert.ok(step, `the version job has no \`${RELEASE_PR_STEP}\` step`);
  const inputs = Object.fromEntries(
    [...step.text.matchAll(/^ {10}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2].trim()]),
  );
  return { step, inputs };
}

test("the release PR step runs changesets/action v2", () => {
  const { step } = releasePrStep();

  assert.match(step.text, /^ {8}uses: changesets\/action@[0-9a-f]{40} # v2\.\d+\.\d+$/m);
});

test("every action in every workflow is pinned to a commit, with its version in a comment, and every workflow declares its token's permissions", () => {
  const dir = fileURLToPath(new URL("../.github/workflows/", import.meta.url));
  const files = fs.readdirSync(dir).filter((name) => /\.ya?ml$/.test(name));
  assert.ok(files.length >= 4);
  for (const name of files) {
    const text = fs.readFileSync(dir + name, "utf8");
    const uses = text.split("\n").filter((line) => /^\s*(- )?uses:/.test(line));
    assert.ok(uses.length > 0, `${name}: no uses: line found`);
    for (const line of uses)
      assert.match(
        line,
        /^\s*(- )?uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/,
        `${name}: a tag can be moved to other code; pin the commit: ${line.trim()}`,
      );
    assert.match(text, /^permissions:/m, `${name}: no top-level permissions block`);
    assert.doesNotMatch(text, /^permissions: *write-all/m, `${name}: write-all at the top level`);
  }
});

test("the release PR step versions through `pnpm release:version` and has no publish script", () => {
  const { inputs } = releasePrStep();

  assert.equal(inputs["version-script"], "pnpm release:version");
  assert.equal(inputs["publish-script"], undefined);
});

test("the release PR step creates no GitHub release and pushes no git tag", () => {
  const { inputs } = releasePrStep();

  assert.equal(inputs["create-github-releases"], "false");
  assert.equal(inputs["push-git-tags"], "false");
});

test("the release PR step passes its token as the github-token input, not as env GITHUB_TOKEN", () => {
  const { step, inputs } = releasePrStep();

  assert.equal(inputs["github-token"], "${{ secrets.GITHUB_TOKEN }}");
  assert.doesNotMatch(step.text, /^ {8}env:/m);
  assert.doesNotMatch(step.text, /^ {10}GITHUB_TOKEN:/m);
});

test("every job that stages or promotes waits for a green CI run of the SAME commit (release review R)", () => {
  const jobs = readJobs(workflow);
  for (const name of ["stage", "promote", "rc-stage", "rc-promote"])
    assert.ok(ancestry(jobs, name).has("ci-green"), `${name} does not wait for ci-green`);
  const gate = jobs.get("ci-green");
  assert.ok(gate, "no ci-green job");
  // It reads the CI workflow's runs for this commit, and only a success lets it pass.
  assert.match(gate.text, /--workflow ci\.yml/);
  assert.match(gate.text, /--commit "\$SHA"/);
  assert.match(gate.text, /SHA: \$\{\{ github\.sha \}\}/);
  assert.match(gate.text, /success/);
  assert.match(gate.text, /exit 1/);
});

test("the jobs that hold npm's OIDC token run in the npm-publish environment, and no other job does", () => {
  const jobs = [...workflow.matchAll(/^ {2}([a-z-]+):\n((?: {4}.*\n|\n)+)/gm)].map(
    ([, name, body]) => ({
      name,
      idToken: /^ {6}id-token: write$/m.test(body),
      environment: /^ {4}environment: (\S+)$/m.exec(body)?.[1],
    }),
  );
  const holders = jobs.filter((job) => job.idToken).map((job) => job.name);
  assert.deepEqual(holders.sort(), ["promote", "rc-promote", "rc-stage", "stage"]);
  for (const job of jobs)
    assert.equal(
      job.environment,
      job.idToken ? "npm-publish" : undefined,
      `${job.name}: environment ${job.environment}`,
    );
});

// ---------------------------------------------------------------------------
// Staged publishing. Each path stages on npm in one job (nothing becomes
// public until the owner approves each stage on npm) and promotes in a second
// job of the same environment, whose approval means "I approved the stages".
// ---------------------------------------------------------------------------

const PATHS = [
  { stage: "rc-stage", promote: "rc-promote", pack: "rc-pack", verify: "rc-verify", tag: "next" },
  { stage: "stage", promote: "promote", pack: "pack", verify: "verify", tag: "latest" },
];

/** A job's `permissions:` block as `{ scope: level }`. */
function permissionsOf(name) {
  const block =
    /^ {4}permissions:\n((?: {6}[\w-]+: \w+\n)+)/m.exec(jobs.get(name)?.text + "\n")?.[1] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/^ {6}([\w-]+): (\w+)$/gm)].map(([, k, v]) => [k, v]),
  );
}

/** A job-level `key: value` line. */
const jobField = (name, key) =>
  new RegExp(`^ {4}${key}: (.+)$`, "m").exec(jobs.get(name)?.text ?? "")?.[1];

for (const { stage, promote, pack, verify, tag } of PATHS) {
  test(`${stage} → ${promote}: the job graph, the environment, the conditions`, () => {
    assert.deepEqual(jobs.get(stage).needs, [pack, verify, "ci-green"]);
    assert.deepEqual(jobs.get(promote).needs, [pack, stage]);
    for (const name of [stage, promote]) assert.equal(jobField(name, "environment"), "npm-publish");
    // Nothing to release (pending false): neither runs, so promote never waits for an approval in vain.
    const pending = `needs.${pack}.outputs.pending == 'true'`;
    const expected = tag === "latest" ? `${pending} && github.ref == 'refs/heads/main'` : pending;
    assert.equal(jobs.get(stage).if, expected);
    assert.equal(jobs.get(promote).if, expected);
  });

  test(`${stage} → ${promote}: the least permissions; only the GA promote job may write (tags, GitHub Release)`, () => {
    assert.deepEqual(permissionsOf(stage), { contents: "read", "id-token": "write" });
    assert.deepEqual(permissionsOf(promote), {
      contents: tag === "latest" ? "write" : "read",
      "id-token": "write",
    });
  });

  test(`${stage} → ${promote}: stage runs \`stage\` (GA: --check-tags, read-only), promote runs \`promote\` with a 20-minute bound`, () => {
    const sums = `--dir release-candidate --expect-sums "$SUMS" --tag ${tag}`;
    const git = tag === "latest" ? " --git-tag --push-tags" : "";
    const check = tag === "latest" ? " --check-tags" : "";
    assert.match(
      jobs.get(stage).text,
      new RegExp(
        `^ {8}run: node scripts/publish-candidate\\.mjs stage ${sums.replace(/[$"]/g, "\\$&")}${check}$`,
        "m",
      ),
    );
    assert.match(
      jobs.get(promote).text,
      new RegExp(
        `^ {8}run: node scripts/publish-candidate\\.mjs promote ${sums.replace(/[$"]/g, "\\$&")}${git}$`,
        "m",
      ),
    );
    assert.equal(jobField(promote, "timeout-minutes"), "20");
    // The stage job retries the transparency-log error for STAGE_RETRY_WINDOW_MS after its start;
    // the last retry may hang for STAGE_TIMEOUT_MS, and the job needs 10 min of its own (the
    // checkout, npm, the other packages, the summary). The job's timeout must hold all of it, or
    // GitHub kills the step before the summary says what was staged.
    const stageMinutes = Number(jobField(stage, "timeout-minutes"));
    assert.ok(Number.isInteger(stageMinutes), `${stage} has no timeout-minutes`);
    assert.ok(
      stageMinutes * 60_000 >= STAGE_RETRY_WINDOW_MS + STAGE_TIMEOUT_MS + 10 * 60_000,
      `${stage}: timeout-minutes ${stageMinutes} is shorter than the retry window plus one upload plus 10 min`,
    );
    for (const name of [stage, promote]) {
      assert.match(
        jobs.get(name).text,
        new RegExp(`SUMS: \\$\\{\\{ needs\\.${pack}\\.outputs\\.sums \\}\\}`),
      );
      // npm 11.15.0 is the first with `npm stage`; 11.21.0 the first whose OIDC token covers dist-tag.
      assert.match(jobs.get(name).text, /^ {8}run: npm install -g npm@11\.21\.0$/m);
    }
  });
}

test("no job publishes without staging: publish-candidate runs only pack, verify, stage and promote, and no job runs npm publish", () => {
  const commands = [...workflow.matchAll(/publish-candidate\.mjs (\S+)/g)].map(
    ([, command]) => command,
  );
  assert.deepEqual([...new Set(commands)].sort(), ["pack", "promote", "stage", "verify"]);
  assert.equal(commands.filter((command) => command === "stage").length, 2);
  assert.doesNotMatch(workflow, /\bnpm publish\b|pnpm publish|changeset publish/);
});

test("the GitHub Release is created by the GA promote job, after a complete promotion, from what it published", () => {
  const step = readSteps(jobs.get("promote")).find(
    (s) => s.name === "Create combined GitHub Release",
  );
  assert.match(step.text, /^ {8}if: steps\.publish\.outputs\.published == 'true'$/m);
  // The step runs the release script, with the promoted set and the job's own token.
  assert.match(step.text, /^ {8}run: node \.github\/scripts\/create-combined-release\.mjs$/m);
  assert.match(
    step.text,
    /^ {10}PUBLISHED_PACKAGES: \$\{\{ steps\.publish\.outputs\.publishedPackages \}\}$/m,
  );
  assert.match(step.text, /^ {10}GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}$/m);
  assert.match(step.text, /^ {10}COMVI_RELEASE_TARBALLS_DIR: release-candidate$/m);
  assert.ok(
    fs.existsSync(
      fileURLToPath(new URL("../.github/scripts/create-combined-release.mjs", import.meta.url)),
    ),
  );
  assert.match(
    readSteps(jobs.get("promote")).find((s) => s.name === "Promote the approved versions to latest")
      .text,
    /^ {8}id: publish$/m,
  );
  assert.equal(
    readSteps(jobs.get("stage")).some((s) => /GitHub Release/.test(s.name)),
    false,
  );
});

test("concurrency: one group per ref and per path (GA, or that rc number), with cancel-in-progress: false", () => {
  // `inputs.rc` exists on workflow_dispatch only; a push is the GA path.
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}rc:\n/m);
  assert.match(
    workflow,
    /^concurrency:\n {2}group: release-\$\{\{ github\.ref \}\}-\$\{\{ inputs\.rc \|\| 'ga' \}\}\n {2}cancel-in-progress: false\n/m,
  );
});

test("concurrency: rc-promote and promote set one job-level group across every ref and rc number, with cancel-in-progress: false", () => {
  // Two promotes moving dist-tags at once (an rc on a branch, GA on main) could
  // leave `next` or `latest` on either's versions.
  for (const name of ["rc-promote", "promote"])
    assert.match(
      jobs.get(name).text,
      /^ {4}concurrency:\n {6}group: release-promote\n {6}cancel-in-progress: false$/m,
      name,
    );
  // No other job takes the group: a stage never waits behind a promote.
  const holders = [...jobs.values()].filter((job) => /group: release-promote/.test(job.text));
  assert.deepEqual(holders.map((job) => job.name).sort(), ["promote", "rc-promote"]);
});

// ---------------------------------------------------------------------------
// Every workflow, and the version matrix (.github/workflows/version-matrix.yml): weekly and by
// hand, read-only, no secrets, publishes nothing.
// ---------------------------------------------------------------------------

function readWorkflows() {
  const dir = fileURLToPath(new URL("../.github/workflows/", import.meta.url));
  return fs
    .readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => ({ name, text: fs.readFileSync(dir + name, "utf8") }));
}

test("no workflow runs on pull_request_target", () => {
  for (const { name, text } of readWorkflows())
    assert.doesNotMatch(text, /pull_request_target/, `${name}: pull_request_target`);
});

test("one action, one pinned commit, across every workflow", () => {
  const pins = new Map();
  for (const { name, text } of readWorkflows())
    for (const [, action, pin] of text.matchAll(/^\s*(?:- )?uses: ([\w./-]+)@(\S+ # \S+)$/gm)) {
      if (!pins.has(action)) pins.set(action, new Map());
      pins.get(action).set(pin, [...(pins.get(action).get(pin) ?? []), name]);
    }
  for (const [action, byPin] of pins)
    assert.equal(byPin.size, 1, `${action} is pinned differently: ${JSON.stringify([...byPin])}`);
});

const matrixWorkflow = readRepoFile(".github/workflows/version-matrix.yml");

test("the version matrix runs weekly and by hand, never on a push or a pull request", () => {
  const on = matrixWorkflow.slice(
    matrixWorkflow.indexOf("\non:\n") + 1,
    matrixWorkflow.indexOf("\npermissions:"),
  );
  assert.deepEqual(
    [...on.matchAll(/^ {2}([\w-]+):/gm)].map(([, event]) => event),
    ["schedule", "workflow_dispatch"],
  );
  assert.match(on, /^ {4}- cron: "[^"]+"$/m);
});

test("the version matrix holds a read-only token, no secret and no publish step", () => {
  assert.match(matrixWorkflow, /^permissions:\n {2}contents: read\n\n/m);
  // No job widens it.
  assert.equal(matrixWorkflow.match(/permissions:/g).length, 1);
  assert.doesNotMatch(matrixWorkflow, /secrets\.|id-token|environment:/);
  assert.doesNotMatch(
    matrixWorkflow,
    /\b(?:npm|pnpm|yarn) (?:publish|dist-tag)\b|changeset publish/,
  );
});

test("the version matrix runs one job per group of scripts/version-matrix/cases.mjs", async () => {
  const { GROUPS } = await import("./version-matrix/cases.mjs");
  const groups = /^ {8}group: \[(.+)\]$/m
    .exec(matrixWorkflow)?.[1]
    .split(",")
    .map((g) => g.trim());
  assert.deepEqual(groups, GROUPS);
  assert.match(
    matrixWorkflow,
    /^ {8}run: node scripts\/version-matrix\/run\.mjs --only "\$GROUP" --dir "\$RUNNER_TEMP\/version-matrix"$/m,
  );
  assert.match(matrixWorkflow, /^ {10}GROUP: \$\{\{ matrix\.group \}\}$/m);
});
