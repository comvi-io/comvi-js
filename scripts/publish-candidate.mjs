#!/usr/bin/env node
/**
 * Pack once, verify those bytes in a browser, publish those bytes — in three
 * jobs that never share privileges or outputs they should not.
 *
 * `changeset publish` and `pnpm publish` pack at publish time, so whatever was
 * tested before them is not, strictly, what npm receives. And the browser
 * suite installs every example with hundreds of unpinned third-party packages
 * and their lifecycle scripts, so the job that runs it is treated as hostile:
 * it can neither publish nor tell the publishing job what to publish. Hence
 * three subcommands, one per job in `release.yml` (GA and RC alike):
 *
 *   pack    (contents: read; no e2e, no browser, no example installs)
 *     packs the dist the job built and checked into `--dir`, refuses a
 *     tarball whose `@comvi/*` peer or dependency is not its own version
 *     (`exactComviVersions`), writes
 *     `<dir>/SHA256SUMS` (the ONLY list of what may be published), asks npm
 *     which versions are new (`<dir>/pending.json`, for humans), and emits
 *     `sums` (the sha256 of SHA256SUMS) and `pending` to GITHUB_OUTPUT, once.
 *     The workflow uploads `<dir>` as the candidate artifact.
 *
 *   verify  (contents: read; downloads pack's artifact; writes NO outputs)
 *     checks every tarball against SHA256SUMS, runs `examples:e2e` in both
 *     modes with `--tarballs <dir>`, and fails when a candidate package no
 *     example installed is missing from `BROWSER_UNCOVERED`. Its only effect
 *     on publishing is its exit status.
 *
 *   coverage (local; `pnpm check:browser-coverage`, a step of `pnpm test:release`)
 *     the same check as `verify`'s last one, on the reports `examples:e2e:all`
 *     just wrote (both modes), with the tarballs they tested as the candidates:
 *     a stale `BROWSER_UNCOVERED` fails the local release gate, not `verify`.
 *
 *   stage   (id-token: write, contents: read; no install, no build;
 *            downloads PACK's artifact, never verify's)
 *     1. SHA256SUMS must hash to pack's `sums`; every listed file must be
 *        present with its digest, and any other file in the directory is
 *        refused;
 *     2. the candidates come from SHA256SUMS alone — each tarball's name and
 *        version are read from `package/package.json` inside it, and the file
 *        name must be the one `pnpm pack` gives that name and version, and
 *        every `@comvi/*` peer and dependency must equal that version;
 *        `pending.json` is not read;
 *     3. `npm stage publish <tgz> --tag release-<sums prefix> --json` each one
 *        npm does not show yet, core first. npm keeps a staged version private
 *        until a maintainer approves it on npm (2FA); the staging dist-tag of
 *        this candidate is applied at approval, so no user resolves a
 *        half-approved train through `--tag`. A failure is reported and the
 *        loop CONTINUES (one 503 must not leave the rest unattempted). On a
 *        re-run (GITHUB_RUN_ATTEMPT > 1) npm's same-version conflict (JSON
 *        error object, code E409 or EPUBLISHCONFLICT) means an earlier attempt staged
 *        it; on attempt 1 it is a failure, since another run's stage holds the
 *        version. Sigstore's transparency-log error (npm code
 *        TLOG_CREATE_ENTRY_ERROR) is retried per package: 4 attempts in all,
 *        pausing 5 s, 10 s, 20 s (COMVI_STAGE_RETRY_MS sets the 5 s), and no
 *        retry starts too late. The whole step has one absolute budget,
 *        STAGE_BUDGET_MS (25 min) from its start: every registry read has a
 *        timeout, no upload (a first call included) starts with under 10 s of
 *        it left, each upload's timeout is capped at what is left minus a
 *        minute kept for the summary, and a package never attempted is FAILED
 *        in the summary ("not attempted"), so the summary is always written
 *        inside the job's timeout. Such an
 *        attempt never reaches npm's registry, so it changes nothing about who
 *        owns a conflict: the re-run rule above applies unchanged. Any other
 *        error fails the package at once. The step summary lists every
 *        candidate with its stage id,
 *        sha1 shasum (what `npm stage view` shows) and expected integrity,
 *        marks a stage an earlier attempt made as UNVERIFIED (CI cannot read
 *        stages back), and says how to approve (core first) only when every
 *        candidate is staged. Nothing is promoted or git-tagged here;
 *        `--check-tags` runs the git-tag checks below (local and origin)
 *        before anything is staged, read-only.
 *
 *   promote (id-token: write [+ contents: write for GA tags]; uploads nothing)
 *     runs after the owner approved the stages on npm. Steps 1 and 2 again,
 *     then:
 *     4. the SHA256SUMS set is the transaction: npm is asked about EVERY
 *        candidate until all are visible or one shared deadline
 *        (COMVI_PUBLISH_VISIBLE_WAIT_MS, 10 min) passes, and a status table is
 *        logged. A missing `dist.attestations` is a warning. `--git-tag` makes the
 *        tag of every candidate npm has point at the checked-out commit
 *        (HEAD of the current directory) — including versions an earlier run
 *        published but never tagged — and, once the whole set is on npm, the
 *        release tag `v<train version>` too; `--push-tags` pushes the missing
 *        ones. An existing tag at any other commit is refused, naming both,
 *        before any dist-tag moves.
 *        Before staging, a version already on npm whose git tag names
 *        another commit stops the run: a fresh run at a newer commit never
 *        completes an older commit's train. And whenever something is still
 *        to stage, every version npm already has must carry THIS
 *        candidate's staging tag or THIS candidate's bytes (git-tagged or
 *        not, RC or GA): a version from another candidate stops the run
 *        before anything is published. That check is an early, cheap one and
 *        authorises nothing. What authorises promotion and git tags is BYTE
 *        IDENTITY: npm's `dist.integrity` of every candidate on npm, however
 *        it got there (approved from this candidate's stage, from another
 *        candidate's, or published before), must be the sha512 of this
 *        candidate's own tarball, or nothing is promoted or tagged. An
 *        integrity npm does not show yet is asked again with backoff (npm's
 *        reads lag its writes).
 *        Only once npm has the whole set does `--tag` (latest, or next for an
 *        RC) move, and never backwards (a newer version already on the tag
 *        refuses the whole promotion): `npm dist-tag add <name>@<version> <tag>` per package
 *        whose tag is not there yet (so a re-run finishes a half-done
 *        promotion), then every `release-*` tag naming the promoted version
 *        is removed; one that a failed removal leaves in place fails the run
 *        (a re-run finishes the cleanup).
 *        GITHUB_OUTPUT gets `published=true` and `publishedPackages=<the
 *        whole set>` ONLY when every candidate is on npm under `--tag` and
 *        every tag holds;
 *        otherwise `published=false`, `publishedPackages=[]` and exit 1. A
 *        re-run reconciles the tags and, when the set is complete, reports it
 *        complete — so the release step can run.
 *
 *   node scripts/publish-candidate.mjs pack    --dir <dir>
 *   node scripts/publish-candidate.mjs verify  --dir <dir>
 *   node scripts/publish-candidate.mjs coverage
 *   node scripts/publish-candidate.mjs stage   --dir <dir> --expect-sums <sha256>
 *                                      [--tag latest|next] [--check-tags] [--dry-run]
 *   node scripts/publish-candidate.mjs promote --dir <dir> --expect-sums <sha256>
 *                                      [--tag latest|next] [--git-tag]
 *                                      [--push-tags]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { spawnSync } from "node:child_process";

import {
  REPO_ROOT,
  cleanTarballs,
  tarballFor,
  workspacePackages,
} from "./docs-snippets/link-sdk.mjs";
import { fileDigest, tarballName } from "./examples-e2e/lib.mjs";
import { packedManifest } from "./examples-e2e/candidate-registry.mjs";

const COMMANDS = ["pack", "verify", "coverage", "stage", "promote"];
/** How long one `npm stage publish` (upload and provenance signing) may take. */
export const STAGE_TIMEOUT_MS = 300_000;
/** The files a candidate directory may hold besides its tarballs. */
const BOOKKEEPING = new Set(["SHA256SUMS", "pending.json"]);

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!COMMANDS.includes(command)) {
    throw new Error(
      "usage: publish-candidate.mjs pack|verify|coverage|stage|promote --dir <dir> […]",
    );
  }
  const releasing = command === "stage" || command === "promote";
  const options = {
    command,
    dir: null,
    tag: "latest",
    expectSums: null,
    gitTag: false,
    pushTags: false,
    checkTags: false,
    dryRun: false,
  };
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    const value = () => {
      const next = rest[++index];
      if (!next || next.startsWith("--")) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === "--dir") options.dir = value();
    else if (arg === "--tag" && releasing) options.tag = value();
    else if (arg === "--expect-sums" && releasing) options.expectSums = value();
    else if (arg === "--git-tag" && command === "promote") options.gitTag = true;
    else if (arg === "--push-tags" && command === "promote") options.pushTags = true;
    else if (arg === "--check-tags" && command === "stage") options.checkTags = true;
    else if (arg === "--dry-run" && command === "stage") options.dryRun = true;
    else throw new Error(`unknown argument for ${command}: ${arg}`);
  }
  if (!options.dir && command !== "coverage") throw new Error("--dir is required");
  if (!/^[a-z][a-z0-9-]*$/.test(options.tag)) throw new Error(`not a dist-tag: ${options.tag}`);
  if (releasing && !/^[0-9a-f]{64}$/.test(options.expectSums ?? "")) {
    throw new Error(`${command} needs --expect-sums <sha256 of SHA256SUMS>, from the pack job`);
  }
  return options;
}

/** The first `{` line of `text` parsed as JSON, or null. */
function parseNpmJson(text) {
  const start = text.search(/^\{/m);
  if (start === -1) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
}

/**
 * The error code of a failed `npm … --json` call, and its JSON error object
 * when there is one (`error` is undefined when the code came from the stderr
 * line). The first JSON error object (stdout, else stderr) is the answer: its `code`, or none when it has no code, and then the stderr line
 * is not asked. Only without a JSON error is the `npm error code <code>` line
 * of stderr read. Words elsewhere in the text are never a code. Both
 * `stageOutcome` (conflicts) and `isTlogError` (retries) go through here.
 */
export function npmErrorCode({ stdout, stderr }) {
  // The first JSON object that carries an `error`, in either stream: an empty `{}`
  // on stdout does not hide the error on stderr.
  const error = [stdout, stderr].map((text) => parseNpmJson(text)?.error).find(Boolean);
  if (error) return { code: error.code, error };
  const line = /^npm error code (\S+)\s*$/m.exec(stderr);
  return { code: line?.[1], error: undefined };
}

/**
 * What `npm stage publish <tgz> --json` said about the package `name`. npm
 * prints `{ "<name>": { …, "stageId" } }` on success (accepted flat too), no
 * stage id on a dry run, and `{ "error": { code, summary, detail } }` on a
 * failure, on stdout (also looked for on stderr). Returns `{ stageId }`
 * (null on a dry run) or `{ alreadyStaged: true }`: npm's same-version
 * conflict (code E409 or EPUBLISHCONFLICT) on a re-run (`rerun`), where an
 * earlier attempt of this run staged the version. Throws on anything else,
 * that conflict on a first attempt included: then another run's stage, with
 * other bytes maybe, holds the version.
 */
export function stageOutcome(
  { status, stdout, stderr },
  name,
  { dryRun = false, rerun = false } = {},
) {
  const { code, error } = npmErrorCode({ status, stdout, stderr });
  const parsed = parseNpmJson(stdout) ?? parseNpmJson(stderr);
  if (status === 0 && !error) {
    if (dryRun) return { stageId: null };
    const stageId = parsed?.stageId ?? parsed?.[name]?.stageId;
    if (typeof stageId !== "string" || stageId === "") {
      throw new Error(
        `npm stage publish exited 0 but printed no stage id for ${name} ` +
          `(find it with \`npm stage list ${name}\`): ${stdout.trim().slice(0, 300)}`,
      );
    }
    return { stageId };
  }
  // Only npm's structured error says a version is staged: a bare `npm error code`
  // line on stderr is read for the transparency-log retry and nothing else.
  const conflict = error !== undefined && (code === "E409" || code === "EPUBLISHCONFLICT");
  if (conflict && rerun) return { alreadyStaged: true };
  const why = (
    error ? [code, error.summary] : [code, lastLine(stderr || stdout || `exit ${status}`)]
  )
    .filter(Boolean)
    .join(" ");
  throw new Error(
    conflict
      ? `${why}: npm already holds this version, and this is the run's first attempt, so ` +
          `another run staged it. Reject that stage on npm (\`npm stage reject <id>\`) or dispatch a new version`
      : `npm stage publish failed (exit ${status}): ${why}`,
  );
}

/** npm's error code when Sigstore's transparency log refuses the provenance entry (0.8.0: HTTP 500). */
const TLOG_ERROR_CODE = "TLOG_CREATE_ENTRY_ERROR";
/** How often one `npm stage publish` is tried when the transparency log fails; the pause doubles. */
export const STAGE_ATTEMPTS = 4;
export const STAGE_RETRY_BASE_MS = 5_000;
/**
 * The stage step's whole budget, from its start: preflight reads, every upload
 * and every retry pause end by then, minus STAGE_SUMMARY_RESERVE_MS that is
 * kept for the summary. A package whose upload cannot start in time is failed
 * as "not attempted", never started. With the job's setup (checkout, npm) it
 * must fit the job's `timeout-minutes` in release.yml
 * (scripts/release-workflow.test.mjs checks that).
 */
export const STAGE_BUDGET_MS = 25 * 60_000;
export const STAGE_SUMMARY_RESERVE_MS = 60_000;
/** An upload is not started with less than this left. */
export const STAGE_MIN_ATTEMPT_MS = 10_000;

/**
 * Whether a failed `npm stage publish` is Sigstore's transparency-log error:
 * the one failure retried. Matched by npm's error code only (`npmErrorCode`),
 * never by words in free text. The log is asked for the provenance entry
 * before the upload, so such an attempt never reaches the registry.
 */
export function isTlogError(result) {
  return result.status !== 0 && npmErrorCode(result).code === TLOG_ERROR_CODE;
}

/**
 * `stageOutcome` of `run(timeoutMs)`, with the transparency-log error tried
 * again: up to `maxAttempts` runs in all, pausing `baseMs`, `2 * baseMs`, …
 * between them. `deadline` (one for the whole job, absolute, `now()` clock) is
 * checked before EVERY call, the first included, and again after each pause:
 * with less than `minAttemptMs` left no call starts (a first call throws
 * "not attempted"; a retry fails with the TLOG error), and each call gets
 * `min(callMs, time left)` as its `timeoutMs`. Every other failure throws at
 * once. `rerun` is the caller's and never changes: a failed attempt never
 * reached the registry, so a conflict after it is owned exactly as a conflict
 * without it (another run's on a first attempt). At a limit the error says so.
 */
export function stageWithRetry(
  run,
  name,
  {
    dryRun = false,
    rerun = false,
    maxAttempts = STAGE_ATTEMPTS,
    baseMs = STAGE_RETRY_BASE_MS,
    deadline = Infinity,
    minAttemptMs = STAGE_MIN_ATTEMPT_MS,
    callMs = STAGE_TIMEOUT_MS,
    now = Date.now,
    sleep: pause = sleep,
    log = console.warn,
  } = {},
) {
  const fail = (result, note) => {
    try {
      return stageOutcome(result, name, { dryRun, rerun });
    } catch (error) {
      error.message += note;
      throw error;
    }
  };
  let last;
  for (let attempt = 1; ; attempt++) {
    const left = deadline - now();
    const tried = `${attempt - 1} attempt${attempt === 2 ? "" : "s"}`;
    if (left < minAttemptMs) {
      if (attempt === 1) {
        throw new Error(
          `${name} not attempted: the staging time budget is used up (${Math.max(0, Math.round(left / 1000))} s left)`,
        );
      }
      return fail(last, ` (after ${tried}; no time left in the staging window to try again)`);
    }
    const result = run(Math.min(callMs, left));
    if (!isTlogError(result)) return fail(result, "");
    last = result;
    const wait = baseMs * 2 ** (attempt - 1);
    if (attempt >= maxAttempts) {
      return fail(result, ` (after ${attempt} attempt${attempt === 1 ? "" : "s"})`);
    }
    if (now() + wait > deadline - minAttemptMs) {
      return fail(
        result,
        ` (after ${attempt} attempt${attempt === 1 ? "" : "s"}; no time left in the staging window to try again)`,
      );
    }
    log(
      `${name}: ${TLOG_ERROR_CODE} (attempt ${attempt} of ${maxAttempts}), ` +
        `trying again in ${wait / 1000} s`,
    );
    pause(wait);
  }
}

/**
 * Ask `isVisible(pkg, readTimeoutMs)` about every package until all are
 * visible or one deadline, `wait` after the start, has passed: one deadline
 * for the whole set, so a run with several unapproved packages still ends
 * (and prints its table) in `wait`, not in `wait` per package. Asked again
 * every `poll`; no read starts after the deadline, and each read is bounded
 * by `read` and by what is left of the wait. Returns a Map of the packages still missing to why: not visible,
 * or the read's error. `now` and `pause` are the clock (injected in tests).
 */
export function awaitVisible(
  packages,
  isVisible,
  { poll, wait, read, now = Date.now, pause = sleep, log = console.log },
) {
  const deadline = now() + wait;
  let missing = new Map(packages.map((pkg) => [pkg, "not visible"]));
  for (;;) {
    const left = new Map();
    for (const [pkg, why] of missing) {
      // No read starts once the wait is over, and none may outlast it.
      const remaining = deadline - now();
      if (remaining <= 0) {
        left.set(pkg, why);
        continue;
      }
      try {
        if (!isVisible(pkg, Math.min(read, remaining))) left.set(pkg, "not visible");
      } catch (error) {
        // A read cut short by the end of the wait says nothing new: keep the last reason.
        // spawnSync's timer is not this clock: its kill can land a millisecond before
        // the deadline, so a read given only what was left that WE killed for time
        // (`code`, set by `sh`) is cut too. npm's own network ETIMEDOUT is no kill.
        const cut = remaining < read && (now() >= deadline || error.code === "ETIMEDOUT");
        left.set(pkg, cut ? why : `npm view failed: ${lastLine(error.message)}`);
      }
    }
    missing = left;
    if (missing.size === 0 || now() >= deadline) break;
    // One line per wait, so a long wait shows in the log that it goes on.
    log(
      `waiting for npm to show ${[...missing.keys()].map((pkg) => `${pkg.name}@${pkg.version}`).join(", ")} ` +
        `(up to ${Math.round((deadline - now()) / 1000)} s more)`,
    );
    pause(Math.max(0, Math.min(poll, deadline - now())));
  }
  return new Map([...missing].map(([pkg, why]) => [pkg.name, why]));
}

/**
 * The step summary of `stage`: one row per candidate (its state, stage id,
 * sha1 shasum and expected integrity), then what to do. The approval steps are
 * given only when every candidate is staged (or already on npm): a partial
 * stage says what failed and not to approve anything.
 */
export function stageSummary(rows, { staging, tag, dryRun }) {
  const label = {
    staged: "staged",
    earlier:
      "UNVERIFIED: npm already holds a stage of this version, counted as an earlier attempt's",
    public: "already on npm",
    failed: "FAILED",
    dry: "dry run, nothing staged",
  };
  const lines = [
    `### Release candidate staged under dist-tag \`${staging}\``,
    "",
    "| Package | State | Stage id | shasum (sha1) | Expected integrity |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| \`${row.name}@${row.version}\` | ${label[row.state]}${row.error ? `: ${row.error.replaceAll("|", "\\|")}` : ""} ` +
        `| ${row.stageId ? `\`${row.stageId}\`` : "-"} | \`${row.shasum}\` | \`${row.integrity}\` |`,
    ),
    "",
  ];
  const staged = rows.filter((row) => row.state === "staged" || row.state === "earlier");
  const failed = rows.filter((row) => row.state === "failed");
  if (dryRun) {
    lines.push("Dry run: nothing was staged, and nothing is to approve.");
  } else if (failed.length > 0) {
    lines.push(
      `**Staging is INCOMPLETE: ${failed.length} of ${rows.length} failed. Do not approve anything on npm.**`,
      "",
      "Use 'Re-run failed jobs' on this run. The re-run stages what failed and counts what is " +
        "staged already as an earlier attempt's stage (UNVERIFIED). Nothing here is public.",
    );
  } else if (staged.length === 0) {
    lines.push(
      `Every candidate is already on npm: nothing to approve there. Approve the \`promote\` job of this run.`,
    );
  } else {
    const ids = (row) =>
      row.stageId
        ? `    npm stage approve ${row.stageId}   # ${row.name}@${row.version}`
        : `    npm stage approve <id>   # ${row.name}@${row.version}: UNVERIFIED, check its shasum and tag first (above)`;
    const unverified = staged.filter((row) => row.state === "earlier");
    lines.push(
      "Nothing is public yet. To release:",
      "",
      "1. Optional: check the bytes. `npm stage download <id>` fetches a staged tarball; its " +
        "sha512 must be the integrity above.",
      ...(unverified.length > 0
        ? [
            "",
            `**${unverified.length} stage(s) UNVERIFIED.** CI cannot read stages back, so a stage ` +
              "this run did not make here may be another run's, with other bytes. Before approving, " +
              "find each one's id with `npm stage list <name>` or `npm stage view <id>` and check " +
              `that npm shows exactly the shasum above and the tag \`${staging}\`. If either ` +
              "differs, do not approve anything: reject that stage (`npm stage reject <id>`), then " +
              "re-run this stage job itself ('Re-run job' on it: 'Re-run failed jobs' skips a " +
              "green job), which stages the same pack again.",
            ...unverified.map(
              (row) => `   - \`${row.name}@${row.version}\`: shasum \`${row.shasum}\``,
            ),
            "",
          ]
        : []),
      "2. Approve `@comvi/core` first, then the others: on npmjs.com, the package's Staged " +
        "Packages tab, or with the CLI (2FA):",
      "",
      "```",
      ...staged.map(ids),
      "```",
      "",
      `3. Approve the \`promote\` job of this run. It waits for npm to show every version with ` +
        `these bytes, then moves \`${tag}\` and removes \`${staging}\`.`,
      "",
      "To abandon the release instead: `npm stage reject <id>` for every staged package (2FA). " +
        `Nothing was public, and \`${tag}\` did not move.`,
    );
  }
  return lines.join("\n");
}

/**
 * Whether `npm view <name>@<version> version --json` says the version exists.
 * `status` and `stdout`/`stderr` are that command's. A 404 is "not published";
 * any other failure throws, because guessing either way is wrong: "published"
 * would skip a release, "not published" would fail at `npm publish`.
 */
export function isPublished({ status, stdout, stderr }, version) {
  if (status === 0) {
    const text = stdout.trim();
    if (text === "") return false;
    const value = JSON.parse(text);
    return Array.isArray(value) ? value.includes(version) : value === version;
  }
  if (/E404|404 Not Found|is not in this registry/.test(`${stdout}\n${stderr}`)) return false;
  throw new Error(`npm view failed (${status}):\n${stderr || stdout}`);
}

/**
 * The Subresource Integrity string npm records as `dist.integrity` for a
 * tarball: `sha512-<base64 of the sha512 of its bytes>`.
 */
export function tarballIntegrity(file) {
  return `sha512-${crypto.createHash("sha512").update(fs.readFileSync(file)).digest("base64")}`;
}

/**
 * `npm view <name>@<version> dist.integrity --json`: the integrity string,
 * or null when npm shows none (no such version yet, or a replica that has
 * the version but not its metadata). Any other failure throws.
 */
export function parseIntegrity({ status, stdout, stderr }) {
  if (status === 0) {
    const text = stdout.trim();
    if (text === "") return null;
    const value = JSON.parse(text);
    return typeof value === "string" && value !== "" ? value : null;
  }
  if (/E404|404 Not Found|is not in this registry/.test(`${stdout}\n${stderr}`)) return null;
  throw new Error(`npm view dist.integrity failed (${status}):\n${stderr || stdout}`);
}

/** `<sha256>  <file>` lines, sorted by file name: the `sha256sum` format. */
export function checksums(files) {
  return [...files]
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)))
    .map((file) => `${fileDigest(file)}  ${path.basename(file)}`)
    .join("\n");
}

/** The file names SHA256SUMS lists, in order; a malformed line is an error. */
export function listedFiles(recorded) {
  return recorded
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const match = /^[0-9a-f]{64} {2}([A-Za-z0-9._-]+\.tgz)$/.exec(line);
      if (!match) throw new Error(`not a SHA256SUMS line for a tarball: ${JSON.stringify(line)}`);
      return match[1];
    });
}

/**
 * Fail unless the directory holds exactly what SHA256SUMS lists, byte for
 * byte: every listed file present with its digest, and no other file except
 * the bookkeeping (`SHA256SUMS`, `pending.json`).
 */
export function assertChecksums(dir, recorded) {
  const listed = listedFiles(recorded);
  const missing = listed.filter((file) => !fs.existsSync(path.join(dir, file)));
  if (missing.length > 0) throw new Error(`listed in SHA256SUMS but absent: ${missing.join(", ")}`);
  const extra = fs
    .readdirSync(dir)
    .filter((file) => !BOOKKEEPING.has(file) && !listed.includes(file));
  if (extra.length > 0) {
    throw new Error(`in ${dir} but not in SHA256SUMS, refused: ${extra.join(", ")}`);
  }
  const now = checksums(listed.map((file) => path.join(dir, file)));
  if (now !== recorded.trim()) {
    throw new Error(
      `the tarballs in ${dir} changed after packing:\npacked:\n${recorded}\nnow:\n${now}`,
    );
  }
}

/**
 * The publishing job's integrity check: SHA256SUMS is the file the pack job
 * wrote (its sha256 is pack's `sums` output), and the directory matches it.
 * Returns the SHA256SUMS text.
 */
export function assertVerifiedCandidate(dir, expectSums) {
  const sumsFile = path.join(dir, "SHA256SUMS");
  const actual = fileDigest(sumsFile);
  if (actual !== expectSums) {
    throw new Error(
      `SHA256SUMS hashes to ${actual}, but the pack job produced ${expectSums}: ` +
        "this is not the candidate that was packed and verified",
    );
  }
  const recorded = fs.readFileSync(sumsFile, "utf8");
  assertChecksums(dir, recorded);
  return recorded;
}

/**
 * What may be published: one entry per SHA256SUMS line, its name and version
 * read from the tarball itself. The file name must be `pnpm pack`'s name for
 * that manifest, and the name must be in the `@comvi` scope — a tarball that
 * says it is something else is refused, not published under its own claim.
 */
export function candidatesFromSums(dir, recorded, readManifest = packedManifest) {
  const candidates = listedFiles(recorded).map((file) => {
    const tarball = path.join(dir, file);
    const { name, version } = readManifest(tarball);
    if (typeof name !== "string" || !name.startsWith("@comvi/")) {
      throw new Error(`${file} is not an @comvi package (package.json says ${name})`);
    }
    if (tarballName({ name, version }) !== file) {
      throw new Error(
        `${file} holds ${name}@${version}, which pnpm would pack as ${tarballName({ name, version })}`,
      );
    }
    return { name, version, file, tarball };
  });
  exactComviVersions(candidates, readManifest);
  return candidates;
}

/**
 * Every `@comvi/*` entry of a packed tarball's `peerDependencies`, `dependencies` and
 * `optionalDependencies` equals that tarball's own version (owner decision 22.11.2026, B3):
 * core and every binding ship one version, so `@comvi/next` asks for exactly its
 * `@comvi/core` and `@comvi/react`, and a binding's `workspace:*` core dependency must pack
 * exact (a `workspace:^` would pack a caret), a GA and an `rc.N` alike. Reads the manifest
 * inside each tarball, the bytes npm receives; throws naming every mismatch.
 */
export function exactComviVersions(candidates, readManifest = packedManifest) {
  const wrong = [];
  for (const { file, tarball } of candidates) {
    const manifest = readManifest(tarball);
    for (const [field, label] of [
      ["peerDependencies", "peer"],
      ["dependencies", "dependency"],
      ["optionalDependencies", "optional dependency"],
    ]) {
      for (const [name, range] of Object.entries(manifest[field] ?? {})) {
        if (name.startsWith("@comvi/") && range !== manifest.version)
          wrong.push(
            `${file}: ${label} ${name} "${range}" must equal its version ${manifest.version}`,
          );
      }
    }
  }
  if (wrong.length > 0) throw new Error(wrong.join("\n"));
}

/** `@comvi/core` first, so a consumer never resolves a binding before its core. */
export function publishOrder(packages) {
  return [...packages].sort((a, b) => {
    if (a.name === "@comvi/core") return -1;
    if (b.name === "@comvi/core") return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Publish each package with `publishOne`, never stopping at a failure.
 * Returns `{ published, failed }`; `published` is what the caller tags.
 */
export function publishAll(packages, publishOne) {
  const published = [];
  const failed = [];
  for (const pkg of publishOrder(packages)) {
    try {
      publishOne(pkg);
      published.push(pkg);
    } catch (error) {
      failed.push({ ...pkg, error: error.message });
    }
  }
  return { published, failed };
}

/**
 * The release train's version: the one version every candidate in the
 * `fixed` group of .changeset/config.json shares. It names the release tag.
 */
export function trainVersion(candidates, fixedGroup) {
  const train = candidates.filter((pkg) => fixedGroup.has(pkg.name));
  if (train.length === 0) {
    throw new Error(
      "no candidate is in the `fixed` group of .changeset/config.json: no release tag",
    );
  }
  const versions = [...new Set(train.map((pkg) => pkg.version))];
  if (versions.length > 1) {
    throw new Error(
      `the \`fixed\` group candidates disagree on the version: ${versions.join(", ")}`,
    );
  }
  return versions[0];
}

/**
 * The dist-tag a candidate is published under before promotion: derived from
 * the candidate (its SHA256SUMS digest), so a re-run of the same candidate
 * reuses it and no other candidate shares it.
 */
export function stagingTag(sums) {
  return `release-${sums.slice(0, 12)}`;
}

/**
 * Semver precedence of two versions: negative, 0 or positive. Build metadata
 * is ignored; a prerelease sorts below its release, identifiers compare
 * numerically when both are numbers, and numbers sort below words.
 */
export function compareVersions(a, b) {
  const parse = (version) => {
    const plain = version.split("+")[0];
    const dash = plain.indexOf("-");
    const core = (dash === -1 ? plain : plain.slice(0, dash)).split(".").map(Number);
    return { core, pre: dash === -1 ? [] : plain.slice(dash + 1).split(".") };
  };
  const [x, y] = [parse(a), parse(b)];
  for (let index = 0; index < 3; index++) {
    if (x.core[index] !== y.core[index]) return x.core[index] - y.core[index];
  }
  if (x.pre.length === 0 || y.pre.length === 0) return y.pre.length - x.pre.length;
  for (let index = 0; index < Math.max(x.pre.length, y.pre.length); index++) {
    const [p, q] = [x.pre[index], y.pre[index]];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (p === q) continue;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn) return Number(p) - Number(q);
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/**
 * One line per candidate: on npm or MISSING, whether `tag` names it, and what
 * this run did about it.
 */
export function statusTable(rows, tag) {
  const width = Math.max(...rows.map((row) => `${row.name}@${row.version}`.length));
  const onTag = `on ${tag}`;
  const notOnTag = `NOT on ${tag}`;
  return rows
    .map(
      (row) =>
        `  ${`${row.name}@${row.version}`.padEnd(width)}  ${row.onNpm ? "on npm " : "MISSING"}  ` +
        `${(row.onTag ? onTag : notOnTag).padEnd(notOnTag.length)}  ${row.note}`,
    )
    .join("\n");
}

/**
 * `npm view <name> dist-tags --json`: the package's dist-tags, `{}` for a
 * package npm does not know; any other failure throws.
 */
export function parseDistTags({ status, stdout, stderr }) {
  if (status === 0) return stdout.trim() === "" ? {} : JSON.parse(stdout);
  if (/E404|404 Not Found|is not in this registry/.test(`${stdout}\n${stderr}`)) return {};
  throw new Error(`npm view dist-tags failed (${status}):\n${stderr || stdout}`);
}

/**
 * The read-only half of `reconcileTags`: where each tag is, locally and (with
 * `push`) on origin. Throws, naming both SHAs, when any tag already exists at
 * a commit other than `head`. `git(args)` runs git in the release checkout and
 * returns `{ status, stdout, stderr }`.
 */
export function inspectTags(tags, { head, push, git }) {
  const commitOf = (args) => {
    const result = git(args);
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const remoteOf = (tag) => {
    const result = git([
      "ls-remote",
      "--tags",
      "origin",
      `refs/tags/${tag}`,
      `refs/tags/${tag}^{}`,
    ]);
    if (result.status !== 0) throw new Error(`git ls-remote failed:\n${result.stderr}`);
    const refs = Object.fromEntries(
      result.stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split("\t").reverse()),
    );
    // An annotated tag is reported twice; the peeled (^{}) line is its commit.
    return refs[`refs/tags/${tag}^{}`] ?? refs[`refs/tags/${tag}`] ?? null;
  };
  const plan = tags.map((tag) => ({
    tag,
    local: commitOf(["rev-parse", "-q", "--verify", `refs/tags/${tag}^{commit}`]),
    remote: push ? remoteOf(tag) : null,
  }));
  const wrong = plan.flatMap(({ tag, local, remote }) =>
    [local, remote]
      .filter((sha) => sha !== null && sha !== head)
      .map((sha) => `  ${tag} points at ${sha}, not at the release commit ${head}`),
  );
  if (wrong.length > 0) {
    throw new Error(
      `refusing to move or reuse a tag (delete it only if that commit was never released):\n${[...new Set(wrong)].join("\n")}`,
    );
  }
  return plan;
}

/**
 * Make each tag in `tags` name `head`, locally and (with `push`) on origin.
 * Every tag is checked (`inspectTags`) before any is created.
 */
export function reconcileTags(tags, { head, push, git }) {
  const plan = inspectTags(tags, { head, push, git });
  for (const { tag, local } of plan) {
    if (local === null && git(["tag", tag, head]).status !== 0) {
      throw new Error(`git tag ${tag} failed`);
    }
  }
  const toPush = plan.filter(({ remote }) => push && remote === null).map(({ tag }) => tag);
  if (toPush.length > 0) {
    const result = git(["push", "origin", ...toPush.map((tag) => `refs/tags/${tag}`)]);
    if (result.status !== 0)
      throw new Error(`git push of ${toPush.join(", ")} failed:\n${result.stderr}`);
  }
  for (const tag of tags)
    console.log(`${toPush.includes(tag) ? "New tag" : "Tag in place"}: ${tag}`);
}

/** Candidate packages no example install resolved, read from the runner's reports. */
export function unexercised(candidates, reports) {
  const resolved = new Set(
    reports.flatMap((report) => report.results.flatMap((result) => result.resolved ?? [])),
  );
  return candidates.filter((name) => !resolved.has(name));
}

/**
 * The publishable packages NO example installs, on purpose, each with the
 * reason. Every other candidate must be resolved by some example's install in
 * the browser suite, or `verify` fails: a binding that silently dropped out of
 * every example would otherwise be published with no browser check at all.
 *
 * An entry is removed in the change that gives the package an example; an
 * entry for a package an example DOES install, or for one that is no longer a
 * candidate, fails `verify` as stale.
 */
export const BROWSER_UNCOVERED = {
  "@comvi/editor": "the editor overlay needs a platform session; no example ships it",
  "@comvi/eslint-plugin": "rules for ESLint: it runs in Node at lint time, never in a page",
};

/**
 * What the browser-coverage check refuses: candidates neither installed by an
 * example nor listed in `allowlist` (`uncovered`), and allowlist entries that
 * are installed after all or are not candidates (`stale`).
 */
export function coverageGaps(candidates, reports, allowlist = BROWSER_UNCOVERED) {
  const missed = unexercised(candidates, reports);
  const listed = Object.keys(allowlist);
  return {
    uncovered: missed.filter((name) => !listed.includes(name)),
    stale: listed.filter((name) => !missed.includes(name)),
  };
}

function sh(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? REPO_ROOT,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
    timeout: options.timeoutMs,
  });
  // A read past its time budget is killed: a hung registry read must not use
  // up the job's timeout before the status table is printed.
  if (result.error) {
    throw Object.assign(
      new Error(`${command} ${args.join(" ")} did not finish: ${result.error.message}`),
      { code: result.error.code },
    );
  }
  if (!options.capture && !options.allowFailure && result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}`);
  }
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

/** One append per job: everything this job outputs, together. */
function output(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    Object.entries(values)
      .map(([key, value]) => `${key}=${value}\n`)
      .join(""),
  );
}

/** A registry read with no time of its own is killed after this (the same as COMVI_PUBLISH_READ_TIMEOUT_MS's default). */
const DEFAULT_READ_MS = 30_000;

function distTagsOf(pkg, timeoutMs = DEFAULT_READ_MS) {
  return parseDistTags(
    sh("npm", ["view", pkg.name, "dist-tags", "--json"], { capture: true, timeoutMs }),
  );
}

/**
 * `read()` until `settled(value)`, and return the last value. npm's reads can
 * lag its writes, so an observation that is not settled yet is asked again a
 * few times, backing off from COMVI_PUBLISH_RECHECK_MS (2 s) and doubling:
 * about 30 s in all. A read that throws (a transient registry error) is asked
 * again the same way; the last attempt's error is rethrown. Whether a
 * version is visible at all is not asked here: npm can take minutes to show
 * an approved version, so `promote` waits for it much longer (awaitVisible).
 */
function askAgain(read, settled = () => true, deadline = Infinity) {
  const base = msFromEnv("COMVI_PUBLISH_RECHECK_MS", 2000);
  for (let attempt = 0; ; attempt++) {
    // The last attempt: the fifth, or one that would only start after `deadline`.
    const last = attempt === 4 || Date.now() + base * 2 ** attempt > deadline;
    try {
      const value = read();
      if (settled(value) || last) return value;
    } catch (error) {
      if (last) throw error;
    }
    sleep(base * 2 ** attempt);
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The last non-empty line of an error message: where npm puts the cause. */
function lastLine(message) {
  return message.trim().split("\n").at(-1).trim();
}

/**
 * A duration in ms from the environment. A value that is not a positive whole
 * number is refused: `Atomics.wait` sleeps forever on NaN, so a typo would
 * hang the job until its timeout, and spawnSync's `timeout` throws on a
 * fraction, which would surface only after publishing.
 */
function msFromEnv(name, fallback) {
  const raw = process.env[name];
  const ms = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(ms) || ms <= 0) {
    throw new Error(
      `${name} must be a positive whole number of milliseconds, got ${JSON.stringify(raw)}`,
    );
  }
  return ms;
}

/**
 * Every wait `promote` uses, read before anything is promoted. npm can take
 * minutes to show a version (0.6.0's react: about 4 min after npm accepted
 * it), so every candidate is asked every COMVI_PUBLISH_VISIBLE_POLL_MS (15 s)
 * until COMVI_PUBLISH_VISIBLE_WAIT_MS (10 min, one deadline for the set). Each
 * read is killed once it outlasts what is left of the wait, but never sooner
 * than COMVI_PUBLISH_READ_TIMEOUT_MS (30 s: a healthy `npm view` can take a
 * few seconds), so a hung `npm view` cannot run on until the job's timeout.
 */
function publishWaits() {
  msFromEnv("COMVI_PUBLISH_RECHECK_MS", 2000);
  return {
    poll: msFromEnv("COMVI_PUBLISH_VISIBLE_POLL_MS", 15_000),
    wait: msFromEnv("COMVI_PUBLISH_VISIBLE_WAIT_MS", 600_000),
    read: msFromEnv("COMVI_PUBLISH_READ_TIMEOUT_MS", 30_000),
  };
}

/**
 * npm's `dist.integrity` of the candidate's version, or null. A missing value
 * is asked again (a stale replica); a present one is final, because npm never
 * lets a published version's bytes change.
 */
function registryIntegrity(pkg, timeoutMs = DEFAULT_READ_MS, deadline = Infinity) {
  return askAgain(
    () =>
      parseIntegrity(
        sh("npm", ["view", `${pkg.name}@${pkg.version}`, "dist.integrity", "--json"], {
          capture: true,
          timeoutMs,
        }),
      ),
    (found) => found !== null,
    deadline,
  );
}

function notOnNpm(pkg, timeoutMs = DEFAULT_READ_MS) {
  const view = sh("npm", ["view", `${pkg.name}@${pkg.version}`, "version", "--json"], {
    capture: true,
    timeoutMs,
  });
  return !isPublished(view, pkg.version);
}

function pack(options) {
  const dir = path.resolve(REPO_ROOT, options.dir);
  cleanTarballs(REPO_ROOT);
  sh("pnpm", ["pack:release"]);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const packages = workspacePackages(REPO_ROOT).map((pkg) => {
    const tarball = path.join(dir, path.basename(tarballFor(pkg)));
    fs.renameSync(tarballFor(pkg), tarball);
    return { name: pkg.name, version: pkg.version, file: path.basename(tarball), tarball };
  });
  // The packed bytes, before anything is recorded as publishable (B3).
  exactComviVersions(packages);
  const recorded = checksums(packages.map((pkg) => pkg.tarball));
  fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${recorded}\n`);
  const sums = fileDigest(path.join(dir, "SHA256SUMS"));
  console.log(`candidate tarballs (sha256), ${dir}:\n${recorded}\nSHA256SUMS sha256: ${sums}`);

  const pending = packages.filter((pkg) => notOnNpm(pkg));
  // For humans reading the artifact; the publishing job never reads it.
  fs.writeFileSync(
    path.join(dir, "pending.json"),
    `${JSON.stringify(
      pending.map(({ name, version, file }) => ({ name, version, file })),
      null,
      2,
    )}\n`,
  );
  if (pending.length === 0) {
    console.log("every candidate version is already on npm; nothing to verify or publish");
  } else {
    console.log(`unpublished: ${pending.map((pkg) => `${pkg.name}@${pkg.version}`).join(", ")}`);
  }
  output({ pending: String(pending.length > 0), sums });
  return 0;
}

function verify(options) {
  const dir = path.resolve(REPO_ROOT, options.dir);
  const recorded = fs.readFileSync(path.join(dir, "SHA256SUMS"), "utf8");
  assertChecksums(dir, recorded);
  const runner = path.join(REPO_ROOT, "scripts", "examples-e2e", "run.mjs");
  for (const mode of [[], ["--cdn"]]) {
    const { status } = sh(process.execPath, [runner, "--tarballs", dir, ...mode], {
      allowFailure: true,
    });
    if (status !== 0) {
      console.error(
        `examples:e2e ${mode.join(" ")} failed on the candidate; nothing was published`,
      );
      return 1;
    }
  }
  return browserCoverage(
    candidatesFromSums(dir, recorded).map((pkg) => pkg.name),
    examplesReports(),
  );
}

/** The reports of the last `examples:e2e` run in both modes (local catalogs, the CDN). */
function examplesReports() {
  return ["report.json", "report-cdn.json"].map((file) =>
    JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "test-results", "examples-e2e", file), "utf8")),
  );
}

/**
 * The candidates of a local run: the packages whose tarballs the two reports tested. Reports
 * of two modes that tested other tarballs are of two runs: refused.
 */
export function testedPackages(reports) {
  const [a, b] = reports.map((r) =>
    JSON.stringify(r.tarballs.map(({ name, sha256 }) => [name, sha256]).sort()),
  );
  if (a !== b)
    throw new Error(
      "the two examples:e2e reports tested different tarballs: run `pnpm examples:e2e:all` again",
    );
  return reports[0].tarballs.map((t) => t.name).sort();
}

/**
 * `verify`'s coverage check (`coverageGaps`) with its messages: 1 on a gap, else 0. `local`:
 * the local gate's run, which publishes nothing either way.
 */
function browserCoverage(candidates, reports, local = false) {
  const outcome = local ? "" : "; nothing was published";
  const { uncovered, stale } = coverageGaps(candidates, reports);
  for (const [name, reason] of Object.entries(BROWSER_UNCOVERED)) {
    if (!stale.includes(name)) console.log(`no browser check, by design: ${name} (${reason})`);
  }
  if (uncovered.length > 0) {
    console.error(
      `not installed by any example and not in BROWSER_UNCOVERED, so it would be published ` +
        `without a browser check: ${uncovered.join(", ")}${outcome}`,
    );
  }
  if (stale.length > 0) {
    console.error(
      `BROWSER_UNCOVERED lists ${stale.join(", ")}, which an example installs or which is no ` +
        "candidate: remove the entry (scripts/publish-candidate.mjs)",
    );
  }
  return uncovered.length > 0 || stale.length > 0 ? 1 : 0;
}

function coverage() {
  const reports = examplesReports();
  return browserCoverage(testedPackages(reports), reports, true);
}

/**
 * What `stage` and `promote` share: the verified candidate (each with the
 * integrity and sha1 shasum of its pinned bytes), git in the release checkout
 * (the current directory, whose HEAD every tag must name), and with
 * `--git-tag` (promote) or `--check-tags` (stage) the release tag and HEAD.
 */
function releaseContext(options) {
  const dir = path.resolve(REPO_ROOT, options.dir);
  const recorded = assertVerifiedCandidate(dir, options.expectSums);
  // The integrity of each tarball is taken from the bytes SHA256SUMS pins.
  const candidates = publishOrder(candidatesFromSums(dir, recorded)).map((pkg) => ({
    ...pkg,
    integrity: tarballIntegrity(pkg.tarball),
    shasum: crypto.createHash("sha1").update(fs.readFileSync(pkg.tarball)).digest("hex"),
  }));
  const checkout = process.cwd();
  const git = (args) => sh("git", args, { capture: true, cwd: checkout });
  const tagging = (options.gitTag || options.checkTags) && !options.dryRun;
  let releaseTag = null;
  let head = null;
  if (tagging) {
    const config = JSON.parse(
      fs.readFileSync(path.join(checkout, ".changeset", "config.json"), "utf8"),
    );
    releaseTag = `v${trainVersion(candidates, new Set((config.fixed ?? []).flat()))}`;
    head = git(["rev-parse", "HEAD"]).stdout.trim();
    if (!/^[0-9a-f]{40,64}$/.test(head))
      throw new Error("cannot read HEAD of the release checkout");
  }
  return { candidates, git, tagging, staging: stagingTag(options.expectSums), releaseTag, head };
}

/** Append to the job's step summary (outside CI: nowhere). */
function stepSummary(text) {
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

function stage(options) {
  // `promote`'s waits too: a typo fails the stage job, not the promotion.
  const waits = publishWaits();
  const retryMs = msFromEnv("COMVI_STAGE_RETRY_MS", STAGE_RETRY_BASE_MS);
  // One absolute deadline for the whole step (reads, uploads, retries); the summary's
  // reserve is kept out of what uploads may use. Short budgets (tests) scale the reserve.
  const budgetMs = msFromEnv("COMVI_STAGE_BUDGET_MS", STAGE_BUDGET_MS);
  const deadline = Date.now() + budgetMs;
  const reserveMs = Math.min(STAGE_SUMMARY_RESERVE_MS, budgetMs / 10);
  const uploadDeadline = deadline - reserveMs;
  const minAttemptMs = Math.min(STAGE_MIN_ATTEMPT_MS, budgetMs / 10);
  // A read is killed after the read timeout, or when the budget ends, never sooner than 1 s.
  const readMs = () =>
    Math.floor(Math.max(1000, Math.min(waits.read, uploadDeadline - Date.now())));
  const { candidates, git, tagging, staging, releaseTag, head } = releaseContext(options);

  // A re-run after a partial failure: what npm already shows is skipped here.
  // A staged version is not shown: it is staged again, and npm's conflict
  // tells a re-run that an earlier attempt staged it.
  const pending = candidates.filter((pkg) => notOnNpm(pkg, readMs()));
  const skipped = candidates.filter((pkg) => !pending.includes(pkg));
  if (skipped.length > 0) {
    console.log(
      `already on npm, skipped: ${skipped.map((pkg) => `${pkg.name}@${pkg.version}`).join(", ")}`,
    );
  }

  // One train, one commit: every package tag and the release tag that exists
  // must name THIS commit (checked before anything is staged, so a conflict
  // never surfaces only after `latest` moved), and a version already on npm
  // must have been tagged here. A fresh run at a newer commit after a partial
  // release would otherwise stage the rest from different sources and
  // promote the mix.
  if (tagging) {
    try {
      const plan = inspectTags(
        [...candidates.map((pkg) => `${pkg.name}@${pkg.version}`), releaseTag],
        { head, push: true, git },
      ).filter(({ tag }) => skipped.some((pkg) => tag === `${pkg.name}@${pkg.version}`));
      // A fresh run (attempt 1) never owns an untagged version on npm: only a
      // re-run of the run that released it may reconcile its tag. Outside CI
      // the variable is unset and the guard is off.
      if (process.env.GITHUB_RUN_ATTEMPT === "1") {
        const untagged = plan.find(({ local, remote }) => local === null && remote === null);
        if (untagged) {
          throw new Error(
            `${untagged.tag} is on npm but has no tag: it was published by another run. ` +
              `Re-run that run ('Re-run failed jobs'), or dispatch a new version.`,
          );
        }
      }
    } catch (error) {
      console.error(
        `nothing was staged or promoted: a git tag of this train names another commit, or a ` +
          `version already on npm belongs to another commit's run, and this candidate must not ` +
          `complete their train.\n${error.message}`,
      );
      return 1;
    }
  }

  // One train, one candidate, checked early: before this run stages
  // anything, every version npm already has must carry THIS candidate's
  // staging tag (which a partial train keeps until it is promoted) or, when
  // the tag is gone, THIS candidate's bytes. A git tag proves the commit, not
  // the bytes, and the RC jobs set no git tags at all. Passing here
  // authorises nothing: `promote` checks the bytes of every candidate.
  if (pending.length > 0 && skipped.length > 0) {
    let foreign;
    try {
      foreign = skipped.flatMap((pkg) => {
        const distTags = askAgain(() => distTagsOf(pkg, readMs()), undefined, uploadDeadline);
        if (distTags[staging] === pkg.version) return [];
        const bytes = registryIntegrity(pkg, readMs(), uploadDeadline);
        if (bytes === pkg.integrity) return [];
        const found = Object.entries(distTags)
          .filter(([tag, version]) => tag.startsWith("release-") && version === pkg.version)
          .map(([tag]) => tag);
        return [
          `  ${pkg.name}@${pkg.version} is on npm from another candidate: expected dist-tag ` +
            `${staging}, found ${found.length > 0 ? found.join(", ") : "none"}; ` +
            `expected integrity ${pkg.integrity}, found ${bytes ?? "none"}`,
        ];
      });
    } catch (error) {
      // Not knowing is not "foreign": the recovery is to ask npm again.
      console.error(
        `nothing was staged or promoted: could not read npm, re-run this job.\n` +
          lastLine(error.message),
      );
      return 1;
    }
    if (foreign.length > 0) {
      console.error(
        `nothing was staged or promoted: this candidate (${staging}) must not complete ` +
          `a train another candidate started.\n${foreign.join("\n")}\n` +
          `Finish that train with 'Re-run failed jobs' on the run that staged it, ` +
          `or dispatch a new version.`,
      );
      return 1;
    }
  }

  // npm gives a package's FIRST-EVER version `latest` whatever `--tag` says,
  // so a brand-new name would be live before the train is complete. Warn rather
  // than fail if one of the published names is new.
  if (!options.dryRun) {
    for (const pkg of pending) {
      if (Object.keys(distTagsOf(pkg, readMs())).length === 0) {
        console.warn(
          `warning: ${pkg.name} has no dist-tags on npm, so npm will put its first-ever ` +
            `version on \`latest\` at approval, ahead of the rest of the train`,
        );
      }
    }
  }

  // Attempt 1 owns no stage: a conflict there is another run's, and fails.
  const rerun = Number(process.env.GITHUB_RUN_ATTEMPT) > 1;
  const outcomes = new Map();
  const { failed } = publishAll(pending, (pkg) => {
    // The staging tag is the stage's own, applied at approval: `latest` and
    // `next` stay still until `promote` finds the whole set on npm.
    const args = [
      "stage",
      "publish",
      pkg.tarball,
      "--access",
      "public",
      "--tag",
      staging,
      "--json",
    ];
    if (options.dryRun) args.push("--dry-run");
    console.log(`staging ${pkg.file} (sha256 ${fileDigest(pkg.tarball)})`);
    // An upload (and its provenance signing) that hangs fails this package,
    // not the job: the loop goes on and the summary says what failed.
    // The transparency-log error is tried again (stageWithRetry); every other one fails.
    const run = (timeoutMs) => {
      const result = sh("npm", args, {
        capture: true,
        timeoutMs: Math.max(1, Math.floor(timeoutMs)),
      });
      process.stderr.write(result.stderr);
      return result;
    };
    outcomes.set(
      pkg.name,
      stageWithRetry(run, pkg.name, {
        dryRun: options.dryRun,
        rerun,
        baseMs: retryMs,
        deadline: uploadDeadline,
        minAttemptMs,
      }),
    );
  });

  const rows = candidates.map((pkg) => {
    const failure = failed.find((entry) => entry.name === pkg.name);
    const outcome = outcomes.get(pkg.name);
    const row = {
      name: pkg.name,
      version: pkg.version,
      integrity: pkg.integrity,
      shasum: pkg.shasum,
    };
    if (skipped.includes(pkg)) return { ...row, state: "public" };
    if (failure) return { ...row, state: "failed", error: failure.error.split("\n")[0] };
    if (options.dryRun) return { ...row, state: "dry" };
    if (outcome.alreadyStaged) return { ...row, state: "earlier" };
    return { ...row, state: "staged", stageId: outcome.stageId };
  });
  const summary = stageSummary(rows, { staging, tag: options.tag, dryRun: options.dryRun });
  console.log(summary);
  stepSummary(summary);
  return failed.length === 0 ? 0 : 1;
}

function promote(options) {
  const timing = publishWaits();
  const { candidates, git, tagging, staging, releaseTag, head } = releaseContext(options);

  // Nothing is uploaded here: the owner approved the stages on npm, and npm
  // shows an approved version after a lag. Every candidate is expected, so
  // all of them are asked, against one deadline.
  const missing = awaitVisible(candidates, (pkg, timeoutMs) => !notOnNpm(pkg, timeoutMs), timing);

  // The transaction: what npm has NOW, for every candidate.
  const rows = candidates.map((pkg) => {
    let onNpm = !missing.has(pkg.name);
    let note = onNpm ? "visible" : `${missing.get(pkg.name)}: approve its stage on npm`;
    let distTags = {};
    try {
      if (onNpm) distTags = distTagsOf(pkg);
    } catch (error) {
      onNpm = false;
      note += `; npm view failed: ${error.message.split("\n")[0]}`;
    }
    return { ...pkg, onNpm, distTags, onTag: distTags[options.tag] === pkg.version, note };
  });
  const present = rows.filter((row) => row.onNpm);
  const complete = present.length === candidates.length;

  // Byte identity, the invariant that authorises promotion and git tags:
  // every candidate npm has must hold this candidate's bytes. The owner could
  // approve another candidate's stage of the same version, or a version can
  // come from an older release; neither may promote.
  const unverified = present.flatMap((row) => {
    let found = null;
    let seen = "none";
    try {
      found = registryIntegrity(row);
      if (found !== null) seen = found;
    } catch (error) {
      seen = `none (${lastLine(error.message)})`;
    }
    if (found === row.integrity) {
      row.note += ", bytes match";
      return [];
    }
    row.note += found === null ? ", integrity not shown" : ", BYTES DIFFER";
    return [
      {
        differs: found !== null,
        line: `  ${row.name}@${row.version}: expected ${row.integrity}, found ${seen}`,
      },
    ];
  });
  if (unverified.length > 0) {
    output({ published: "false", publishedPackages: "[]" });
    console.log(`release candidate (staged as ${staging})\n${statusTable(rows, options.tag)}`);
    const lines = unverified.map((entry) => entry.line).join("\n");
    // An integrity npm does not show (yet) is not a foreign one: only a
    // different sha512 means another candidate's bytes.
    console.error(
      unverified.some((entry) => entry.differs)
        ? `refusing to promote or tag anything: npm does not hold this candidate's bytes (${staging}).\n` +
            `${lines}\n` +
            "A version on npm can never be replaced. If one other run staged all of these, finish " +
            "its train with 'Re-run failed jobs' on that run; if they mix candidates, no run can " +
            "finish them: dispatch a new version."
        : `could not verify this candidate's bytes on npm (${staging}):\n${lines}\n` +
            "npm does not show the integrity yet. Re-run this job; nothing was promoted or tagged.",
    );
    return 1;
  }

  // Provenance is made when the stage is uploaded; npm does not document
  // whether it keeps it through approval. Its absence is reported, not fatal:
  // the bytes are verified above.
  for (const row of present) {
    let view;
    try {
      view = sh("npm", ["view", `${row.name}@${row.version}`, "dist.attestations", "--json"], {
        capture: true,
        timeoutMs: timing.read,
      });
    } catch {
      view = { status: 1, stdout: "" };
    }
    if (view.status !== 0 || view.stdout.trim() === "") {
      console.warn(
        `warning: npm shows no provenance attestation for ${row.name}@${row.version} (dist.attestations)`,
      );
    }
  }

  // Git tags before any dist-tag moves: a package tag or the release tag at
  // another commit would otherwise surface only after `latest` moved, and no
  // re-run could finish the release. `stage` checked them too; this is the
  // check at the moment of the writes.
  if (tagging) {
    try {
      inspectTags(
        [...present.map((pkg) => `${pkg.name}@${pkg.version}`), ...(complete ? [releaseTag] : [])],
        { head, push: options.pushTags, git },
      );
    } catch (error) {
      output({ published: "false", publishedPackages: "[]" });
      console.log(`release candidate (staged as ${staging})\n${statusTable(rows, options.tag)}`);
      console.error(
        `nothing was promoted or tagged: \`${options.tag}\` did not move.\n${error.message}`,
      );
      return 1;
    }
  }

  // Promotion: `--tag` moves only for a complete train, package by package,
  // and only where it is not there yet. The staging tag goes once all moved.
  // Never backwards: a stale re-run of an older train must not pull the tag
  // down from a newer release.
  const backwards = rows.filter(
    (row) =>
      row.distTags[options.tag] !== undefined &&
      compareVersions(row.distTags[options.tag], row.version) > 0,
  );
  for (const row of backwards) {
    row.note += `; ${options.tag} is already ${row.distTags[options.tag]}`;
  }
  if (complete && backwards.length > 0) {
    console.error(
      `refusing to move \`${options.tag}\` backwards, for any package:\n` +
        backwards
          .map(
            (row) =>
              `  ${row.name}: ${options.tag} is ${row.distTags[options.tag]}, newer than the candidate's ${row.version}`,
          )
          .join("\n"),
    );
  }
  const leftovers = [];
  if (complete && backwards.length === 0) {
    for (const row of rows.filter((entry) => !entry.onTag)) {
      const add = sh("npm", ["dist-tag", "add", `${row.name}@${row.version}`, options.tag], {
        capture: true,
      });
      row.onTag = add.status === 0;
      row.note += row.onTag
        ? `; ${options.tag} moved`
        : `; npm dist-tag add failed: ${(add.stderr || add.stdout).trim().split("\n")[0]}`;
    }
    if (rows.every((row) => row.onTag)) {
      // Every staging tag that names the promoted version goes: this
      // candidate's, and an older candidate's with the same bytes that a
      // fresh-run recovery completed.
      for (const row of rows) {
        const stale = Object.entries(row.distTags)
          .filter(([tag, version]) => tag.startsWith("release-") && version === row.version)
          .map(([tag]) => tag);
        for (const tag of stale) {
          const rm = sh("npm", ["dist-tag", "rm", row.name, tag], { capture: true });
          if (rm.status === 0) continue;
          // A failed removal may still have happened: ask npm. A staging tag
          // left on the candidate fails the run, so a re-run finishes it.
          // A failed read, a 404 or no tags at all is no answer (a published
          // package always has a dist-tag): count the tag as still there.
          let after;
          try {
            const tags = askAgain(() => distTagsOf(row));
            after = Object.keys(tags).length === 0 ? row.version : tags[tag];
          } catch {
            after = row.version;
          }
          if (after === row.version) {
            row.note += `; ${tag} NOT removed`;
            leftovers.push(`${row.name} ${tag}`);
          }
        }
      }
    }
  }
  const promoted = rows.every((row) => row.onTag);
  console.log(
    `release candidate: ${present.length} of ${candidates.length} on npm, ` +
      `${rows.filter((row) => row.onTag).length} on ${options.tag} ` +
      `(staged as ${staging})\n${statusTable(rows, options.tag)}`,
  );

  let tagError = null;
  if (tagging) {
    const tags = present.map((pkg) => `${pkg.name}@${pkg.version}`);
    // The release tag names the whole, promoted set, so it waits for it.
    if (complete && promoted) tags.push(releaseTag);
    try {
      reconcileTags(tags, { head, push: options.pushTags, git });
    } catch (error) {
      tagError = error.message;
    }
  }

  const done = complete && promoted && tagError === null && leftovers.length === 0;
  output({
    published: String(done),
    publishedPackages: done
      ? JSON.stringify(candidates.map(({ name, version }) => ({ name, version })))
      : "[]",
  });
  if (tagError !== null) console.error(`tags not reconciled: ${tagError}`);
  if (leftovers.length > 0) {
    console.error(
      `\`${options.tag}\` moved, but staging dist-tags are still on npm: ${leftovers.join(", ")}. ` +
        "Use 'Re-run failed jobs' on this run to finish the cleanup; the GitHub Release waits for it.",
    );
  }
  if (!complete) {
    console.error(
      `the release is INCOMPLETE: ${candidates.length - present.length} candidate(s) not visible on npm, ` +
        `and \`${options.tag}\` did not move. Approve their stages on npm (@comvi/core first), then ` +
        "use 'Re-run failed jobs' on this run. Re-running all jobs packs new bytes that match no stage.",
    );
  } else if (!promoted && backwards.length === 0) {
    console.error(
      `every candidate is on npm, but not every one is on \`${options.tag}\` yet. Re-run this ` +
        `job: it moves \`${options.tag}\` for the rest and leaves the moved ones alone.`,
    );
  }
  return done ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2));
    process.exitCode = { pack, verify, coverage, stage, promote }[options.command](options);
  } catch (error) {
    console.error(`publish-candidate: ${error.message}`);
    process.exitCode = 1;
  }
}
